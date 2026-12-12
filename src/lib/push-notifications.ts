import { doc, serverTimestamp, setDoc, deleteDoc } from "firebase/firestore"
import { getMessaging, getToken, isSupported, onMessage } from "firebase/messaging"
import { db, firebaseApp } from "@/lib/firebase"

// Generated once in the Firebase Console (Project Settings > Cloud
// Messaging > Web configuration > Web Push certificates > Generate key
// pair) and pasted into .env as VITE_FIREBASE_VAPID_KEY - see DEPLOY.md.
// It's a public key (safe to ship in the client bundle), just not
// something to guess at, so it's not hardcoded here like the rest of the
// Firebase config.
const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined

export type PushPermissionState = "unsupported" | "default" | "granted" | "denied"

// --- Phone app (Capacitor shell in native-shell/) ---------------------------
// The iPhone and Android apps are shells that load this site. Inside them the
// browser's Notification API doesn't exist, so push goes through the shell's
// Firebase Messaging plugin instead, reached via window.Capacitor. It returns
// a real FCM token on both iPhone and Android, stored in the same pushTokens
// collection, so the Cloud Functions that already send web push reach the
// phone with no changes. Everything here quietly does nothing in a normal
// browser or in an older shell build without the plugin.
type NativePushPlugin = {
  checkPermissions: () => Promise<{ receive: string }>
  requestPermissions: () => Promise<{ receive: string }>
  getToken: () => Promise<{ token?: string }>
  deleteToken?: () => Promise<void>
  addListener: (
    event: string,
    cb: (data: any) => void, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) => Promise<{ remove: () => Promise<void> }>
}

const NATIVE_TOKEN_KEY = "verde_native_push_token"
const NATIVE_ASKED_KEY = "verde_native_push_asked"

function nativeInfo(): { plugin: NativePushPlugin; platform: string } | null {
  if (typeof window === "undefined") return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cap = (window as any).Capacitor
  if (!cap?.isNativePlatform?.()) return null
  const plugin = cap.Plugins?.FirebaseMessaging as NativePushPlugin | undefined
  if (!plugin) return null
  return { plugin, platform: String(cap.getPlatform?.() ?? "native") }
}

function mapNativePermission(receive: string): PushPermissionState {
  if (receive === "granted") return "granted"
  if (receive === "denied") return "denied"
  return "default"
}

async function saveNativeToken(uid: string, token: string, platform: string) {
  try {
    const previous = localStorage.getItem(NATIVE_TOKEN_KEY)
    if (previous && previous !== token) {
      await deleteDoc(doc(db, "users", uid, "pushTokens", tokenDocId(previous))).catch(() => {})
    }
    localStorage.setItem(NATIVE_TOKEN_KEY, token)
  } catch {
    // Storage can be unavailable - the token still gets saved below.
  }
  await setDoc(doc(db, "users", uid, "pushTokens", tokenDocId(token)), {
    token,
    platform,
    userAgent: navigator.userAgent,
    createdAt: serverTimestamp(),
  })
}

async function registerNativeToken(uid: string): Promise<boolean> {
  const native = nativeInfo()
  if (!native) return false
  const { token } = await native.plugin.getToken().catch(() => ({ token: undefined }))
  if (!token) return false
  await saveNativeToken(uid, token, native.platform)
  return true
}

/**
 * Call once the user is signed in. Inside the phone app it keeps this
 * device's token fresh when notifications are already allowed, and asks for
 * permission one time (the first time the app is used) if it was never
 * asked. A browser does nothing.
 */
export async function syncNativePush(uid: string): Promise<() => void> {
  const native = nativeInfo()
  if (!native) return () => {}
  // FCM can rotate a device's token; keep the stored one current.
  const handle = await native.plugin
    .addListener("tokenReceived", (e: { token?: string }) => {
      if (e?.token) void saveNativeToken(uid, e.token, native.platform)
    })
    .catch(() => null)
  try {
    const { receive } = await native.plugin.checkPermissions()
    if (receive === "granted") {
      await registerNativeToken(uid)
    } else if (receive !== "denied") {
      let asked = false
      try {
        asked = localStorage.getItem(NATIVE_ASKED_KEY) === "1"
        localStorage.setItem(NATIVE_ASKED_KEY, "1")
      } catch {
        // ignore
      }
      if (!asked) {
        const res = await native.plugin.requestPermissions()
        if (res.receive === "granted") await registerNativeToken(uid)
      }
    }
  } catch (err) {
    console.warn("Native push setup failed", err)
  }
  return () => {
    handle?.remove().catch(() => {})
  }
}

/** Turns a notification's url (a path, or a full link to this site) into an in-app path. */
function toAppPath(url: unknown): string | null {
  if (typeof url !== "string" || !url) return null
  if (url.startsWith("/") && !url.startsWith("//")) return url
  try {
    const u = new URL(url)
    if (u.origin === window.location.origin) return u.pathname + u.search + u.hash
  } catch {
    // not a URL
  }
  return null
}

/**
 * Phone app only: opens the screen a tapped notification points at, and
 * shows notifications that arrive while the app is open (Android doesn't
 * show those by itself).
 */
export async function listenForNativePush(
  open: (path: string) => void,
  onNotify?: (title: string, body: string) => void,
) {
  const native = nativeInfo()
  if (!native) return () => {}
  const handles = await Promise.all([
    native.plugin.addListener(
      "notificationActionPerformed",
      (action: { notification?: { data?: { url?: string } } }) => {
        const path = toAppPath(action?.notification?.data?.url)
        if (path) open(path)
      },
    ),
    native.plugin.addListener(
      "notificationReceived",
      (e: { notification?: { title?: string; body?: string } }) => {
        onNotify?.(e?.notification?.title || "Verde", e?.notification?.body || "")
      },
    ),
  ]).catch(() => [])
  return () => {
    handles.forEach((h) => h.remove().catch(() => {}))
  }
}

export async function getPushSupport(): Promise<PushPermissionState> {
  const native = nativeInfo()
  if (native) {
    return native.plugin
      .checkPermissions()
      .then((r) => mapNativePermission(r.receive))
      .catch(() => "unsupported" as PushPermissionState)
  }
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported"
  if (!(await isSupported().catch(() => false))) return "unsupported"
  return Notification.permission as PushPermissionState
}

function tokenDocId(token: string) {
  // FCM tokens can contain characters like ":" that are valid in a
  // Firestore document ID, but encoding keeps this safe even if that ever
  // changes, and doubles as free de-duplication per device.
  return encodeURIComponent(token)
}

/**
 * Asks the browser for notification permission (if not already
 * granted/denied) and, once granted, registers this device's FCM token
 * under the signed-in user so Cloud Functions can push to it later. Meant
 * to be called from an explicit user action (a button tap), never
 * automatically on page load - an unprompted permission dialog is one of
 * the fastest ways to get an app's notifications turned off for good.
 */
export async function enablePushNotifications(uid: string): Promise<PushPermissionState> {
  const native = nativeInfo()
  if (native) {
    const res = await native.plugin.requestPermissions().catch(() => ({ receive: "denied" }))
    const state = mapNativePermission(res.receive)
    if (state === "granted") await registerNativeToken(uid)
    return state
  }
  const support = await getPushSupport()
  if (support === "unsupported") return support

  const permission = await Notification.requestPermission()
  if (permission !== "granted") return permission as PushPermissionState

  if (!VAPID_KEY) {
    console.warn("VITE_FIREBASE_VAPID_KEY is not set - can't register for push yet.")
    return "default"
  }

  const registration = await navigator.serviceWorker.register("/firebase-messaging-sw.js")
  const messaging = getMessaging(firebaseApp)
  const token = await getToken(messaging, {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration: registration,
  })

  await setDoc(doc(db, "users", uid, "pushTokens", tokenDocId(token)), {
    token,
    platform: "web",
    userAgent: navigator.userAgent,
    createdAt: serverTimestamp(),
  })

  return "granted"
}

/** Removes this device's token, e.g. if someone turns notifications off. */
export async function disablePushNotifications(uid: string): Promise<void> {
  const native = nativeInfo()
  if (native) {
    try {
      const token = localStorage.getItem(NATIVE_TOKEN_KEY)
      if (token) await deleteDoc(doc(db, "users", uid, "pushTokens", tokenDocId(token)))
      localStorage.removeItem(NATIVE_TOKEN_KEY)
      await native.plugin.deleteToken?.()
    } catch {
      // Best-effort, as below.
    }
    return
  }
  if (!VAPID_KEY) return
  const support = await getPushSupport()
  if (support === "unsupported") return
  try {
    const messaging = getMessaging(firebaseApp)
    const registration = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js")
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration ?? undefined,
    }).catch(() => null)
    if (token) await deleteDoc(doc(db, "users", uid, "pushTokens", tokenDocId(token)))
  } catch {
    // Best-effort - if this fails the token just goes stale and the
    // Cloud Function will clean it up next time a send to it fails.
  }
}

/**
 * Shows a notification for messages that arrive while the app is already
 * open and focused - the service worker's onBackgroundMessage handler
 * only fires when the app is closed or backgrounded, so foreground
 * messages need to be surfaced manually. Call once, e.g. in AppShell.
 */
export async function listenForForegroundPush(onNotify?: (title: string, body: string) => void) {
  if (nativeInfo()) return () => {} // the phone app uses listenForNativePush
  const support = await getPushSupport()
  if (support !== "granted") return () => {}
  const messaging = getMessaging(firebaseApp)
  return onMessage(messaging, (payload) => {
    const title = payload.notification?.title || "Verde"
    const body = payload.notification?.body || ""
    onNotify?.(title, body)
    if (document.hidden) {
      new Notification(title, { body, icon: "/pwa-192x192.png" })
    }
  })
}
