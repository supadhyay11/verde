// Checks for functions/store-billing.js. Run: node --test test/
// Uses a throwaway certificate chain shaped like Apple's (fixtures/), never
// real purchases.
const test = require("node:test")
const assert = require("node:assert")
const crypto = require("crypto")
const fs = require("fs")
const path = require("path")
const { verifyAppleJws, appleState, googleState, APPLE_ROOT_G3_SHA256 } = require("../store-billing")

const fx = (f) => fs.readFileSync(path.join(__dirname, "fixtures", f), "utf8")
const der = (pem) => new crypto.X509Certificate(pem).raw.toString("base64")
const ROOT_FP = new crypto.X509Certificate(fx("root.pem")).fingerprint256

function sign(payload, { leaf = "leaf.pem", key = "leaf.key" } = {}) {
  const header = { alg: "ES256", x5c: [der(fx(leaf)), der(fx("inter.pem")), der(fx("root.pem"))] }
  const h = Buffer.from(JSON.stringify(header)).toString("base64url")
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const sig = crypto.sign("sha256", Buffer.from(`${h}.${p}`), { key: fx(key), dsaEncoding: "ieee-p1363" })
  return `${h}.${p}.${sig.toString("base64url")}`
}

test("accepts a correctly signed payload", () => {
  const out = verifyAppleJws(sign({ productId: "verde_pro_monthly" }), { rootFingerprint: ROOT_FP })
  assert.equal(out.productId, "verde_pro_monthly")
})

test("rejects a root that isn't Apple's", () => {
  assert.throws(() => verifyAppleJws(sign({ a: 1 })), /not signed by Apple/)
})

test("rejects a changed payload", () => {
  const [h, , s] = sign({ productId: "verde_pro_monthly" }).split(".")
  const forged = Buffer.from(JSON.stringify({ productId: "verde_premium_monthly" })).toString("base64url")
  assert.throws(() => verifyAppleJws(`${h}.${forged}.${s}`, { rootFingerprint: ROOT_FP }), /bad signature/)
})

test("rejects a leaf without Apple's marker", () => {
  assert.throws(
    () => verifyAppleJws(sign({ a: 1 }, { leaf: "plainleaf.pem" }), { rootFingerprint: ROOT_FP }),
    /not an App Store signing certificate/
  )
})

test("pinned Apple root fingerprint is well formed", () => {
  assert.match(APPLE_ROOT_G3_SHA256, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
})

const NOW = Date.parse("2027-01-15T00:00:00Z")
const tx = (o) => ({ productId: "verde_pro_monthly", originalTransactionId: "1000", expiresDate: NOW + 86400000, ...o })

test("Apple: paid up is active", () => {
  const s = appleState(tx(), { autoRenewStatus: 1 }, NOW)
  assert.equal(s.plan, "pro")
  assert.equal(s.subscriptionStatus, "active")
  assert.equal(s.cancelAtPeriodEnd, false)
})

test("Apple: auto-renew off shows as ending", () => {
  assert.equal(appleState(tx(), { autoRenewStatus: 0 }, NOW).cancelAtPeriodEnd, true)
})

test("Apple: billing retry is past_due, lapsed is expired, refund is canceled", () => {
  assert.equal(appleState(tx({ expiresDate: NOW - 1 }), { isInBillingRetryPeriod: true }, NOW).subscriptionStatus, "past_due")
  assert.equal(appleState(tx({ expiresDate: NOW - 1 }), null, NOW).subscriptionStatus, "expired")
  assert.equal(appleState(tx({ revocationDate: NOW - 5 }), null, NOW).subscriptionStatus, "canceled")
})

test("Apple: Premium product maps to premium plan; unknown product throws", () => {
  assert.equal(appleState(tx({ productId: "verde_premium_monthly" }), null, NOW).plan, "premium")
  assert.throws(() => appleState(tx({ productId: "other" }), null, NOW))
})

const sub = (o) => ({
  subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
  lineItems: [{ productId: "verde_premium_monthly", expiryTime: new Date(NOW + 86400000).toISOString(), autoRenewingPlan: { autoRenewEnabled: true } }],
  ...o,
})

test("Google: states map to Verde statuses", () => {
  assert.equal(googleState(sub(), "tok", NOW).subscriptionStatus, "active")
  assert.equal(googleState(sub(), "tok", NOW).plan, "premium")
  const canceled = googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" }), "tok", NOW)
  assert.equal(canceled.subscriptionStatus, "active")
  assert.equal(canceled.cancelAtPeriodEnd, true)
  assert.equal(googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" }), "tok", NOW).subscriptionStatus, "past_due")
  assert.equal(googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_ON_HOLD" }), "tok", NOW).subscriptionStatus, "on_hold")
  assert.equal(googleState(sub({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" }), "tok", NOW).subscriptionStatus, "expired")
})
