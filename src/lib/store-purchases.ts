// Subscriptions bought through Apple's App Store or Google Play.
//
// The Olivio iPhone/Android app is a native shell around this web app. When
// the shell is present it exposes a purchases bridge (RevenueCat); in a
// plain browser there is no store, so people can see their plan but not buy.
// Until the store plans exist in App Store Connect / Play Console, the
// native calls below report "not connected" instead of charging anything.

export type PlanKey = "pro" | "premium"
export type BillingInterval = "monthly" | "yearly"

export type PurchaseResult = { ok: true } | { ok: false; reason: "cancelled" | "unavailable" | "error"; message?: string }

interface NativeBridge {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
}

function capacitor(): NativeBridge | undefined {
  return (window as unknown as { Capacitor?: NativeBridge }).Capacitor
}

export function isNativeStoreApp(): boolean {
  return Boolean(capacitor()?.isNativePlatform?.())
}

/** "apple" on iPhone/iPad, "google" on Android, null in a browser. */
export function storeName(): "apple" | "google" | null {
  if (!isNativeStoreApp()) return null
  const p = capacitor()?.getPlatform?.()
  return p === "ios" ? "apple" : p === "android" ? "google" : null
}

interface PurchasesPlugin {
  purchasePackage?: (opts: { plan: PlanKey; interval: BillingInterval }) => Promise<unknown>
  restorePurchases?: () => Promise<unknown>
}

function plugin(): PurchasesPlugin | undefined {
  return (window as unknown as { Capacitor?: { Plugins?: { Purchases?: PurchasesPlugin } } }).Capacitor?.Plugins?.Purchases
}

export async function buyPlan(plan: PlanKey, interval: BillingInterval = "monthly"): Promise<PurchaseResult> {
  const p = plugin()
  if (!p?.purchasePackage) return { ok: false, reason: "unavailable" }
  try {
    await p.purchasePackage({ plan, interval })
    return { ok: true }
  } catch (err) {
    const message = err instanceof Error ? err.message : undefined
    return { ok: false, reason: /cancel/i.test(message ?? "") ? "cancelled" : "error", message }
  }
}

export async function restorePurchases(): Promise<PurchaseResult> {
  const p = plugin()
  if (!p?.restorePurchases) return { ok: false, reason: "unavailable" }
  try {
    await p.restorePurchases()
    return { ok: true }
  } catch (err) {
    return { ok: false, reason: "error", message: err instanceof Error ? err.message : undefined }
  }
}
