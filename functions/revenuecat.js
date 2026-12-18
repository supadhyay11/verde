const { onRequest } = require("firebase-functions/v2/https")
const { getFirestore } = require("firebase-admin/firestore")
const { defineSecret } = require("firebase-functions/params")

const REVENUECAT_WEBHOOK_AUTH = defineSecret("REVENUECAT_WEBHOOK_AUTH")

/**
 * RevenueCat webhook: turns App Store / Google Play subscription events into
 * the businessPlans/{businessId} fields that plans.js reads (plan, store,
 * subscriptionActive, renewsAt, interval).
 *
 * The app tells RevenueCat who is buying by logging in with the businessId as
 * the RevenueCat "app user id", so every event carries the business it is for.
 *
 * RevenueCat sends the shared value you set as "Authorization header" in its
 * webhook settings; we compare it to the REVENUECAT_WEBHOOK_AUTH secret (Secret
 * Manager, created by the owner; it must exist before this function deploys).
 */

const PRODUCTS = {
  olivio_pro_monthly: { plan: "pro", interval: "monthly" },
  olivio_pro_yearly: { plan: "pro", interval: "yearly" },
  olivio_premium_monthly: { plan: "premium", interval: "monthly" },
  olivio_premium_yearly: { plan: "premium", interval: "yearly" },
}

// Google sends "olivio_pro_monthly:base-plan-id"; Apple sends the bare id.
function lookupProduct(productId) {
  return PRODUCTS[String(productId || "").split(":")[0]]
}

const STORES = { APP_STORE: "apple", MAC_APP_STORE: "apple", PLAY_STORE: "google" }

exports.revenuecatWebhook = onRequest({ secrets: [REVENUECAT_WEBHOOK_AUTH] }, async (req, res) => {
  const expected = (REVENUECAT_WEBHOOK_AUTH.value() || "").trim()
  if (!expected) {
    res.status(503).send("Not set up")
    return
  }
  if ((req.headers.authorization || "").trim() !== expected) {
    res.status(401).send("Unauthorized")
    return
  }
  const event = req.body?.event
  if (!event) {
    res.status(400).send("No event")
    return
  }
  try {
    const businessId = event.app_user_id
    const product = lookupProduct(event.product_id)
    const store = STORES[event.store]
    // Anonymous or unknown purchases, and non-subscription events (tests,
    // transfers), are acknowledged but ignored.
    if (!businessId || String(businessId).startsWith("$RCAnonymousID") || !product || !store) {
      res.json({ received: true, ignored: true })
      return
    }
    const db = getFirestore()
    const ref = db.collection("businessPlans").doc(businessId)
    const current = (await ref.get()).data() ?? {}
    const expiresAt = event.expiration_at_ms ? Number(event.expiration_at_ms) : null
    // Paid up until the store says the period ends. A cancellation keeps
    // access until then; EXPIRATION (and refunds) end it now.
    const ended = event.type === "EXPIRATION" || (expiresAt !== null && expiresAt <= Date.now())
    // Don't let an old store subscription ending switch off a live web one.
    if (ended && current.store === "stripe" && current.subscriptionActive === true) {
      res.json({ received: true, ignored: true })
      return
    }
    const patch = {
      store,
      subscriptionActive: !ended,
      interval: product.interval,
      renewsAt: expiresAt ? new Date(expiresAt).toISOString() : null,
    }
    if (!ended) patch.plan = product.plan
    await ref.set(patch, { merge: true })
    res.json({ received: true })
  } catch (err) {
    console.error("revenuecat webhook failed", err)
    res.status(500).send("error")
  }
})
