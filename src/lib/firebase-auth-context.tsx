import { tr, getLang } from "@/lib/i18n/core"
import * as React from "react"
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  RecaptchaVerifier,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  type ConfirmationResult,
  signOut,
  updateProfile,
  type User as FirebaseUser,
  revokeAccessToken,
} from "firebase/auth"
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore"
import { httpsCallable } from "firebase/functions"
import { auth, db, functions } from "@/lib/firebase"
import { clearStoredReferral, getStoredReferral } from "@/lib/referral"
import { getSignupSource } from "@/lib/attribution"
import { clearImpersonatingSession } from "@/pages/ImpersonatePage"
import type { AppUser, UserRole } from "@/types"

interface SignUpProviderInput {
  role: "provider"
  name: string
  email: string
  password: string
  phone?: string
  businessName: string
  businessAddress: string
  customerCountRange?: string
  teamSizeRange?: string
  businessPhone?: string
  website?: string
  hours?: string
}

interface SignUpOwnerInput {
  role: "owner"
  name: string
  email: string
  password: string
  phone?: string
  inviteCode: string
}

type SignUpInput = SignUpProviderInput | SignUpOwnerInput

/** What a first-time Google/Apple sign-in still has to tell us. */
export type FinishSetupInput =
  | { role: "provider"; name: string; businessName: string; businessAddress: string; phone?: string }
  | { role: "owner"; name: string; inviteCode: string; phone?: string }

type SocialProvider = "google" | "apple"

interface NativeAuthPlugin {
  signInWithGoogle: (opts?: Record<string, unknown>) => Promise<SocialNativeResult>
  signInWithApple: (opts?: Record<string, unknown>) => Promise<SocialNativeResult>
}
interface SocialNativeResult {
  credential?: { idToken?: string; accessToken?: string; nonce?: string; authorizationCode?: string }
}

/** The native Google/Apple sign-in plugin, present only inside the Olivio
 * iPhone/Android app (see native-shell). Google blocks its sign-in page
 * inside an app's embedded browser, so the apps use the phone's own sign-in. */
function nativeAuthPlugin(): NativeAuthPlugin | undefined {
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> }
  }).Capacitor
  if (!cap?.isNativePlatform?.()) return undefined
  return cap.Plugins?.FirebaseAuthentication as NativeAuthPlugin | undefined
}

interface AuthContextValue {
  user: AppUser | null
  loading: boolean
  error: string | null
  /** Mirrors the signed-in Firebase Auth user's own `emailVerified` flag -
   * undefined while signed out. This is a soft gate only: the account is
   * fully usable either way (see the verify-email banner in AppShell.tsx),
   * it's just surfaced so the UI can remind an unverified provider to
   * check their inbox. Kept fresh by re-checking on window focus, since
   * clicking the verification link happens in a separate tab and Firebase
   * Auth doesn't push that change to already-open sessions on its own. */
  emailVerified: boolean | undefined
  /** Re-sends the verification email to the signed-in user's address.
   * Throws if nobody's signed in or Firebase Auth rate-limits the resend
   * (it allows only so many in a short window). */
  resendVerificationEmail: () => Promise<void>
  /** Re-reads the signed-in account's emailVerified flag (and refreshes the
   * ID token) - call after a one-time code is accepted. */
  refreshEmailVerified: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  /** Same as signIn, but accepts either an email or a phone number as the
   * identifier - see resolveLoginEmail below for how a phone number gets
   * resolved to the matching account's email first. */
  signInWithIdentifier: (identifier: string, password: string) => Promise<void>
  /** Technician sign-in: texts a 6-digit code to the phone number. */
  sendPhoneCode: (phone: string) => Promise<void>
  /** Checks the code; on success the technician is signed in (the first time,
   * their team invite is turned into their profile). */
  confirmPhoneCode: (code: string) => Promise<void>
  signUp: (input: SignUpInput) => Promise<void>
  /** Google / Apple sign-in. Existing accounts with the same email are
   * signed straight in; brand-new people get `needsSetup` = true and are sent
   * to the finish-setup screen. Resolves quietly if the person cancels. */
  signInWithSocial: (provider: SocialProvider) => Promise<void>
  /** True when someone signed in with Google/Apple but has no Olivio profile yet. */
  needsSetup: boolean
  /** The name/email Google or Apple gave us, to pre-fill the setup screen. */
  socialProfile: { name: string; email: string } | null
  /** Creates the business/profile for a first-time Google/Apple sign-in. */
  completeSetup: (input: FinishSetupInput) => Promise<void>
  logout: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  /** Updates the signed-in user's own name/phone - both their users/{uid}
   * Firestore doc (the source of truth read back into `user` above) and,
   * for name, the Firebase Auth displayName too, so the two never drift
   * apart. Email is deliberately not editable here - changing it needs
   * Firebase Auth's own re-verification flow, not a plain profile edit. */
  updateUserProfile: (patch: { name?: string; phone?: string; language?: "en" | "es" }) => Promise<void>
  /** Permanently deletes the signed-in user's own account (Firestore
   * profile + Firebase Auth sign-in, plus their whole business if this is
   * a provider - see functions/self-delete-account.js) and signs them
   * out. Required so the app satisfies App Store Guideline 5.1.1(v). */
  deleteMyAccount: () => Promise<void>
  clearError: () => void
}

const AuthContext = React.createContext<AuthContextValue | undefined>(
  undefined
)

function randomBusinessId() {
  return `biz-${Math.random().toString(36).slice(2, 10)}`
}

// Excludes visually ambiguous characters (0/O, 1/I/L) for a code customers
// will be typing in by hand.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
function randomInviteCode() {
  // Cryptographic randomness (not Math.random, which is predictable) -
  // an invite code is a credential that lets someone claim a customer.
  const bytes = new Uint32Array(6)
  crypto.getRandomValues(bytes)
  let code = ""
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]
  }
  return code
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = React.useState<FirebaseUser | null>(
    null
  )
  const [user, setUser] = React.useState<AppUser | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [emailVerified, setEmailVerified] = React.useState<boolean | undefined>(
    undefined
  )
  // True for the whole duration of signUp() below. The profile listener a
  // few effects down treats "signed in, but no users/{uid} doc yet" as a
  // sign that a PAST sign-up attempt died partway through - which is right
  // for someone signing back in later, but was also firing on every brand
  // new sign-up, because onAuthStateChanged fires the instant the Auth
  // account is created, before signUp() has had a chance to write the
  // business/profile docs a few lines later. That race was kicking every
  // new sign-up out with "we couldn't find an account profile" while it
  // was still legitimately in progress. This flag tells that listener to
  // hold off (rather than error out and sign the person out) while a
  // sign-up is actively running.
  const signingUpRef = React.useRef(false)
  const [needsSetup, setNeedsSetup] = React.useState(false)

  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser)
      setEmailVerified(fbUser?.emailVerified)
      if (!fbUser) {
        setUser(null)
        setNeedsSetup(false)
        setLoading(false)
      }
    })
    return unsub
  }, [])

  // Clicking the verification link opens in a separate tab, so this
  // session's own `firebaseUser.emailVerified` goes stale the moment
  // someone verifies - Firebase Auth doesn't push that change here on its
  // own. Re-checking whenever the tab regains focus (a reasonable proxy
  // for "they might have just come back from their inbox") keeps the
  // verify-email banner from lingering after it's no longer true.
  React.useEffect(() => {
    if (!firebaseUser) return
    const recheck = () => {
      firebaseUser
        .reload()
        .then(() => setEmailVerified(firebaseUser.emailVerified))
        .catch(() => {
          // Best-effort - a failed reload just means the banner might
          // stay up one extra focus cycle, not worth surfacing as an error.
        })
    }
    window.addEventListener("focus", recheck)
    return () => window.removeEventListener("focus", recheck)
  }, [firebaseUser])

  React.useEffect(() => {
    if (!firebaseUser) return
    setLoading(true)
    const ref = doc(db, "users", firebaseUser.uid)
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setNeedsSetup(false)
          const data = snap.data()
          setUser({
            id: firebaseUser.uid,
            businessId: data.businessId,
            role: data.role,
            businessRole: data.businessRole ?? undefined,
            name: data.name,
            email: data.email,
            phone: data.phone,
            propertyId: data.propertyId ?? undefined,
            lastReadAt: data.lastReadAt ?? undefined,
            appInstalled: data.appInstalled === true ? true : undefined,
          })
          setLoading(false)
          return
        }

        // A sign-up currently in flight (see signingUpRef above) legitimately
        // has no profile doc yet for the brief moment between the Auth
        // account being created and signUp() finishing its Firestore
        // writes - that's not an error, just wait for the next snapshot.
        if (signingUpRef.current) return

        // Signed in with Google or Apple for the first time: that's not a
        // broken sign-up, they just haven't told us about their business yet.
        if (
          firebaseUser.providerData.some(
            (p) => p.providerId === "google.com" || p.providerId === "apple.com"
          )
        ) {
          setUser(null)
          setNeedsSetup(true)
          setLoading(false)
          return
        }

        // Signed in with valid Firebase Auth credentials, but there's no
        // matching users/{uid} profile doc - most often a sign-up that
        // partially failed (e.g. an invalid invite code threw AFTER the
        // Auth account was already created, and the best-effort rollback
        // in signUp() below couldn't delete it either). Left unhandled,
        // RequireAuth just sees `user: null` once loading finishes and
        // silently bounces back to /login with no explanation - which
        // looks exactly like the login itself failed. Signing out and
        // surfacing a clear message here is what actually explains it.
        setUser(null)
        setLoading(false)
        setError(
          tr("We couldn't find an account profile for this login. This can happen if a sign-up didn't finish completely - try signing up again, or double-check you're using the right email if you have more than one account.")
        )
        signOut(auth).catch(() => {})
      },
      () => {
        setUser(null)
        setLoading(false)
        setError(tr("We couldn't load your account. Please try signing in again."))
        signOut(auth).catch(() => {})
      }
    )
    return unsub
  }, [firebaseUser])

  const signIn = React.useCallback(async (email: string, password: string) => {
    setError(null)
    // A real, normal sign-in - never how admin impersonation happens (that
    // goes through ImpersonatePage's own signInWithCustomToken instead).
    // Clearing this here is what stops the "Viewing as ... (admin
    // preview)" banner from getting stuck showing forever in a browser
    // tab that was used to impersonate a provider once, then later signed
    // into normally - sessionStorage isn't cleared by a page refresh, only
    // by closing the tab or explicitly clearing it like this.
    clearImpersonatingSession()
    try {
      await signInWithEmailAndPassword(auth, email, password)
    } catch (err) {
      setError(mapAuthError(err))
      throw err
    }
  }, [])

  const signInWithIdentifier = React.useCallback(
    async (identifier: string, password: string) => {
      setError(null)
      clearImpersonatingSession()
      try {
        const trimmed = identifier.trim()
        let email = trimmed
        if (!trimmed.includes("@")) {
          // Doesn't look like an email - treat it as a phone number and
          // resolve it to the matching account's email server-side.
          // Firebase Auth's email/password provider still needs an email
          // under the hood; this just lets the person type either.
          const resolve = httpsCallable(functions, "resolveLoginEmail")
          const res = await resolve({ phone: trimmed })
          email = (res.data as { email: string }).email
        }
        await signInWithEmailAndPassword(auth, email, password)
      } catch (err) {
        setError(mapAuthError(err))
        throw err
      }
    },
    []
  )

  const phoneConfirmRef = React.useRef<ConfirmationResult | null>(null)
  const recaptchaRef = React.useRef<RecaptchaVerifier | null>(null)

  const sendPhoneCode = React.useCallback(async (phone: string) => {
    setError(null)
    clearImpersonatingSession()
    const digits = phone.replace(/\D/g, "")
    const e164 =
      phone.trim().startsWith("+") ? `+${digits}`
      : digits.length === 10 ? `+1${digits}`
      : digits.length === 11 && digits.startsWith("1") ? `+${digits}`
      : null
    if (!e164) {
      const msg = tr("That doesn't look like a valid phone number.")
      setError(msg)
      throw new Error(msg)
    }
    try {
      // Fresh invisible reCAPTCHA each time (Firebase requires it for texts).
      recaptchaRef.current?.clear()
      recaptchaRef.current = new RecaptchaVerifier(auth, "recaptcha-holder", { size: "invisible" })
      await recaptchaRef.current.render()
      phoneConfirmRef.current = await signInWithPhoneNumber(auth, e164, recaptchaRef.current)
    } catch (err) {
      recaptchaRef.current?.clear()
      recaptchaRef.current = null
      const code = (err as { code?: string })?.code ?? ""
      const msg =
        code === "auth/too-many-requests"
          ? tr("Too many attempts. Please wait a few minutes and try again.")
          : code === "auth/invalid-phone-number"
            ? tr("That doesn't look like a valid phone number.")
            : tr("We couldn't send the code. Check the number and try again.") + (code ? ` (${code})` : "")
      console.error("sendPhoneCode failed", err)
      setError(msg)
      throw err
    }
  }, [])

  const confirmPhoneCode = React.useCallback(async (code: string) => {
    setError(null)
    const confirmation = phoneConfirmRef.current
    if (!confirmation) {
      const msg = tr("Request a new code first.")
      setError(msg)
      throw new Error(msg)
    }
    // Hold the "no profile yet" check off while the invite is turned into a profile.
    signingUpRef.current = true
    try {
      await confirmation.confirm(code.trim())
      await httpsCallable(functions, "claimTechnicianInvite")({})
      phoneConfirmRef.current = null
    } catch (err) {
      const fn = (err as { code?: string })?.code ?? ""
      const msg =
        fn === "functions/not-found"
          ? tr("This number hasn't been added to a team. Ask your garden service to add you.")
          : fn === "auth/invalid-verification-code" || fn === "auth/code-expired"
            ? tr("That code isn't right. Check it and try again.")
            : tr("We couldn't sign you in. Please try again.")
      setError(msg)
      if (fn.startsWith("functions/")) signOut(auth).catch(() => {})
      throw err
    } finally {
      signingUpRef.current = false
    }
  }, [])

  const signUp = React.useCallback(async (input: SignUpInput) => {
    setError(null)
    clearImpersonatingSession()
    signingUpRef.current = true
    try {
      if (input.role === "provider") {
        const businessId = randomBusinessId()
        const cred = await createUserWithEmailAndPassword(
          auth,
          input.email,
          input.password
        )

        // Everything after this point writes the Firestore profile that
        // makes this Auth account actually usable. If any of it fails
        // partway through (a dropped connection, a transient rules
        // hiccup right after sign-up, etc.) the account must not be left
        // behind with no matching users/{uid} doc - that's exactly the
        // "We couldn't find an account profile for this login" dead end.
        // Mirrors the owner sign-up path's rollback below.
        try {
          await updateProfile(cred.user, { displayName: input.name })
          // Sent via the sendVerificationEmail Cloud Function (Resend, the
          // same sender Olivio's invoices/reports/invites already use) -
          // NOT Firebase Auth's own built-in verification email, which
          // comes from a shared @<project>.firebaseapp.com address with no
          // sender reputation of its own and lands straight in spam/junk
          // for most people. Best-effort - a business owner should never
          // be blocked from finishing sign-up just because this happened
          // to fail (rate limits, a transient hiccup). The verify-email
          // banner's "Resend" button covers this either way.
          httpsCallable(functions, "sendEmailCode")({ language: getLang() }).catch(() => {})

          await setDoc(doc(db, "businesses", businessId), {
            name: input.businessName,
            address: input.businessAddress,
            customerCountRange: input.customerCountRange ?? null,
            teamSizeRange: input.teamSizeRange ?? null,
            phone: input.businessPhone ?? null,
            website: input.website ?? null,
            hours: input.hours ?? null,
            ownerUid: cred.user.uid,
            // Which ad/link they came from (utm_* tags, fbclid) and which
            // app they signed up in. See src/lib/attribution.ts.
            signupSource: getSignupSource(),
            createdAt: serverTimestamp(),
          })

          await setDoc(doc(db, "users", cred.user.uid), {
            businessId,
            role: "provider",
            // The account that signs a business up is always its first
            // admin - adding technicians (or additional admins) afterward
            // happens from Profile > Team, via the createTechnician Cloud
            // Function (see functions/team.js).
            businessRole: "admin",
            name: input.name,
            email: input.email,
            phone: input.phone ?? null,
            createdAt: serverTimestamp(),
          })

          // Signed up from a referral link? Tell the server so BOTH
          // businesses get their free months (functions/referrals.js).
          // Best-effort like the verification email above: a bad or reused
          // code must never get in the way of finishing sign-up.
          const referralCode = getStoredReferral()
          if (referralCode) {
            httpsCallable(functions, "recordReferral")({ code: referralCode })
              .then(() => clearStoredReferral())
              .catch(() => {})
          }
        } catch (innerErr) {
          await cred.user.delete().catch(() => {
            // Best-effort cleanup; if this fails the account is still
            // usable for a retry via sign-in once support fixes the
            // linkage.
          })
          throw innerErr
        }
        return
      }

      // Owner (customer) sign-up: create the auth account, then hand the
      // invite code off to the claimInvite Cloud Function, which validates
      // it and creates the users/{uid} profile + claims the property in one
      // server-side transaction (see functions/claim-invite.js for why this
      // is a Cloud Function rather than sequential client-side writes - the
      // short version is that the old approach could intermittently fail
      // with "Missing or insufficient permissions" right after a valid
      // sign-up, which is not something a client-side retry can fix).
      const code = input.inviteCode.trim().toUpperCase()
      const cred = await createUserWithEmailAndPassword(
        auth,
        input.email,
        input.password
      )

      try {
        await updateProfile(cred.user, { displayName: input.name })

        const claim = httpsCallable(functions, "claimInvite")
        await claim({
          code,
          name: input.name,
          email: input.email,
          phone: input.phone ?? null,
        })
      } catch (innerErr) {
        await cred.user.delete().catch(() => {
          // Best-effort cleanup; if this fails the account is still usable
          // for a retry via sign-in once support fixes the linkage.
        })
        throw innerErr
      }
    } catch (err) {
      setError(mapAuthError(err))
      throw err
    } finally {
      signingUpRef.current = false
    }
  }, [])

  const signInWithSocial = React.useCallback(async (provider: SocialProvider) => {
    setError(null)
    clearImpersonatingSession()
    try {
      const native = nativeAuthPlugin()
      if (native) {
        const res =
          provider === "google" ? await native.signInWithGoogle() : await native.signInWithApple()
        const idToken = res.credential?.idToken
        if (!idToken) throw new Error(tr("Sign-in didn't finish. Please try again."))
        const cred =
          provider === "google"
            ? GoogleAuthProvider.credential(idToken, res.credential?.accessToken)
            : new OAuthProvider("apple.com").credential({
                idToken,
                rawNonce: res.credential?.nonce,
              })
        await signInWithCredential(auth, cred)
        return
      }
      if (provider === "google") {
        const g = new GoogleAuthProvider()
        g.setCustomParameters({ prompt: "select_account" })
        await signInWithPopup(auth, g)
      } else {
        const a = new OAuthProvider("apple.com")
        a.addScope("email")
        a.addScope("name")
        await signInWithPopup(auth, a)
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? ""
      const msg = String((err as { message?: string })?.message ?? "")
      // Closing the sign-in sheet is not an error worth showing.
      if (
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        /cancel/i.test(msg)
      ) {
        return
      }
      setError(mapAuthError(err))
      throw err
    }
  }, [])

  const completeSetup = React.useCallback(
    async (input: FinishSetupInput) => {
      const fb = auth.currentUser
      if (!fb) throw new Error(tr("Not signed in."))
      setError(null)
      signingUpRef.current = true
      try {
        const email = fb.email ?? ""
        await updateProfile(fb, { displayName: input.name }).catch(() => {})
        if (input.role === "provider") {
          const businessId = randomBusinessId()
          await setDoc(doc(db, "businesses", businessId), {
            name: input.businessName,
            address: input.businessAddress,
            customerCountRange: null,
            teamSizeRange: null,
            phone: null,
            website: null,
            hours: null,
            ownerUid: fb.uid,
            signupSource: getSignupSource(),
            createdAt: serverTimestamp(),
          })
          await setDoc(doc(db, "users", fb.uid), {
            businessId,
            role: "provider",
            businessRole: "admin",
            name: input.name,
            email,
            phone: input.phone ?? null,
            createdAt: serverTimestamp(),
          })
          const referralCode = getStoredReferral()
          if (referralCode) {
            httpsCallable(functions, "recordReferral")({ code: referralCode })
              .then(() => clearStoredReferral())
              .catch(() => {})
          }
        } else {
          await httpsCallable(functions, "claimInvite")({
            code: input.inviteCode.trim().toUpperCase(),
            name: input.name,
            email,
            phone: input.phone ?? null,
          })
        }
        setNeedsSetup(false)
      } catch (err) {
        setError(mapAuthError(err))
        throw err
      } finally {
        signingUpRef.current = false
      }
    },
    []
  )

  const socialProfile = React.useMemo(
    () =>
      needsSetup && firebaseUser
        ? { name: firebaseUser.displayName ?? "", email: firebaseUser.email ?? "" }
        : null,
    [needsSetup, firebaseUser]
  )

  const logout = React.useCallback(async () => {
    clearImpersonatingSession()
    await signOut(auth)
  }, [])

  const updateUserProfile = React.useCallback(
    async (patch: { name?: string; phone?: string; language?: "en" | "es" }) => {
      if (!firebaseUser) throw new Error(tr("Not signed in."))
      const updates: Record<string, string | null> = {}
      if (patch.name !== undefined) updates.name = patch.name
      if (patch.phone !== undefined) updates.phone = patch.phone || null
      if (patch.language !== undefined) updates.language = patch.language
      if (Object.keys(updates).length === 0) return
      await updateDoc(doc(db, "users", firebaseUser.uid), updates)
      if (patch.name !== undefined) {
        await updateProfile(firebaseUser, { displayName: patch.name }).catch(() => {
          // Best-effort - the Firestore doc above is the source of truth
          // the app actually reads, so a failure here is not worth
          // surfacing as an error to the user.
        })
      }
    },
    [firebaseUser]
  )

  const deleteMyAccount = React.useCallback(async () => {
    setError(null)
    // Apple requires that deleting an account also revokes the Sign in with
    // Apple token. That needs a fresh Apple authorization code, so ask Apple
    // again (the person sees the normal Apple sheet) and revoke before the
    // login is deleted. Best-effort: if they cancel or it isn't set up, the
    // deletion still goes ahead.
    const isApple = auth.currentUser?.providerData.some((p) => p.providerId === "apple.com")
    const native = nativeAuthPlugin()
    if (isApple && native) {
      try {
        const res = await native.signInWithApple()
        const code = res.credential?.authorizationCode
        if (code) await revokeAccessToken(auth, code)
      } catch {
        // Carry on with the deletion.
      }
    }
    const del = httpsCallable(functions, "selfDeleteAccount")
    await del({})
    await signOut(auth).catch(() => {
      // Best-effort - the Cloud Function above already deleted the Auth
      // account server-side, so a local sign-out failure here is harmless.
    })
  }, [])

  const resendVerificationEmail = React.useCallback(async () => {
    if (!firebaseUser) throw new Error(tr("Not signed in."))
    const send = httpsCallable(functions, "sendVerificationEmail")
    await send({})
  }, [firebaseUser])

  const refreshEmailVerified = React.useCallback(async () => {
    const current = auth.currentUser
    if (!current) return
    await current.reload()
    await current.getIdToken(true)
    setEmailVerified(current.emailVerified)
  }, [])

  const resetPassword = React.useCallback(async (email: string) => {
    setError(null)
    try {
      await sendPasswordResetEmail(auth, email)
    } catch (err) {
      setError(mapAuthError(err))
      throw err
    }
  }, [])

  const clearError = React.useCallback(() => setError(null), [])

  const value = React.useMemo(
    () => ({
      user,
      loading,
      error,
      emailVerified,
      resendVerificationEmail,
      refreshEmailVerified,
      signIn,
      signInWithIdentifier,
      sendPhoneCode,
      confirmPhoneCode,
      signUp,
      signInWithSocial,
      needsSetup,
      socialProfile,
      completeSetup,
      logout,
      resetPassword,
      updateUserProfile,
      deleteMyAccount,
      clearError,
    }),
    [
      user,
      loading,
      error,
      emailVerified,
      resendVerificationEmail,
      refreshEmailVerified,
      signIn,
      signInWithIdentifier,
      sendPhoneCode,
      confirmPhoneCode,
      signUp,
      signInWithSocial,
      needsSetup,
      socialProfile,
      completeSetup,
      logout,
      resetPassword,
      updateUserProfile,
      deleteMyAccount,
      clearError,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? ""
  // Check this specific, unambiguous code before the "user-not-found"
  // check below - "auth/user-not-found" contains the substring
  // "not-found" too, so a generic check would misfire on it.
  if (code.includes("functions/not-found"))
    return tr("No account found with that phone number.")
  if (code.includes("email-already-in-use"))
    return tr("An account with that email already exists.")
  if (code.includes("invalid-credential") || code.includes("wrong-password"))
    return tr("Incorrect email or password.")
  if (code.includes("user-not-found")) return tr("No account found with that email.")
  if (code.includes("weak-password"))
    return tr("Password should be at least 6 characters.")
  if (code.includes("account-exists-with-different-credential"))
    return tr("An account with this email already exists. Sign in with your email first, then use Google or Apple again.")
  if (code.includes("operation-not-allowed"))
    return tr("This sign-in option isn't turned on yet.")
  if (code.includes("popup-blocked"))
    return tr("Your browser blocked the sign-in window. Allow pop-ups and try again.")
  if (code.includes("invalid-email")) return tr("That email address looks invalid.")
  return err instanceof Error ? err.message : tr("Something went wrong.")
}

export function useAuth() {
  const ctx = React.useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within AuthProvider")
  return ctx
}

/** True for a "provider" role account that can manage customers, billing,
 * team, and the business profile - false for a technician. A missing
 * businessRole (every account created before this feature shipped)
 * defaults to admin, matching the server-side default in
 * firestore.rules' myBusinessRole(). Owner and platform-admin accounts
 * are never business admins by this definition. */
export function isBizAdmin(user: Pick<AppUser, "role" | "businessRole"> | null | undefined) {
  return !!user && user.role === "provider" && (user.businessRole ?? "admin") === "admin"
}

export { randomInviteCode }
export type { UserRole }
