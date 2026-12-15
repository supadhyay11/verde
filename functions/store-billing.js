const crypto = require("crypto")
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https")
const { onMessagePublished } = require("firebase-functions/v2/pubsub")
const { getFirestore, FieldValue } = require("firebase-admin/firestore")
const { GoogleAuth } = require("google-auth-library")
const { PLANS, getPlanInfo } = require("./plans")

/**
 * Verde subscriptions through the app stores (decided by Shail, Dec 12-15,
 * 2026): Apple in-app purchase on iPhone, Google Play Billing on Android.
 * No Stripe. Pro $39.99/month up to 3 crew, Premium $69.99/month up to 10.
 * Prices themselves are set in App Store Connect and Play Console.
 *
 * How it fits together:
 *  - The phone app buys through the store (plugin @capgo/native-purchases,
 *    see src/lib/store-billing.ts) and passes this business's account token,
 *    a random UUID that ties the store purchase to one Verde business.
 *  - It then calls verifyStorePurchase with what the store returned. Apple's
 *    signed transaction is checked here against Apple's root certificate;
 *    a Google purchase is looked up with the Google Play Developer API. Only
 *    then is businessPlans/{businessId} updated (the same fields Stripe used:
 *    plan, subscriptionStatus, currentPeriodEnd, cancelAtPeriodEnd).
 *  - Renewals, cancellations, refunds and failed payments arrive later from
 *    the stores themselves: appleStoreNotifications (App Store Server
 *    Notifications V2, a URL set in App Store Connect) and
 *    googlePlayNotifications (Real-time developer notifications, a Pub/Sub
 *    topic set in Play Console).
 *
 * One-time setup outside this code (see native-shell/store/billing-setup.md):
 * create the two subscriptions in each store, set the Apple notification URL,
 * set the Play notification topic, and give this project's service account
 * access in Play Console so it can read purchases.
 */

const BUNDLE_ID = "com.dayolabs.verde"
const PLAY_TOPIC = "verde-play-billing"

// Same product IDs in both stores. On Google Play each subscription has one
// base plan, "monthly".
const PRODUCTS = {
  pro: { productId: "verde_pro_monthly", basePlanId: "monthly" },
  premium: { productId: "verde_premium_monthly", basePlanId: "monthly" },
}

function planForProduct(productId) {
  return Object.keys(PRODUCTS).find((k) => PRODUCTS[k].productId === productId) || null
}

const LIVE = ["active", "past_due"]

// --- Apple signed data (JWS) --------------------------------------------------

// SHA-256 fingerprint of "Apple Root CA - G3", the root every App Store signed
// transaction and notification chains to (https://www.apple.com/certificateauthority/).
// The build check workflow compares this against the certificate Apple serves.
const APPLE_ROOT_G3_SHA256 = "63:34:3A:BF:B8:9A:6A:03:EB:B5:7E:9B:3F:5F:A7:BE:7C:4F:5C:75:6F:30:17:B3:A8:C4:88:C3:65:3E:91:79"
// Marker extensions Apple puts on its signing certificates.
const OID_LEAF = Buffer.from("060a2a864886f76364060b01", "hex") // 1.2.840.113635.100.6.11.1
const OID_INTERMEDIATE = Buffer.from("060a2a864886f76364060201", "hex") // 1.2.840.113635.100.6.2.1

function b64urlJson(part) {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"))
}

/**
 * Checks an App Store signed payload (JWS) and returns its decoded content.
 * Throws if the signature, the certificate chain or Apple's root don't check
 * out. `rootFingerprint` is only overridden by the tests.
 */
function verifyAppleJws(jws, { rootFingerprint = APPLE_ROOT_G3_SHA256, now = new Date() } = {}) {
  if (typeof jws !== "string") throw new Error("missing signed data")
  const parts = jws.split(".")
  if (parts.length !== 3) throw new Error("malformed signed data")
  const header = b64urlJson(parts[0])
  if (header.alg !== "ES256" || !Array.isArray(header.x5c) || header.x5c.length < 3) {
    throw new Error("unexpected signature header")
  }
  const certs = header.x5c.map((c) => new crypto.X509Certificate(Buffer.from(c, "base64")))
  const [leaf, intermediate, root] = certs
  if (root.fingerprint256 !== rootFingerprint) throw new Error("not signed by Apple")
  if (!root.verify(root.publicKey)) throw new Error("bad root certificate")
  if (!intermediate.checkIssued(root) || !intermediate.verify(root.publicKey)) throw new Error("bad certificate chain")
  if (!leaf.checkIssued(intermediate) || !leaf.verify(intermediate.publicKey)) throw new Error("bad certificate chain")
  for (const c of [leaf, intermediate, root]) {
    if (now < new Date(c.validFrom) || now > new Date(c.validTo)) throw new Error("expired certificate")
  }
  if (!leaf.raw.includes(OID_LEAF) || !intermediate.raw.includes(OID_INTERMEDIATE)) {
    throw new Error("not an App Store signing certificate")
  }
  const ok = crypto.verify(
    "sha256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    { key: leaf.publicKey, dsaEncoding: "ieee-p1363" },
    Buffer.from(parts[2], "base64url")
  )
  if (!ok) throw new Error("bad signature")
  return b64urlJson(parts[1])
}

/** businessPlans fields from an Apple transaction (+ renewal info when known). */
function appleState(tx, renewal, now = Date.now()) {
  const plan = planForProduct(tx.productId)
  if (!plan) throw new Error(`unknown product ${tx.productId}`)
  const expires = Number(tx.expiresDate) || 0
  let status
  if (tx.revocationDate) status = "canceled"
  else if (expires > now) status = "active"
  else if (renewal && (renewal.isInBillingRetryPeriod || Number(renewal.gracePeriodExpiresDate) > now)) status = "past_due"
  else status = "expired"
  return {
    plan,
    subscriptionStatus: status,
    currentPeriodEnd: expires ? new Date(expires).toISOString() : null,
    cancelAtPeriodEnd: renewal ? renewal.autoRenewStatus === 0 : false,
    interval: "month",
    billingProvider: "apple",
    storeProductId: tx.productId,
    storeEnvironment: tx.environment || null,
    appleOriginalTransactionId: String(tx.originalTransactionId),
    appleSignedDate: Number(tx.signedDate) || 0,
  }
}

// --- Google Play ---------------------------------------------------------------

const playAuth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/androidpublisher"] })

async function play(path, method = "GET") {
  const client = await playAuth.getClient()
  const res = await client.request({
    url: `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${BUNDLE_ID}/${path}`,
    method,
  })
  return res.data
}

const GOOGLE_STATUS = {
  SUBSCRIPTION_STATE_ACTIVE: "active",
  SUBSCRIPTION_STATE_CANCELED: "active", // still paid up; ends at expiry
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: "past_due",
  SUBSCRIPTION_STATE_ON_HOLD: "on_hold",
  SUBSCRIPTION_STATE_PAUSED: "paused",
  SUBSCRIPTION_STATE_EXPIRED: "expired",
  SUBSCRIPTION_STATE_PENDING: "incomplete",
  SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED: "expired",
}

/** businessPlans fields from a Play subscriptionsv2 purchase. */
function googleState(sub, purchaseToken, now = Date.now()) {
  const item = (sub.lineItems || [])[0] || {}
  const plan = planForProduct(item.productId)
  if (!plan) throw new Error(`unknown product ${item.productId}`)
  const expires = item.expiryTime ? new Date(item.expiryTime).getTime() : 0
  let status = GOOGLE_STATUS[sub.subscriptionState] || "expired"
  if (status === "active" && expires && expires <= now) status = "expired"
  return {
    plan,
    subscriptionStatus: status,
    currentPeriodEnd: expires ? new Date(expires).toISOString() : null,
    cancelAtPeriodEnd:
      sub.subscriptionState === "SUBSCRIPTION_STATE_CANCELED" || item.autoRenewingPlan?.autoRenewEnabled === false,
    interval: "month",
    billingProvider: "google",
    storeProductId: item.productId,
    storeEnvironment: sub.testPurchase ? "Test" : "Production",
    googlePurchaseToken: purchaseToken,
  }
}

async function fetchGoogleSubscription(purchaseToken) {
  const sub = await play(`purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`)
  return sub
}

async function acknowledgeGoogle(sub, purchaseToken) {
  if (sub.acknowledgementState !== "ACKNOWLEDGEMENT_STATE_PENDING") return
  const productId = (sub.lineItems || [])[0]?.productId
  if (!productId) return
  await play(
    `purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`,
    "POST"
  ).catch((err) => console.warn("Play acknowledge failed", err?.message))
}

// --- Shared ----------------------------------------------------------------------

async function businessForToken(db, accountToken) {
  if (!accountToken) return null
  const snap = await db.collection("storeAccounts").doc(String(accountToken).toLowerCase()).get()
  return snap.exists ? snap.data().businessId : null
}

/**
 * Writes a store's view of the subscription onto the business. A different
 * (older) store subscription only overwrites the current one when it is live,
 * so a replaced or lapsed purchase can't knock out the one in use.
 */
async function applyState(db, businessId, state) {
  const ref = db.collection("businessPlans").doc(businessId)
  await db.runTransaction(async (txn) => {
    const cur = (await txn.get(ref)).data() || {}
    const sameSub =
      (state.appleOriginalTransactionId && cur.appleOriginalTransactionId === state.appleOriginalTransactionId) ||
      (state.googlePurchaseToken && cur.googlePurchaseToken === state.googlePurchaseToken)
    const curLive = LIVE.includes(cur.subscriptionStatus) && cur.billingProvider
    if (!sameSub && curLive && !LIVE.includes(state.subscriptionStatus)) return
    if (sameSub && state.appleSignedDate && cur.appleSignedDate && state.appleSignedDate < cur.appleSignedDate) return
    const clean = { ...state, storeUpdatedAt: FieldValue.serverTimestamp() }
    if (state.billingProvider === "apple") clean.googlePurchaseToken = FieldValue.delete()
    if (state.billingProvider === "google") {
      clean.appleOriginalTransactionId = FieldValue.delete()
      clean.appleSignedDate = FieldValue.delete()
    }
    txn.set(ref, clean, { merge: true })
  })
}

async function requireCallingBizAdmin(db, uid) {
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "provider" || !me.businessId) {
    throw new HttpsError("permission-denied", "Only a business account has a plan.")
  }
  if ((me.businessRole ?? "admin") !== "admin") {
    throw new HttpsError("permission-denied", "Only a business admin can change the plan.")
  }
  return me.businessId
}

/** The business's store account token, created the first time it's needed. */
async function accountTokenFor(db, businessId) {
  const ref = db.collection("businessPlans").doc(businessId)
  return db.runTransaction(async (txn) => {
    const data = (await txn.get(ref)).data() || {}
    if (data.storeAccountToken) return data.storeAccountToken
    const token = crypto.randomUUID()
    txn.set(ref, { storeAccountToken: token }, { merge: true })
    txn.set(db.collection("storeAccounts").doc(token), { businessId, createdAt: FieldValue.serverTimestamp() })
    return token
  })
}

// --- Callable: what the phone app needs to show and buy plans ---------------------

exports.getStoreBilling = onCall(async (request) => {
  const db = getFirestore()
  const businessId = await requireCallingBizAdmin(db, request.auth?.uid)
  const [accountToken, info] = await Promise.all([accountTokenFor(db, businessId), getPlanInfo(db, businessId)])
  const data = (await db.collection("businessPlans").doc(businessId).get()).data() || {}
  return {
    accountToken,
    billingProvider: data.billingProvider ?? null,
    products: Object.entries(PRODUCTS).map(([plan, p]) => ({
      plan,
      planName: PLANS[plan].name,
      maxTechnicians: PLANS[plan].maxTechnicians,
      productId: p.productId,
      basePlanId: p.basePlanId,
    })),
    planInfo: info,
  }
})

// --- Callable: record a purchase the phone app just made --------------------------

exports.verifyStorePurchase = onCall(async (request) => {
  const db = getFirestore()
  const businessId = await requireCallingBizAdmin(db, request.auth?.uid)
  const accountToken = await accountTokenFor(db, businessId)
  const { platform, jws, purchaseToken } = request.data || {}

  let state
  if (platform === "ios") {
    let tx
    try {
      tx = verifyAppleJws(jws)
    } catch (err) {
      console.warn("verifyStorePurchase: Apple check failed", err.message)
      throw new HttpsError("invalid-argument", "We couldn't confirm this purchase with Apple.")
    }
    if (tx.bundleId !== BUNDLE_ID) throw new HttpsError("invalid-argument", "This purchase is for another app.")
    if (String(tx.appAccountToken || "").toLowerCase() !== accountToken.toLowerCase()) {
      throw new HttpsError("permission-denied", "This purchase belongs to another Verde business.")
    }
    state = appleState(tx, null)
  } else if (platform === "android") {
    if (typeof purchaseToken !== "string" || !purchaseToken) {
      throw new HttpsError("invalid-argument", "Missing purchase.")
    }
    let sub
    try {
      sub = await fetchGoogleSubscription(purchaseToken)
    } catch (err) {
      console.error("verifyStorePurchase: Play lookup failed", err?.response?.status, err?.message)
      throw new HttpsError("unavailable", "We couldn't confirm this purchase with Google Play. Please try again.")
    }
    const owner = sub.externalAccountIdentifiers?.obfuscatedExternalAccountId
    if (String(owner || "").toLowerCase() !== accountToken.toLowerCase()) {
      throw new HttpsError("permission-denied", "This purchase belongs to another Verde business.")
    }
    state = googleState(sub, purchaseToken)
    await acknowledgeGoogle(sub, purchaseToken)
  } else {
    throw new HttpsError("invalid-argument", "Unknown store.")
  }

  state.purchasedBy = request.auth.uid
  await applyState(db, businessId, state)
  return getPlanInfo(db, businessId)
})

// --- Apple: App Store Server Notifications V2 ------------------------------------

exports.appleStoreNotifications = onRequest(async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).send("POST only")
    return
  }
  try {
    const payload = verifyAppleJws(req.body?.signedPayload)
    const data = payload.data || {}
    if (data.bundleId && data.bundleId !== BUNDLE_ID) {
      res.status(200).send("ignored")
      return
    }
    if (!data.signedTransactionInfo) {
      // TEST notifications and summaries carry no transaction.
      console.log("Apple notification", payload.notificationType, "with no transaction")
      res.status(200).send("ok")
      return
    }
    const tx = verifyAppleJws(data.signedTransactionInfo)
    const renewal = data.signedRenewalInfo ? verifyAppleJws(data.signedRenewalInfo) : null
    const db = getFirestore()
    const businessId = await businessForToken(db, tx.appAccountToken)
    if (!businessId) {
      console.warn("Apple notification for unknown account", payload.notificationType, tx.originalTransactionId)
      res.status(200).send("unknown account")
      return
    }
    await applyState(db, businessId, appleState(tx, renewal))
    console.log("Apple notification applied", payload.notificationType, payload.subtype || "", businessId)
    res.status(200).send("ok")
  } catch (err) {
    console.error("appleStoreNotifications failed", err?.message)
    // 400 for data that doesn't check out (Apple won't fix it by retrying).
    res.status(400).send("rejected")
  }
})

// --- Google: Real-time developer notifications (Pub/Sub) -------------------------

exports.googlePlayNotifications = onMessagePublished(PLAY_TOPIC, async (event) => {
  const msg = event.data?.message?.json
  if (!msg || msg.packageName !== BUNDLE_ID) return
  if (msg.testNotification) {
    console.log("Play test notification received")
    return
  }
  const token = msg.subscriptionNotification?.purchaseToken
  if (!token) return
  const sub = await fetchGoogleSubscription(token)
  const db = getFirestore()
  const businessId = await businessForToken(db, sub.externalAccountIdentifiers?.obfuscatedExternalAccountId)
  if (!businessId) {
    console.warn("Play notification for unknown account", msg.subscriptionNotification?.notificationType)
    return
  }
  await applyState(db, businessId, googleState(sub, token))
  await acknowledgeGoogle(sub, token)
  console.log("Play notification applied", msg.subscriptionNotification?.notificationType, businessId)
})

// --- Verde admin: billing switches -------------------------------------------------

async function getBillingConfig(db) {
  const snap = await db.collection("config").doc("billing").get()
  const data = snap.exists ? snap.data() : {}
  return {
    enforce: data.enforce === true,
    requirePlanAtSignup: data.requirePlanAtSignup === true,
  }
}

exports.adminSetBillingConfig = onCall(async (request) => {
  const db = getFirestore()
  const me = request.auth?.uid ? (await db.collection("users").doc(request.auth.uid).get()).data() : null
  if (!me || me.role !== "admin") throw new HttpsError("permission-denied", "Only a Verde admin can do this.")
  const update = {}
  if (typeof request.data?.enforce === "boolean") update.enforce = request.data.enforce
  if (typeof request.data?.requirePlanAtSignup === "boolean") update.requirePlanAtSignup = request.data.requirePlanAtSignup
  await db.collection("config").doc("billing").set(update, { merge: true })
  return getBillingConfig(db)
})

/**
 * Used when a whole business is deleted. A Google Play subscription is
 * cancelled here so it doesn't renew. Apple doesn't let a server cancel a
 * subscription: the person cancels it in their iPhone's settings, and the
 * delete screen tells them so. Returns which store it was.
 */
async function cancelBusinessStoreSubscription(db, businessId) {
  const data = (await db.collection("businessPlans").doc(businessId).get()).data() || {}
  if (!LIVE.includes(data.subscriptionStatus)) return null
  if (data.billingProvider === "google" && data.googlePurchaseToken && data.storeProductId) {
    await play(
      `purchases/subscriptions/${encodeURIComponent(data.storeProductId)}/tokens/${encodeURIComponent(data.googlePurchaseToken)}:cancel`,
      "POST"
    )
  }
  return data.billingProvider || null
}

exports.cancelBusinessStoreSubscription = cancelBusinessStoreSubscription
exports.verifyAppleJws = verifyAppleJws
exports.appleState = appleState
exports.googleState = googleState
exports.PRODUCTS = PRODUCTS
exports.APPLE_ROOT_G3_SHA256 = APPLE_ROOT_G3_SHA256
