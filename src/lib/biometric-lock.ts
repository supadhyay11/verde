// Face ID / fingerprint lock for the Olivio store apps.
//
// The iPhone/Android app is a native shell around this web app. When the
// shell includes the biometric plugin, we can ask the phone to confirm the
// person (Face ID, fingerprint or the phone passcode) each time the app is
// reopened after being in the background. In a plain browser, or in an older
// build of the shell without the plugin, nothing is locked.
//
// It is ON by default. The only thing stored is an explicit "off" if the
// person turns it off in Profile (per device, so it is not synced).

const PREF_KEY = "olivio.biometricLock"

/** How long the app may sit in the background before it asks again. */
export const LOCK_AFTER_MS = 60_000

interface BiometricPlugin {
  checkBiometry?: () => Promise<{ isAvailable: boolean; deviceIsSecure?: boolean }>
  authenticate?: (opts: {
    reason?: string
    cancelTitle?: string
    allowDeviceCredential?: boolean
    iosFallbackTitle?: string
    androidTitle?: string
  }) => Promise<void>
}

function plugin(): BiometricPlugin | undefined {
  const cap = (window as unknown as {
    Capacitor?: {
      Plugins?: { BiometricAuth?: BiometricPlugin }
      registerPlugin?: (name: string) => BiometricPlugin
      isPluginAvailable?: (name: string) => boolean
    }
  }).Capacitor
  // Preferred: ask Capacitor for the plugin by name. This also works when the
  // web app is loaded from the web (as in the store apps), where the plugin is
  // not pre-attached to Capacitor.Plugins.
  try {
    if (cap?.registerPlugin && cap.isPluginAvailable?.("BiometricAuth") !== false) {
      return cap.registerPlugin("BiometricAuth")
    }
  } catch {
    // fall through to the older lookup
  }
  return cap?.Plugins?.BiometricAuth
}

function isNative(): boolean {
  return Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.())
}

/** True when the app can lock itself: store app, new shell, phone has a screen lock. */
export async function biometricLockSupported(): Promise<boolean> {
  const p = plugin()
  if (!isNative() || !p?.checkBiometry) return false
  try {
    const info = await p.checkBiometry()
    // Face ID/fingerprint, or at least a phone passcode as the fallback.
    return Boolean(info.isAvailable || info.deviceIsSecure)
  } catch {
    return false
  }
}

export function biometricLockEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== "off"
  } catch {
    return true
  }
}

export function setBiometricLockEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(PREF_KEY)
    else localStorage.setItem(PREF_KEY, "off")
  } catch {
    // Storage can be unavailable; the default (on) then simply stays.
  }
}

/** Asks the phone to confirm the person. Resolves true when they pass. */
export async function unlockWithBiometrics(reason: string): Promise<boolean> {
  const p = plugin()
  if (!p?.authenticate) return true
  try {
    await p.authenticate({
      reason,
      cancelTitle: "Cancel",
      allowDeviceCredential: true,
      iosFallbackTitle: "Use passcode",
      androidTitle: "Olivio",
    })
    return true
  } catch {
    return false
  }
}
