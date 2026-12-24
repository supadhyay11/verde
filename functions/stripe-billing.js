const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https")
const { getFirestore } = require("firebase-admin/firestore")
const { defineSecret } = require("firebase-functions/params")

const STRIPE_SECRET_KEY = defineSecret("STRIPE_SECRET_KEY")
const STRIPE_WEBHOOK_SECRET = defineSecret("STRIPE_WEBHOOK_SECRET")

/**
 * Olivio subscriptions paid by card on the WEB (Stripe Checkout). People on
 * the iPhone/Android app pay through the App Store / Google Play instead
 * (see plans.js); both end up in the same businessPlans/{businessId} doc.
 *
 * Nothing here charges anyone until two settings exist on the functions:
 *   STRIPE_SECRET_KEY      - Stripe secret key (sk_live_... or sk_test_...)
 *   STRIPE_WEBHOOK_SECRET  - signing secret (whsec_...) of the webhook that
 *                            points at stripeBillingWebhook
 * Until then the checkout call answers "not switched on" and the app says so.
 * Prices are sent to Stripe inline, so no Price IDs need to be created.
 */
const PUBLIC_APP_URL = "https://verde-gardener-app.web.app"

// cents. Yearly is 17% under twelve monthly payments (about 2 months free).
const PRICES = {
  pro: { name: "Olivio Pro", monthly: 3999, yearly: 39999, maxTechnicians: 3 },
  premium: { name: "Olivio Premium", monthly: 6999, yearly: 69999, maxTechnicians: 10 },
}

function stripeClient() {
  const key = (STRIPE_SECRET_KEY.value() || "").trim()
  if (!key) return null
  return require("stripe")(key)
}

/** The saved Stripe customer id if it exists for the current key's mode
 * (live or sandbox) and isn't deleted; otherwise null so a new one is made. */
async function usableCustomer(stripe, id) {
  if (!id) return null
  try {
    const c = await stripe.customers.retrieve(id)
    return c && !c.deleted ? id : null
  } catch (err) {
    if (err && err.code === "resource_missing") return null
    throw err
  }
}

async function providerBusiness(request) {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "provider" || !me.businessId) {
    throw new HttpsError("permission-denied", "Only a business account can subscribe.")
  }
  if ((me.businessRole ?? "admin") !== "admin") {
    throw new HttpsError("permission-denied", "Only an admin can change the plan.")
  }
  return { db, me, businessId: me.businessId }
}

exports.createSubscriptionCheckout = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const { db, me, businessId } = await providerBusiness(request)
  const plan = request.data?.plan
  const interval = request.data?.interval === "yearly" ? "yearly" : "monthly"
  if (!PRICES[plan]) throw new HttpsError("invalid-argument", "Pick Pro or Premium.")
  const stripe = stripeClient()
  if (!stripe) throw new HttpsError("failed-precondition", "unavailable")

  const planRef = db.collection("businessPlans").doc(businessId)
  const data = (await planRef.get()).data() ?? {}
  if (data.subscriptionActive === true && data.store && data.store !== "stripe") {
    throw new HttpsError(
      "failed-precondition",
      "This business already subscribes through the App Store or Google Play. Manage it there."
    )
  }
  if (plan === "pro") {
    const used = (
      await db.collection("users").where("businessId", "==", businessId).where("role", "==", "provider").count().get()
    ).data().count
    if (used > PRICES.pro.maxTechnicians) {
      throw new HttpsError("failed-precondition", `You have ${used} technicians. Pro allows ${PRICES.pro.maxTechnicians}.`)
    }
  }

  // A customer saved while Olivio used the Stripe sandbox doesn't exist in
  // live mode (and the other way round), so check it before using it.
  let customer = await usableCustomer(stripe, data.stripeCustomerId)
  if (!customer) {
    const c = await stripe.customers.create({
      email: me.email || undefined,
      metadata: { businessId },
    })
    customer = c.id
    await planRef.set({ stripeCustomerId: customer }, { merge: true })
  }

  // Still in the free trial? Don't charge until it ends (Stripe needs the
  // end date to be at least 2 days away).
  const trialEnd = data.trialEndsAt ? Math.floor(new Date(data.trialEndsAt).getTime() / 1000) : 0
  const subscription_data = { metadata: { businessId, plan } }
  if (trialEnd > Math.floor(Date.now() / 1000) + 2 * 86400 + 60) subscription_data.trial_end = trialEnd

  const price = PRICES[plan]
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: price[interval],
          recurring: { interval: interval === "yearly" ? "year" : "month" },
          product_data: { name: price.name },
        },
      },
    ],
    subscription_data,
    metadata: { businessId, plan },
    allow_promotion_codes: true,
    success_url: `${PUBLIC_APP_URL}/plan?subscribed=1`,
    cancel_url: `${PUBLIC_APP_URL}/plan`,
  })
  return { url: session.url }
})

exports.createBillingPortalLink = onCall({ secrets: [STRIPE_SECRET_KEY] }, async (request) => {
  const { db, businessId } = await providerBusiness(request)
  const stripe = stripeClient()
  if (!stripe) throw new HttpsError("failed-precondition", "unavailable")
  const data = (await db.collection("businessPlans").doc(businessId).get()).data() ?? {}
  const customer = await usableCustomer(stripe, data.stripeCustomerId)
  if (!customer) throw new HttpsError("failed-precondition", "No web subscription to manage.")
  const portal = await stripe.billingPortal.sessions.create({
    customer,
    return_url: `${PUBLIC_APP_URL}/plan`,
  })
  return { url: portal.url }
})

async function applySubscription(sub) {
  const db = getFirestore()
  let businessId = sub.metadata?.businessId
  if (!businessId) {
    const snap = await db.collection("businessPlans").where("stripeCustomerId", "==", sub.customer).limit(1).get()
    businessId = snap.docs[0]?.id
  }
  if (!businessId) return
  const active = sub.status === "active" || sub.status === "trialing"
  const item = sub.items?.data?.[0]
  const periodEnd = sub.current_period_end ?? item?.current_period_end
  const planName = sub.metadata?.plan
  const patch = {
    store: "stripe",
    subscriptionActive: active,
    stripeSubscriptionId: sub.id,
    interval: item?.price?.recurring?.interval === "year" ? "yearly" : "monthly",
    renewsAt: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
  }
  if (PRICES[planName] && active) patch.plan = planName
  await db.collection("businessPlans").doc(businessId).set(patch, { merge: true })
}

exports.stripeBillingWebhook = onRequest({ secrets: [STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET] }, async (req, res) => {
  const stripe = stripeClient()
  const secret = (STRIPE_WEBHOOK_SECRET.value() || "").trim()
  if (!stripe || !secret) {
    res.status(503).send("Not set up")
    return
  }
  let event
  try {
    event = stripe.webhooks.constructEvent(req.rawBody, req.headers["stripe-signature"], secret)
  } catch {
    res.status(400).send("Bad signature")
    return
  }
  try {
    if (event.type === "checkout.session.completed" && event.data.object.subscription) {
      await applySubscription(await stripe.subscriptions.retrieve(event.data.object.subscription))
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await applySubscription(event.data.object)
    }
    res.json({ received: true })
  } catch (err) {
    console.error("stripe webhook failed", err)
    res.status(500).send("error")
  }
})
