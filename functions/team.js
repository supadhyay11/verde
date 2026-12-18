const { onCall, HttpsError } = require("firebase-functions/v2/https")
const { getFirestore, FieldValue } = require("firebase-admin/firestore")
const { getAuth } = require("firebase-admin/auth")
const { assertRoomForTechnician } = require("./plans")

/**
 * Team management for a business: an "admin" (businessRole) can add
 * technician (or additional admin) logins under their own business,
 * change a teammate's role, or remove one. See BusinessRole in
 * src/types/index.ts and the myBusinessRole()/isBizAdmin() helpers in
 * firestore.rules for the client-side half of this.
 *
 * All three callables run as the Admin SDK (bypasses security rules) and
 * do their own permission check first: the caller must be a signed-in
 * "provider" role account whose OWN businessRole is "admin" (missing
 * businessRole defaults to "admin" - every business created before this
 * feature shipped had exactly one login and it could do everything).
 * That's deliberate: letting a technician create/edit/remove teammates
 * client-side, even through a tightly-scoped Firestore rule, is a much
 * easier place to get a privilege-escalation bug wrong than checking it
 * once, here, in trusted server code.
 */

function normalizePhoneDigits(raw) {
  return (raw || "").replace(/\D/g, "")
}

async function requireCallingAdmin(db, callerUid) {
  if (!callerUid) {
    throw new HttpsError("unauthenticated", "You must be signed in.")
  }
  const callerSnap = await db.collection("users").doc(callerUid).get()
  const caller = callerSnap.exists ? callerSnap.data() : null
  if (!caller || caller.role !== "provider") {
    throw new HttpsError("permission-denied", "Only a business account can manage a team.")
  }
  const callerBusinessRole = caller.businessRole ?? "admin"
  if (callerBusinessRole !== "admin") {
    throw new HttpsError(
      "permission-denied",
      "Only a business admin can manage the team."
    )
  }
  return caller
}

/** US/Canada number as typed -> E.164 ("+19256280936"), or null. */
function toE164(raw) {
  const digits = normalizePhoneDigits(raw)
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  if ((raw || "").trim().startsWith("+") && digits.length >= 8 && digits.length <= 15) return `+${digits}`
  return null
}

/**
 * Adds a technician by PHONE NUMBER only. No login is created here and no
 * password is shared: this saves a pending invite (teamInvites/{e164}).
 * The technician opens Olivio, types that same number, gets a text-message
 * code (Firebase phone sign-in) and, once the code is right,
 * claimTechnicianInvite below turns the invite into their team login.
 * Admins (email + password) still sign up on their own; this is only for
 * technicians. Server-only collection - no client rules open.
 */
exports.createTechnician = onCall(async (request) => {
  const db = getFirestore()
  const caller = await requireCallingAdmin(db, request.auth?.uid)
  // Plan limit (Pro: 3, Premium: 10) - counts pending invites too.
  await assertRoomForTechnician(db, caller.businessId)

  const name = typeof request.data?.name === "string" ? request.data.name.trim() : ""
  const phone = toE164(request.data?.phone)
  if (!name) throw new HttpsError("invalid-argument", "A name is required.")
  if (!phone) {
    throw new HttpsError("invalid-argument", "That doesn't look like a valid phone number.")
  }

  // One account per number: refuse if it is already a login or already invited.
  try {
    await getAuth().getUserByPhoneNumber(phone)
    throw new HttpsError("already-exists", "An account with that phone number already exists.")
  } catch (err) {
    if (err instanceof HttpsError) throw err
    if (err?.code !== "auth/user-not-found") throw new HttpsError("internal", "Couldn't check that number. Try again.")
  }
  const digits = normalizePhoneDigits(phone)
  const taken = await db.collection("users").where("phoneDigits", "==", digits).limit(1).get()
  if (!taken.empty) {
    throw new HttpsError("already-exists", "An account with that phone number already exists.")
  }
  const ref = db.collection("teamInvites").doc(digits)
  const existing = await ref.get()
  if (existing.exists) {
    throw new HttpsError("already-exists", "That number has already been invited.")
  }
  await ref.set({
    businessId: caller.businessId,
    name,
    phone,
    businessRole: "technician",
    invitedBy: request.auth.uid,
    createdAt: FieldValue.serverTimestamp(),
  })
  return { phone }
})

/** Pending (not yet signed in) technician invites for the caller's business. */
exports.listTechnicianInvites = onCall(async (request) => {
  const db = getFirestore()
  const caller = await requireCallingAdmin(db, request.auth?.uid)
  const snap = await db.collection("teamInvites").where("businessId", "==", caller.businessId).get()
  return {
    invites: snap.docs.map((d) => ({ id: d.id, name: d.data().name, phone: d.data().phone })),
  }
})

exports.cancelTechnicianInvite = onCall(async (request) => {
  const db = getFirestore()
  const caller = await requireCallingAdmin(db, request.auth?.uid)
  const id = request.data?.id
  if (typeof id !== "string" || !id) throw new HttpsError("invalid-argument", "id is required.")
  const ref = db.collection("teamInvites").doc(id)
  const snap = await ref.get()
  if (!snap.exists || snap.data().businessId !== caller.businessId) {
    throw new HttpsError("not-found", "That invite no longer exists.")
  }
  await ref.delete()
  return { ok: true }
})

/**
 * Called by a technician right after they pass the text-message code. The
 * phone number comes from their verified sign-in token (never from the
 * request), so only the real owner of an invited number can claim it.
 * First time: creates their team profile and deletes the invite. Later
 * sign-ins: the profile already exists, nothing to do.
 */
exports.claimTechnicianInvite = onCall(async (request) => {
  const uid = request.auth?.uid
  if (!uid) throw new HttpsError("unauthenticated", "You must be signed in.")
  const db = getFirestore()
  const userRef = db.collection("users").doc(uid)
  if ((await userRef.get()).exists) return { ok: true, existing: true }

  const phone = request.auth.token?.phone_number
  if (!phone) throw new HttpsError("failed-precondition", "Sign in with your phone number first.")
  const digits = normalizePhoneDigits(phone)
  const inviteRef = db.collection("teamInvites").doc(digits)

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(inviteRef)
    if (!snap.exists) return null
    const invite = snap.data()
    tx.set(userRef, {
      businessId: invite.businessId,
      role: "provider",
      businessRole: invite.businessRole ?? "technician",
      name: invite.name,
      email: null,
      phone: invite.phone,
      phoneDigits: digits,
      createdAt: FieldValue.serverTimestamp(),
    })
    tx.delete(inviteRef)
    return invite
  })

  if (!result) {
    // Not invited: don't leave a stray login behind.
    await getAuth().deleteUser(uid).catch(() => {})
    throw new HttpsError(
      "not-found",
      "This number hasn't been added to a team. Ask your garden service to add you."
    )
  }
  await getAuth().updateUser(uid, { displayName: result.name }).catch(() => {})
  return { ok: true, existing: false }
})

exports.updateTeamMemberRole = onCall(async (request) => {
  const db = getFirestore()
  const caller = await requireCallingAdmin(db, request.auth?.uid)

  const targetUid = request.data?.uid
  const businessRole = request.data?.businessRole
  if (typeof targetUid !== "string" || !targetUid) {
    throw new HttpsError("invalid-argument", "uid is required.")
  }
  if (businessRole !== "admin" && businessRole !== "technician") {
    throw new HttpsError("invalid-argument", "businessRole must be \"admin\" or \"technician\".")
  }

  const targetRef = db.collection("users").doc(targetUid)
  const targetSnap = await targetRef.get()
  if (!targetSnap.exists) throw new HttpsError("not-found", "That teammate no longer exists.")
  const target = targetSnap.data()
  if (target.businessId !== caller.businessId || target.role !== "provider") {
    throw new HttpsError("permission-denied", "That account isn't on your team.")
  }

  if (targetUid === request.auth.uid && businessRole !== "admin") {
    throw new HttpsError(
      "failed-precondition",
      "You can't demote yourself - have another admin change your role instead."
    )
  }

  if ((target.businessRole ?? "admin") === "admin" && businessRole === "technician") {
    // Demoting an admin - make sure at least one admin is left standing,
    // or the business would end up with nobody able to manage it.
    const teamSnap = await db.collection("users").where("businessId", "==", caller.businessId).get()
    const otherAdmins = teamSnap.docs.filter(
      (d) => d.id !== targetUid && (d.data().businessRole ?? "admin") === "admin"
    )
    if (otherAdmins.length === 0) {
      throw new HttpsError(
        "failed-precondition",
        "This business needs at least one admin - promote someone else first."
      )
    }
  }

  await targetRef.update({ businessRole })
  return { ok: true }
})

exports.removeTeamMember = onCall(async (request) => {
  const db = getFirestore()
  const caller = await requireCallingAdmin(db, request.auth?.uid)

  const targetUid = request.data?.uid
  if (typeof targetUid !== "string" || !targetUid) {
    throw new HttpsError("invalid-argument", "uid is required.")
  }
  if (targetUid === request.auth.uid) {
    throw new HttpsError(
      "failed-precondition",
      "Use \"Delete my account\" in Profile to remove your own login."
    )
  }

  const targetRef = db.collection("users").doc(targetUid)
  const targetSnap = await targetRef.get()
  if (!targetSnap.exists) throw new HttpsError("not-found", "That teammate no longer exists.")
  const target = targetSnap.data()
  if (target.businessId !== caller.businessId || target.role !== "provider") {
    throw new HttpsError("permission-denied", "That account isn't on your team.")
  }

  if ((target.businessRole ?? "admin") === "admin") {
    const teamSnap = await db.collection("users").where("businessId", "==", caller.businessId).get()
    const otherAdmins = teamSnap.docs.filter(
      (d) => d.id !== targetUid && (d.data().businessRole ?? "admin") === "admin"
    )
    if (otherAdmins.length === 0) {
      throw new HttpsError(
        "failed-precondition",
        "This business needs at least one admin - promote someone else before removing this one."
      )
    }
  }

  // Jobs/customers/messages this teammate touched are left exactly as
  // they are (e.g. a past job's technicianId keeps pointing at this uid,
  // same as any other completed-job history) - only their login goes
  // away. Removing a technician is not the same as un-claiming a
  // customer's property; there's no customer-facing record tied to a
  // technician account to unwind.
  await getAuth().deleteUser(targetUid).catch((err) => {
    if (err?.code !== "auth/user-not-found") throw err
  })
  await targetRef.delete()

  return { ok: true }
})
