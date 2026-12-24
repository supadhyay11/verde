const { onCall, HttpsError } = require("firebase-functions/v2/https")
const { onDocumentCreated } = require("firebase-functions/v2/firestore")
const { onSchedule } = require("firebase-functions/v2/scheduler")
const { getFirestore, FieldValue } = require("firebase-admin/firestore")

/**
 * Olivio plans. Pro is $39.99/month for up to 3 technicians, Premium is
 * $69.99/month for up to 10; every feature is in both. A "technician" here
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
 * Payment goes through the App Store / Google Play (native subscriptions).
 * A store-verified purchase (via the subscription webhook, added once the
 * store plans exist) writes these fields here: `plan`, `store` ("apple" |
 * "google"), `subscriptionActive` (boolean) and `renewsAt` (ISO string).
 * Clients never write them. Until then every business is on its free trial.
 */

const PLANS = {
  pro: { name: "Pro", maxTechnicians: 3 },
  premium: { name: "Premium", maxTechnicians: 10 },
}

// Every new business gets the same free trial. After it ends (and nothing is
// paid) the account becomes read-only: see lockExpiredTrials below and the
// bizWritable() rule in firestore.rules. One place to change the length.
const TRIAL_DAYS = 30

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
  // Pending phone invites hold a seat too, so the limit can't be dodged by
  // inviting many numbers before anyone signs in.
  const pending = await db
    .collection("teamInvites")
    .where("businessId", "==", businessId)
    .count()
    .get()
  return snap.data().count + pending.data().count
}

async function getPlanInfo(db, businessId) {
  const [planSnap, used] = await Promise.all([
    db.collection("businessPlans").doc(businessId).get(),
    countTechnicians(db, businessId),
  ])
  const data = planSnap.exists ? planSnap.data() : null
  const key = planKey(data)
  const trialEndsAt = data?.trialEndsAt ?? null
  const subscribed = data?.subscriptionActive === true
  // trial = free period running, active = paid through a store,
  // expired = trial over and nothing paid. (Shown in the app; not yet used
  // to lock anyone out.)
  const adminLocked = data?.adminLocked === true
  const status = adminLocked
    ? "expired"
    : subscribed
    ? "active"
    : trialEndsAt && new Date(trialEndsAt) > new Date()
      ? "trial"
      : trialEndsAt
        ? "expired"
        : "trial"
  return {
    plan: key,
    planName: PLANS[key].name,
    maxTechnicians: Number.isInteger(data?.maxTechniciansOverride)
      ? data.maxTechniciansOverride
      : PLANS[key].maxTechnicians,
    used,
    trialEndsAt,
    status,
    adminLocked,
    store: data?.store ?? null,
    interval: data?.interval ?? null,
    hasWebSubscription: Boolean(data?.stripeCustomerId),
    renewsAt: data?.renewsAt ?? null,
  }
}

/** Throws if the business's trial has ended and nothing is paid (read-only). */
async function assertWritable(db, businessId) {
  const info = await getPlanInfo(db, businessId)
  if (info.status === "expired") {
    throw new HttpsError(
      "failed-precondition",
      "Your free trial has ended, so your account is read-only. Choose a plan to keep making changes."
    )
  }
}

/** Throws if adding one more technician would go over the business's plan. */
async function assertRoomForTechnician(db, businessId) {
  await assertWritable(db, businessId)
  const info = await getPlanInfo(db, businessId)
  if (info.used >= info.maxTechnicians) {
    throw new HttpsError(
      "failed-precondition",
      info.plan === "pro"
        ? `Your Pro plan includes up to ${info.maxTechnicians} crew members. Upgrade to Premium (up to ${PLANS.premium.maxTechnicians}) to add more.`
        : `Your Premium plan includes up to ${info.maxTechnicians} crew members. Contact support@dayolabs.com if you need a larger team.`
    )
  }
}

// Every new business starts on Pro with a trial end date, set here (server
// side) so it can't be edited from the app.
exports.onBusinessCreatedSetPlan = onDocumentCreated("businesses/{businessId}", async (event) => {
  const now = new Date()
  const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * 86400000).toISOString()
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
  // A Olivio admin may look up any business (used by the Admin page).
  if (me.role === "admin" && typeof request.data?.businessId === "string") {
    businessId = request.data.businessId
  } else if (me.role !== "provider") {
    throw new HttpsError("permission-denied", "Only a business account has a plan.")
  }
  if (!businessId) throw new HttpsError("not-found", "No business found.")
  return getPlanInfo(db, businessId)
})

// Olivio admin only: until card payments exist, this is how a business is
// moved between plans.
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
        `This business has ${used} crew members. Pro allows ${PLANS.pro.maxTechnicians}, so remove some first.`
      )
    }
  }
  await db.collection("businessPlans").doc(businessId).set({ plan }, { merge: true })
  return getPlanInfo(db, businessId)
})

// Olivio admin only, read-only: every business's plan/trial status for the
// admin console (clients can't read businessPlans directly).
exports.adminListBusinessPlans = onCall(async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "admin") {
    throw new HttpsError("permission-denied", "Only an admin account can view plans.")
  }
  const businesses = await db.collection("businesses").select().get()
  const plans = {}
  await Promise.all(
    businesses.docs.map(async (b) => {
      const info = await getPlanInfo(db, b.id)
      plans[b.id] = {
        planName: info.planName,
        status: info.status,
        trialEndsAt: info.trialEndsAt,
        store: info.store,
        interval: info.interval,
        used: info.used,
        maxTechnicians: info.maxTechnicians,
        adminLocked: info.adminLocked,
        plan: info.plan,
      }
    })
  )
  return { plans }
})

// Olivio admin only: change one business's plan, trial, lock or technician
// limit. Every action is also written to adminAudit so there is a record.
exports.adminUpdateBusiness = onCall(async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "admin") {
    throw new HttpsError("permission-denied", "Only an admin account can do this.")
  }
  const { businessId, action, plan, days, max } = request.data || {}
  if (typeof businessId !== "string" || !businessId) {
    throw new HttpsError("invalid-argument", "businessId is required.")
  }
  if (!(await db.collection("businesses").doc(businessId).get()).exists) {
    throw new HttpsError("not-found", "No such business.")
  }
  const ref = db.collection("businessPlans").doc(businessId)
  const cur = (await ref.get()).data() || {}
  const update = {}
  switch (action) {
    case "setPlan": {
      if (!PLANS[plan]) throw new HttpsError("invalid-argument", "Unknown plan.")
      if (plan === "pro") {
        const used = await countTechnicians(db, businessId)
        if (used > PLANS.pro.maxTechnicians && !Number.isInteger(cur.maxTechniciansOverride)) {
          throw new HttpsError(
            "failed-precondition",
            `This business has ${used} crew members. Pro allows ${PLANS.pro.maxTechnicians}.`
          )
        }
      }
      update.plan = plan
      break
    }
    case "extendTrial": {
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        throw new HttpsError("invalid-argument", "days must be 1 to 365.")
      }
      const base = cur.trialEndsAt && new Date(cur.trialEndsAt).getTime() > Date.now()
        ? new Date(cur.trialEndsAt).getTime()
        : Date.now()
      update.trialEndsAt = new Date(base + days * 86400000).toISOString()
      update.locked = false
      break
    }
    case "markPaid":
      update.subscriptionActive = true
      update.store = cur.store || "admin"
      update.locked = false
      break
    case "unmarkPaid":
      if (cur.store !== "admin") {
        throw new HttpsError("failed-precondition", "This business pays through a store; only a manually marked one can be unmarked here.")
      }
      update.subscriptionActive = false
      update.store = null
      break
    case "lock":
      update.adminLocked = true
      update.locked = true
      break
    case "unlock":
      update.adminLocked = false
      break
    case "setMaxTechnicians":
      if (max === null) {
        update.maxTechniciansOverride = FieldValue.delete()
      } else if (Number.isInteger(max) && max >= 1 && max <= 500) {
        update.maxTechniciansOverride = max
      } else {
        throw new HttpsError("invalid-argument", "max must be 1 to 500, or null to reset.")
      }
      break
    default:
      throw new HttpsError("invalid-argument", "Unknown action.")
  }
  await ref.set(update, { merge: true })
  await db.collection("adminAudit").add({
    at: new Date().toISOString(),
    adminUid: uid,
    businessId,
    action,
    plan: plan ?? null,
    days: days ?? null,
    max: max ?? null,
  })
  if (action === "unlock") {
    // Re-evaluate the trial-based lock right away instead of waiting an hour.
    const d = (await ref.get()).data() || {}
    const expired =
      d.subscriptionActive !== true && !!d.trialEndsAt && new Date(d.trialEndsAt).getTime() <= Date.now()
    await ref.set({ locked: expired }, { merge: true })
  }
  return getPlanInfo(db, businessId)
})

// Olivio admin only: fill a DEMO business (id starting "demo-") with made-up
// customers, visits and invoices for store screenshots and app review. No
// emails are set, so nothing is ever sent to anyone. Safe to run again: it
// does nothing if the business already has customers.
exports.adminSeedDemoBusiness = onCall(async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const me = (await db.collection("users").doc(uid).get()).data()
  if (!me || me.role !== "admin") {
    throw new HttpsError("permission-denied", "Only an admin account can do this.")
  }
  const businessId = request.data?.businessId
  if (typeof businessId !== "string" || !businessId.startsWith("demo-")) {
    throw new HttpsError("invalid-argument", "Only demo businesses (ids starting demo-) can be filled.")
  }
  const biz = await db.collection("businesses").doc(businessId).get()
  if (!biz.exists) throw new HttpsError("not-found", "No such business.")
  const existing = await db.collection("properties").where("businessId", "==", businessId).limit(1).get()
  if (!existing.empty) return { ok: true, skipped: true }

  const day = (offset) => {
    const d = new Date(Date.now() + offset * 86400000)
    return d.toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" })
  }
  const now = new Date().toISOString()
  const customers = [
    ["Maria Hernandez", "es", "412 Oak Hollow Dr, Walnut Creek, CA 94596", "(925) 555-0111", 140],
    ["The Patel Family", "en", "88 Sycamore Ln, Walnut Creek, CA 94597", "(925) 555-0112", 180],
    ["Robert & Linda Chen", "en", "1520 Hillcrest Ave, Pleasant Hill, CA 94523", "(925) 555-0113", 160],
    ["Carlos Ramirez", "es", "27 Willow Bend Ct, Lafayette, CA 94549", "(925) 555-0114", 120],
    ["Jennifer Brooks", "en", "905 Meadow View Rd, Orinda, CA 94563", "(925) 555-0115", 220],
    ["Oakridge Dental Office", "en", "300 Main St Suite 4, Walnut Creek, CA 94596", "(925) 555-0116", 260],
  ]
  const props = []
  for (let i = 0; i < customers.length; i++) {
    const [customerName, language, address, phone, monthlyRate] = customers[i]
    const ref = db.collection("properties").doc()
    await ref.set({
      businessId,
      customerName,
      language,
      address,
      phone,
      monthlyRate,
      ownerId: null,
      claimed: false,
      inviteCode: `DEMO${i + 1}${Math.random().toString(36).slice(2, 4).toUpperCase()}`,
      createdAt: now,
    })
    props.push({ id: ref.id, customerName, address, monthlyRate })
  }
  const tasks = (done) =>
    ["Mow and edge lawn", "Trim hedges and shrubs", "Weed flower beds", "Blow off walkways"].map((label, i) => ({
      id: `t${i + 1}`,
      label,
      done,
    }))
  const jobs = [
    [0, "scheduled", "Weekly Garden Service", day(0), "08:30 AM", 60, "weekly"],
    [1, "scheduled", "Lawn Mowing", day(0), "10:00 AM", 45, "weekly"],
    [2, "scheduled", "Hedge & Shrub Trimming", day(0), "01:00 PM", 90, "none"],
    [3, "scheduled", "Full Service", day(1), "09:00 AM", 75, "biweekly"],
    [4, "scheduled", "Seasonal Cleanup", day(2), "11:00 AM", 120, "none"],
    [5, "completed", "Weekly Garden Service", day(-1), "09:00 AM", 60, "weekly"],
    [0, "completed", "Weekly Garden Service", day(-7), "08:30 AM", 60, "weekly"],
    [1, "completed", "Lawn Mowing", day(-3), "10:00 AM", 45, "weekly"],
  ]
  for (const [pi, status, serviceType, scheduledDate, scheduledTime, estMinutes, recurrence] of jobs) {
    const p = props[pi]
    await db.collection("jobs").add({
      businessId,
      propertyId: p.id,
      ownerId: null,
      technicianId: null,
      status,
      serviceType,
      scheduledDate,
      scheduledTime,
      estMinutes,
      tasks: tasks(status === "completed"),
      recurrence,
      createdAt: now,
      ...(status === "completed" ? { completedAt: `${scheduledDate}T17:00:00.000Z` } : {}),
      reportCustomerName: p.customerName,
      reportAddress: p.address,
      reportBusinessName: biz.data().name,
    })
  }
  const invoices = [
    [0, "December 2026", "paid"],
    [1, "December 2026", "unpaid"],
    [2, "December 2026", "unpaid"],
    [5, "November 2026", "paid"],
  ]
  let n = 1000
  for (const [pi, period, status] of invoices) {
    const p = props[pi]
    await db.collection("invoices").add({
      businessId,
      propertyId: p.id,
      ownerId: null,
      amount: p.monthlyRate,
      period,
      status,
      createdAt: now,
      invoiceNumber: n++,
      dueDate: day(10),
      ...(status === "paid" ? { paidAt: now } : {}),
    })
  }
  await db.collection("businesses").doc(businessId).set({ nextInvoiceNumber: n }, { merge: true })
  return { ok: true, customers: props.length, jobs: jobs.length, invoices: invoices.length }
})

exports.assertRoomForTechnician = assertRoomForTechnician
exports.assertWritable = assertWritable

// Firestore rules can't parse the ISO trial date, so this keeps a simple
// `locked` flag on each plan doc (true = trial over and nothing paid) that
// the rules read. Runs hourly, so a trial ending or a purchase lands within
// the hour; a purchase also clears it immediately wherever the plan is
// activated (subscriptionActive wins in the rules).
exports.lockExpiredTrials = onSchedule("every 60 minutes", async () => {
  const db = getFirestore()
  const snap = await db.collection("businessPlans").get()
  const now = Date.now()
  let batch = db.batch()
  let n = 0
  for (const doc of snap.docs) {
    const d = doc.data()
    const locked =
      d.adminLocked === true ||
      (d.subscriptionActive !== true && !!d.trialEndsAt && new Date(d.trialEndsAt).getTime() <= now)
    if ((d.locked === true) !== locked) {
      batch.update(doc.ref, { locked })
      if (++n % 400 === 0) {
        await batch.commit()
        batch = db.batch()
      }
    }
  }
  await batch.commit()
})
