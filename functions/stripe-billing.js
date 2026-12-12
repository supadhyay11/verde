const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https")
const { defineSecret } = require("firebase-functions/params")
const { getFirestore, FieldValue } = require("firebase-admin/firestore")
const Stripe = require("stripe")
const { PLANS, countTechnicians, effectiveTrialEnd } = require("./plans")

/**
 * Verde's OWN subscription billing: businesses paying Verde (Pro or
 * Premium) - separate from Stripe Connect (stripe-connect.js), which is how
 * each business charges ITS customers. Both use the same Stripe account.
 *
 * Flow
 *   1. A business admin taps a plan -> createSubscriptionCheckout returns a
 *      Stripe Checkout URL. The app navigates to it. Inside the iPhone/Android
 *      app shell, a navigation to checkout.stripe.com opens the phone's
 *      browser (the shell only keeps Verde pages inside the app).
 *   2. Stripe sends events to stripeBillingWebhook, which writes the result
 *      to businessPlans/{businessId}. That collection has no client rules, so
 *      only these functions can change a plan.
 *   3. "Manage billing" -> createBillingPortalLink -> Stripe's hosted portal
 *      (change plan, update card, cancel, receipts).
 *
 * Prices are found by lookup key, so prices live in Stripe, not in code:
 *   verde_pro_monthly, verde_premium_monthly       (required)
 *   verde_pro_yearly,  verde_premium_yearly        (optional: yearly
 *     plans appear in the app only if these prices exist and are active)
 * adminEnsureStripePrices creates the monthly ones (and the yearly ones if
 * asked) in whatever Stripe mode the secret key belongs to.
 *
 * Secrets (Google Cloud console > Security > Secret Manager, project
 * verde-gardener-app; never in this repo):
 *   STRIPE_BILLING_SECRET_KEY       - DayoLabs Stripe account secret key
 *     (sk_test_... while testing, sk_live_... to take real payments)
 *   STRIPE_BILLING_WEBHOOK_SECRET   - signing secret (whsec_...) of the
 *     webhook endpoint
 *     https://us-central1-verde-gardener-app.cloudfunctions.net/stripeBillingWebhook
 *     Events to send:
 *     checkout.session.completed, customer.subscription.created,
 *     customer.subscription.updated, customer.subscription.deleted,
 *     invoice.payment_failed, invoice.paid
 *
 * Switches (Firestore doc config/billing, written only by a Verde admin
 * via adminSetBillingConfig; no client rules match config/*):
 *   enforce        - when false (default), nobody is ever locked out for an
 *                    ended trial; the app only shows plans and status.
 *   showInNativeApp - when false (default), the iPhone/Android app shells
 *                    show "manage your plan on the Verde website" instead of
 *                    purchase buttons. Turn on with the app update that is
 *                    reviewed with it.
 */

// Its own key, so switching Verde billing between test and live never
// touches the Stripe Connect key that businesses use to charge customers.
const STRIPE_SECRET_KEY = defineSecret("STRIPE_BILLING_SECRET_KEY")
const STRIPE_BILLING_WEBHOOK_SECRET = defineSecret("STRIPE_BILLING_WEBHOOK_SECRET")

const APP_URL = "https://verde-gardener-app.web.app"

const LOOKUP_KEYS = {
  pro: { month: "verde_pro_monthly", year: "verde_pro_yearly" },
  premium: { month: "verde_premium_monthly", year: "verde_premium_yearly" },
}

// Amounts (cents) for adminEnsureStripePrices. Monthly prices match the
// published pricing page. Yearly ones are only created when the admin asks.
const DEFAULT_AMOUNTS = {
  verde_pro_monthly: 3999,
  verde_premium_monthly: 6999,
  verde_pro_yearly: 39999,
  verde_premium_yearly: 69999,
}

function planFromLookupKey(key) {
  for (const [plan, keys] of Object.entries(LOOKUP_KEYS)) {
    if (keys.month === key || keys.year === key) return plan
  }
  return null
}

async function getBillingConfig(db) {
  const snap = await db.collection("config").doc("billing").get()
  const data = snap.exists ? snap.data() : {}
  return { enforce: data.enforce === true, showInNativeApp: data.showInNativeApp === true }
}

async function requireCallingBizAdmin(db, callerUid) {
  if (!callerUid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const caller = (await db.collection("users").doc(callerUid).get()).data()
  if (!caller || caller.role !== "provider") {
    throw new HttpsError("permission-denied", "Only a business account can do this.")
  }
  if ((caller.businessRole ?? "admin") !== "admin") {
    throw new HttpsError("permission-denied", "Only a business admin can manage the plan.")
  }
  if (!caller.businessId) throw new HttpsError("failed-precondition", "No business found for this account.")
  return { businessId: caller.businessId, caller }
}

async function requirePlatformAdmin(db, uid) {
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "admin") throw new HttpsError("permission-denied", "Verde admins only.")
}

/** Active prices keyed by lookup key. */
async function loadPrices(stripe) {
  const all = Object.values(LOOKUP_KEYS).flatMap((k) => [k.month, k.year])
  const res = await stripe.prices.list({ lookup_keys: all, active: true, limit: 10 })
  const out = {}
  for (const p of res.data) out[p.lookup_key] = p
  return out
}

/** Plans the app can offer right now (only prices that exist in Stripe). */
exports.getBillingOptions = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const db = getFirestore()
  await requireCallingBizAdmin(db, request.auth?.uid)
  const stripe = new Stripe(STRIPE_SECRET_KEY.value())
  const prices = await loadPrices(stripe)
  const options = []
  for (const [plan, keys] of Object.entries(LOOKUP_KEYS)) {
    for (const [interval, key] of Object.entries(keys)) {
      const p = prices[key]
      if (p && p.recurring?.interval === interval) {
        options.push({
          plan,
          planName: PLANS[plan].name,
          maxTechnicians: PLANS[plan].maxTechnicians,
          interval,
          amount: p.unit_amount,
          currency: p.currency,
        })
      }
    }
  }
  return { options, ...(await getBillingConfig(db)) }
})

exports.createSubscriptionCheckout = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const db = getFirestore()
  const { businessId, caller } = await requireCallingBizAdmin(db, request.auth?.uid)
  const plan = request.data?.plan
  const interval = request.data?.interval === "year" ? "year" : "month"
  if (!LOOKUP_KEYS[plan]) throw new HttpsError("invalid-argument", "Pick Pro or Premium.")

  // Pro can't be bought by a team already larger than Pro allows.
  const used = await countTechnicians(db, businessId)
  if (used > PLANS[plan].maxTechnicians) {
    throw new HttpsError(
      "failed-precondition",
      `Your crew has ${used} people with a login. ${PLANS[plan].name} allows ${PLANS[plan].maxTechnicians}, so pick Premium or remove some first.`
    )
  }

  const planRef = db.collection("businessPlans").doc(businessId)
  const planData = (await planRef.get()).data() || {}
  if (["active", "trialing", "past_due"].includes(planData.subscriptionStatus) && planData.subscriptionId) {
    throw new HttpsError("already-exists", "This business already has a subscription. Use Manage billing to change it.")
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY.value())
  const prices = await loadPrices(stripe)
  const price = prices[LOOKUP_KEYS[plan][interval]]
  if (!price) throw new HttpsError("failed-precondition", "That plan isn't available yet.")

  let customerId = planData.stripeCustomerId
  if (!customerId) {
    const business = (await db.collection("businesses").doc(businessId).get()).data() || {}
    const customer = await stripe.customers.create(
      {
        name: business.name || undefined,
        email: caller.email && !caller.email.endsWith("@technicians.tadpool.internal") ? caller.email : undefined,
        metadata: { businessId },
      },
      { idempotencyKey: `verde-customer-${businessId}` }
    )
    customerId = customer.id
    await planRef.set({ stripeCustomerId: customerId }, { merge: true })
  }

  // Keep whatever free time the business has left: the card is saved now and
  // the first charge happens when the trial ends. Stripe needs trial_end at
  // least 48 hours out.
  const subscriptionData = { metadata: { businessId } }
  const freeUntil = effectiveTrialEnd((await planRef.get()).data())
  const trialEnd = freeUntil ? Math.floor(new Date(freeUntil).getTime() / 1000) : 0
  if (trialEnd > Math.floor(Date.now() / 1000) + 48 * 3600) subscriptionData.trial_end = trialEnd

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: businessId,
    line_items: [{ price: price.id, quantity: 1 }],
    subscription_data: subscriptionData,
    allow_promotion_codes: true,
    success_url: `${APP_URL}/subscription?billing=success`,
    cancel_url: `${APP_URL}/subscription?billing=cancel`,
  })
  return { url: session.url }
})

/** Switch the business's existing subscription to another plan (Pro <->
 * Premium) and/or another billing interval (monthly <-> yearly). Without an
 * interval it keeps the current one. Keeps any free time left; after that
 * Stripe prorates. Never starts a second subscription. */
exports.changeSubscriptionPlan = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const db = getFirestore()
  const { businessId } = await requireCallingBizAdmin(db, request.auth?.uid)
  const plan = request.data?.plan
  if (!LOOKUP_KEYS[plan]) throw new HttpsError("invalid-argument", "Pick Pro or Premium.")

  const used = await countTechnicians(db, businessId)
  if (used > PLANS[plan].maxTechnicians) {
    throw new HttpsError(
      "failed-precondition",
      `Your crew has ${used} people with a login. ${PLANS[plan].name} allows ${PLANS[plan].maxTechnicians}, so remove some first.`
    )
  }

  const planData = (await db.collection("businessPlans").doc(businessId).get()).data() || {}
  if (!["active", "trialing"].includes(planData.subscriptionStatus) || !planData.subscriptionId) {
    throw new HttpsError("failed-precondition", "There's no active subscription to change. Pick a plan first.")
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY.value())
  const sub = await stripe.subscriptions.retrieve(planData.subscriptionId)
  if (sub.metadata?.businessId !== businessId) {
    throw new HttpsError("permission-denied", "That subscription doesn't belong to this business.")
  }
  const item = sub.items.data[0]
  const currentInterval = item?.price?.recurring?.interval === "year" ? "year" : "month"
  const wanted = request.data?.interval
  const interval = wanted === "year" || wanted === "month" ? wanted : currentInterval
  const prices = await loadPrices(stripe)
  const price = prices[LOOKUP_KEYS[plan][interval]]
  if (!price) throw new HttpsError("failed-precondition", "That plan isn't available yet.")
  if (item.price.id === price.id) return { plan, interval }

  const updated = await stripe.subscriptions.update(sub.id, {
    items: [{ id: item.id, price: price.id }],
    proration_behavior: "create_prorations",
    payment_behavior: "error_if_incomplete",
  })
  await applySubscription(db, updated)
  return { plan, interval }
})

exports.createBillingPortalLink = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const db = getFirestore()
  const { businessId } = await requireCallingBizAdmin(db, request.auth?.uid)
  const planData = (await db.collection("businessPlans").doc(businessId).get()).data() || {}
  if (!planData.stripeCustomerId) throw new HttpsError("failed-precondition", "No billing account yet. Pick a plan first.")
  const stripe = new Stripe(STRIPE_SECRET_KEY.value())
  const session = await stripe.billingPortal.sessions.create({
    customer: planData.stripeCustomerId,
    return_url: `${APP_URL}/subscription`,
  })
  return { url: session.url }
})

/** Writes a subscription's state to businessPlans. */
async function applySubscription(db, sub) {
  const businessId = sub.metadata?.businessId
  if (!businessId) return
  const item = sub.items?.data?.[0]
  const plan = planFromLookupKey(item?.price?.lookup_key)
  const periodEnd = item?.current_period_end ?? sub.current_period_end
  const update = {
    subscriptionId: sub.id,
    subscriptionStatus: sub.status,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    interval: item?.price?.recurring?.interval ?? null,
    currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer?.id,
    billingUpdatedAt: FieldValue.serverTimestamp(),
  }
  // Only a live subscription sets the plan; an ended one keeps the last plan
  // so the business's team limit doesn't change under it.
  if (plan && sub.status !== "canceled" && sub.status !== "incomplete_expired") update.plan = plan
  await db.collection("businessPlans").doc(businessId).set(update, { merge: true })
}

exports.stripeBillingWebhook = onRequest(
  { secrets: [STRIPE_SECRET_KEY, STRIPE_BILLING_WEBHOOK_SECRET] },
  async (req, res) => {
    const stripe = new Stripe(STRIPE_SECRET_KEY.value())
    let event
    try {
      event = stripe.webhooks.constructEvent(
        req.rawBody,
        req.headers["stripe-signature"],
        STRIPE_BILLING_WEBHOOK_SECRET.value()
      )
    } catch (err) {
      console.warn("stripeBillingWebhook: bad signature", err.message)
      res.status(400).send("Bad signature")
      return
    }

    const db = getFirestore()
    // Stripe retries; handle each event once.
    const seenRef = db.collection("stripeBillingEvents").doc(event.id)
    try {
      await seenRef.create({ type: event.type, at: FieldValue.serverTimestamp() })
    } catch {
      res.status(200).send("Already handled")
      return
    }

    try {
      const obj = event.data.object
      switch (event.type) {
        case "checkout.session.completed":
          if (obj.mode === "subscription" && obj.subscription) {
            await applySubscription(db, await stripe.subscriptions.retrieve(obj.subscription))
          }
          break
        case "customer.subscription.created":
        case "customer.subscription.updated":
        case "customer.subscription.deleted":
          // Re-read so out-of-order events can't write stale state.
          await applySubscription(db, await stripe.subscriptions.retrieve(obj.id))
          break
        case "invoice.payment_failed":
        case "invoice.paid": {
          const subId = obj.parent?.subscription_details?.subscription ?? obj.subscription
          if (subId) await applySubscription(db, await stripe.subscriptions.retrieve(subId))
          break
        }
        default:
          break
      }
      res.status(200).send("ok")
    } catch (err) {
      console.error("stripeBillingWebhook failed", event.type, err)
      await seenRef.delete().catch(() => {})
      res.status(500).send("Error")
    }
  }
)

/** Verde admin: create the Stripe products and prices this file expects,
 * in the mode of the current secret key. Safe to run twice (skips any
 * lookup key that already exists). Pass { yearly: true } to add yearly. */
exports.adminEnsureStripePrices = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const db = getFirestore()
  await requirePlatformAdmin(db, request.auth?.uid)
  const stripe = new Stripe(STRIPE_SECRET_KEY.value())
  const existing = await loadPrices(stripe)
  const wanted = ["verde_pro_monthly", "verde_premium_monthly"]
  if (request.data?.yearly === true) wanted.push("verde_pro_yearly", "verde_premium_yearly")
  const created = []
  for (const key of wanted) {
    if (existing[key]) continue
    const plan = planFromLookupKey(key)
    const interval = key.endsWith("_yearly") ? "year" : "month"
    const products = await stripe.products.search({ query: `metadata['verde_plan']:'${plan}'` })
    const product =
      products.data[0] ||
      (await stripe.products.create({
        name: `Verde ${PLANS[plan].name}`,
        description: `Up to ${PLANS[plan].maxTechnicians} crew. Every feature, unlimited customers.`,
        metadata: { verde_plan: plan },
      }))
    await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: DEFAULT_AMOUNTS[key],
      recurring: { interval },
      lookup_key: key,
      tax_behavior: "exclusive",
    })
    created.push(key)
  }
  return { created, livemode: STRIPE_SECRET_KEY.value().startsWith("sk_live_") || STRIPE_SECRET_KEY.value().startsWith("rk_live_") }
})

/** Verde admin: turn enforcement / in-app purchase buttons on or off. */
exports.adminSetBillingConfig = onCall(async (request) => {
  const db = getFirestore()
  await requirePlatformAdmin(db, request.auth?.uid)
  const update = {}
  if (typeof request.data?.enforce === "boolean") update.enforce = request.data.enforce
  if (typeof request.data?.showInNativeApp === "boolean") update.showInNativeApp = request.data.showInNativeApp
  await db.collection("config").doc("billing").set(update, { merge: true })
  return getBillingConfig(db)
})

/** Used by selfDeleteAccount when a whole business is deleted: stop billing
 * immediately so nobody is charged for a business that no longer exists. */
async function cancelBusinessSubscription(db, businessId, secretValue) {
  const planData = (await db.collection("businessPlans").doc(businessId).get()).data()
  if (!planData?.subscriptionId || planData.subscriptionStatus === "canceled") return
  const stripe = new Stripe(secretValue)
  await stripe.subscriptions.cancel(planData.subscriptionId)
}

exports.getBillingConfig = getBillingConfig
exports.cancelBusinessSubscription = cancelBusinessSubscription
exports.STRIPE_SECRET_KEY = STRIPE_SECRET_KEY
