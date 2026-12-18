// Subscriptions bought through Apple's App Store or Google Play.
//
// The Olivio iPhone/Android app is a native shell around this web app. When
// the shell is present it exposes a purchases bridge (RevenueCat); in a
// plain browser there is no store, so people can see their plan but not buy.
// Buying goes through RevenueCat; our server (functions/revenuecat.js) hears
// about the purchase from RevenueCat and updates the business's plan. The
// business id is the RevenueCat user id, so a purchase always lands on the
// right business.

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

// RevenueCat public SDK keys. These are meant to ship inside the app (they
// can only start purchases, not read or change anything).
const REVENUECAT_KEYS = {
  apple: "appl_wmGzdABHtZYjBgQoducXyHpfbeg",
  google: "goog_CJblhzUrVBxpVnffDJSRIfeFDTm",
}

// Store product ids, created in App Store Connect / Google Play.
function productId(plan: PlanKey, interval: BillingInterval): string {
  return `olivio_${plan}_${interval === "yearly" ? "yearly" : "monthly"}`
}

interface StoreProduct {
  identifier: string
}

interface PurchasesPlugin {
  configure?: (opts: { apiKey: string; appUserID?: string | null }) => Promise<unknown>
  logIn?: (opts: { appUserID: string }) => Promise<unknown>
  getProducts?: (opts: { productIdentifiers: string[]; type?: string }) => Promise<{ products: StoreProduct[] }>
  purchaseStoreProduct?: (opts: { product: StoreProduct }) => Promise<unknown>
  restorePurchases?: () => Promise<unknown>
}

function plugin(): PurchasesPlugin | undefined {
  return (window as unknown as { Capacitor?: { Plugins?: { Purchases?: PurchasesPlugin } } }).Capacitor?.Plugins?.Purchases
}

let configuredFor: string | null = null

/** Starts RevenueCat for this business (once). Returns false outside the store apps. */
async function ready(businessId: string): Promise<PurchasesPlugin | null> {
  const p = plugin()
  const store = storeName()
  if (!p?.configure || !store) return null
  if (configuredFor !== businessId) {
    if (configuredFor === null) await p.configure({ apiKey: REVENUECAT_KEYS[store], appUserID: businessId })
    else await p.logIn?.({ appUserID: businessId })
    configuredFor = businessId
  }
  return p
}

function failure(err: unknown): PurchaseResult {
  const e = err as { message?: string; userCancelled?: boolean } | undefined
  const message = e?.message
  if (e?.userCancelled || /cancel/i.test(message ?? "")) return { ok: false, reason: "cancelled", message }
  return { ok: false, reason: "error", message }
}

export async function buyPlan(
  plan: PlanKey,
  interval: BillingInterval = "monthly",
  businessId?: string
): Promise<PurchaseResult> {
  if (!businessId) return { ok: false, reason: "unavailable" }
  try {
    const p = await ready(businessId)
    if (!p?.getProducts || !p.purchaseStoreProduct) return { ok: false, reason: "unavailable" }
    const id = productId(plan, interval)
    const { products } = await p.getProducts({ productIdentifiers: [id], type: "SUBSCRIPTION" })
    const product = products.find((x) => x.identifier.split(":")[0] === id) ?? products[0]
    if (!product) return { ok: false, reason: "unavailable" }
    await p.purchaseStoreProduct({ product })
    return { ok: true }
  } catch (err) {
    return failure(err)
  }
}

export async function restorePurchases(businessId?: string): Promise<PurchaseResult> {
  if (!businessId) return { ok: false, reason: "unavailable" }
  try {
    const p = await ready(businessId)
    if (!p?.restorePurchases) return { ok: false, reason: "unavailable" }
    await p.restorePurchases()
    return { ok: true }
  } catch (err) {
    return failure(err)
  }
}
