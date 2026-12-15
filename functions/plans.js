const { onCall, HttpsError } = require("firebase-functions/v2/https")
const { onDocumentCreated } = require("firebase-functions/v2/firestore")
const { getFirestore, FieldValue } = require("firebase-admin/firestore")

/**
 * Verde plans. Pro is $39.99/month for up to 3 crew, Premium is
 * $69.99/month for up to 10 crew, and larger teams contact us; every feature is in both. A "technician" here
 * is anyone with a service login in the business (the owner and every
 * teammate, admin or technician role), i.e. every users/{uid} doc with
 * role "provider" in that business.
 *
 * The plan lives in businessPlans/{businessId}, NOT on the business doc:
 * a provider can edit their own business doc from the client, so a plan
 * stored there could be upgraded by the very person it limits. Nothing in
 * firestore.rules matches businessPlans, so clients can't read or write it
 * at all - only these Cloud Functions (Admin SDK) do, and the app asks for
 * its plan through getTeamPlan.
 *
 * A business with no businessPlans doc (everything created before plans
 * existed) counts as Pro with no trial date.
 *
 * Payment: Apple in-app purchase and Google Play Billing
 * (functions/store-billing.js) write plan, subscriptionStatus and
 * currentPeriodEnd here, from the phone app's purchase and from the stores'
 * own notifications. (functions/stripe-billing.js is kept for later but is
 * not deployed.)
 */

const PLANS = {
  pro: { name: "Pro", maxTechnicians: 3 },
  premium: { name: "Premium", maxTechnicians: 10 },
}

// New businesses that sign up on or before this moment get 3 months free;
// later signups get the shorter trial below. One place to change the date.
const PROMO_ENDS_AT = new Date("2027-01-01T08:00:00Z") // end of Dec 31, 2026, Pacific
const PROMO_TRIAL_DAYS = 90
const STANDARD_TRIAL_DAYS = 14

function planKey(data) {
  return data && PLANS[data.plan] ? data.plan : "pro"
}

async function countTechnicians(db, businessId) {
  const snap = await db
    .collection("users")
    .where("businessId", "==", businessId)
    .where("role", "==", "provider")
    .count()
    .get()
  return snap.data().count
}

/**
 * Whether the business may use Verde right now:
 *   "active"  - paid subscription
 *   "grace"   - a payment failed (the store is retrying), or the free trial ended
 *               a few days ago; keep working but warn
 *   "trial"   - free trial still running
 *   "expired" - trial over and no live subscription
 * Only "expired" can lock the app, and only when config/billing.enforce is
 * true (see adminSetBillingConfig in functions/store-billing.js).
 */
// Businesses created before Verde's paid plans were added (test accounts and
// early users) stay free until the end of Mar 31, 2027 Pacific, the same rule
// Tadpool uses. Change these two dates to change that.
const EXISTING_CUTOFF = new Date("2026-12-13T08:00:00Z")
const EXISTING_FREE_UNTIL = "2027-04-01T07:00:00.000Z"

function toDate(v) {
  if (!v) return null
  if (typeof v.toDate === "function") return v.toDate()
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

/** The date the business's free time ends, after the existing-business rule. */
function effectiveTrialEnd(data) {
  const created = toDate(data?.createdAt)
  const existing = !data || !data.trialEndsAt || (created && created < EXISTING_CUTOFF)
  if (!existing) return data.trialEndsAt
  const own = toDate(data?.trialEndsAt)
  return own && own > new Date(EXISTING_FREE_UNTIL) ? own.toISOString() : EXISTING_FREE_UNTIL
}

/** A business that signed up after paid plans launched (not one of the
 * grandfathered ones). When config/billing.requirePlanAtSignup is on, those
 * are sent to the plan screen first. */
function isNewBusiness(data) {
  const created = toDate(data?.createdAt)
  return !!(data && data.trialEndsAt && created && created >= EXISTING_CUTOFF)
}

const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "incomplete"]

// After the free time ends with no plan, the business keeps working for a few
// more days (with a warning) before the app goes view-only.
const GRACE_DAYS = 5

function accessFrom(data, now = Date.now()) {
  const status = data?.subscriptionStatus
  if (status === "active" || status === "trialing") return "active"
  if (status === "past_due") return "grace"
  const end = new Date(effectiveTrialEnd(data)).getTime()
  if (end > now) return "trial"
  return now < end + GRACE_DAYS * 86400000 ? "grace" : "expired"
}

/** When the grace days after an ended free period run out (null once a plan exists). */
function graceEndsAt(data) {
  const status = data?.subscriptionStatus
  if (status === "active" || status === "trialing" || status === "past_due") return null
  return new Date(new Date(effectiveTrialEnd(data)).getTime() + GRACE_DAYS * 86400000).toISOString()
}

async function getPlanInfo(db, businessId) {
  const [planSnap, used, configSnap] = await Promise.all([
    db.collection("businessPlans").doc(businessId).get(),
    countTechnicians(db, businessId),
    db.collection("config").doc("billing").get(),
  ])
  const data = planSnap.exists ? planSnap.data() : null
  const config = configSnap.exists ? configSnap.data() : {}
  const key = planKey(data)
  return {
    plan: key,
    planName: PLANS[key].name,
    maxTechnicians: PLANS[key].maxTechnicians,
    used,
    trialEndsAt: effectiveTrialEnd(data),
    subscriptionStatus: data?.subscriptionStatus ?? null,
    currentPeriodEnd: data?.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: data?.cancelAtPeriodEnd === true,
    interval: data?.interval ?? null,
    hasBillingAccount: !!data?.billingProvider,
    billingProvider: data?.billingProvider ?? null,
    access: accessFrom(data),
    // True while a new business is still in its free trial but has not yet
    // subscribed, and Verde has chosen to ask for a plan at signup
    // (config/billing.requirePlanAtSignup, off by default). The phone app
    // then sends its admin to the plan screen until this is false.
    needsPlanSetup:
      config.requirePlanAtSignup === true &&
      isNewBusiness(data) &&
      !LIVE_STATUSES.includes(data?.subscriptionStatus) &&
      accessFrom(data) === "trial",
    graceEndsAt: graceEndsAt(data),
    enforce: config.enforce === true,
  }
}

/** Throws if adding one more technician would go over the business's plan. */
async function assertRoomForTechnician(db, businessId) {
  const info = await getPlanInfo(db, businessId)
  if (info.used >= info.maxTechnicians) {
    throw new HttpsError(
      "failed-precondition",
      info.plan === "pro"
        ? `Your Pro plan includes up to ${info.maxTechnicians} crew. Upgrade to Premium (up to ${PLANS.premium.maxTechnicians} crew) to add more.`
        : `Your Premium plan includes up to ${info.maxTechnicians} crew. For more than 10 crew, contact us at admin@dayolabs.com and we'll set up a plan for you.`
    )
  }
}

// Every new business starts on Pro with a trial end date, set here (server
// side) so it can't be edited from the app.
exports.onBusinessCreatedSetPlan = onDocumentCreated("businesses/{businessId}", async (event) => {
  const now = new Date()
  const days = now <= PROMO_ENDS_AT ? PROMO_TRIAL_DAYS : STANDARD_TRIAL_DAYS
  const trialEndsAt = new Date(now.getTime() + days * 86400000).toISOString()
  await getFirestore()
    .collection("businessPlans")
    .doc(event.params.businessId)
    .set({ plan: "pro", trialEndsAt, createdAt: FieldValue.serverTimestamp() }, { merge: true })
})

exports.getTeamPlan = onCall(async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me) throw new HttpsError("permission-denied", "No account found.")
  let businessId = me.businessId
  // A Verde admin may look up any business (used by the Admin page).
  if (me.role === "admin" && typeof request.data?.businessId === "string") {
    businessId = request.data.businessId
  } else if (me.role !== "provider") {
    throw new HttpsError("permission-denied", "Only a business account has a plan.")
  }
  if (!businessId) throw new HttpsError("not-found", "No business found.")
  return getPlanInfo(db, businessId)
})

// Verde admin only: moves a business between plans by hand (e.g. a deal
// agreed outside the app). A business that pays through the App Store or
// Google Play gets its plan from store-billing.js instead.
exports.adminSetBusinessPlan = onCall(async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "admin") {
    throw new HttpsError("permission-denied", "Only an admin account can change a plan.")
  }
  const { businessId, plan } = request.data || {}
  if (typeof businessId !== "string" || !businessId || !PLANS[plan]) {
    throw new HttpsError("invalid-argument", "businessId and a valid plan are required.")
  }
  if (plan === "pro") {
    const used = await countTechnicians(db, businessId)
    if (used > PLANS.pro.maxTechnicians) {
      throw new HttpsError(
        "failed-precondition",
        `This business has ${used} technicians. Pro allows ${PLANS.pro.maxTechnicians}, so remove some first.`
      )
    }
  }
  await db.collection("businessPlans").doc(businessId).set({ plan }, { merge: true })
  return getPlanInfo(db, businessId)
})

exports.assertRoomForTechnician = assertRoomForTechnician
exports.PLANS = PLANS
exports.getPlanInfo = getPlanInfo
exports.countTechnicians = countTechnicians
exports.accessFrom = accessFrom
exports.graceEndsAt = graceEndsAt
exports.effectiveTrialEnd = effectiveTrialEnd
