import { httpsCallable } from "firebase/functions"
import { functions } from "@/lib/firebase"
import type { TeamPlan } from "@/lib/billing"

// Verde subscriptions are bought through the phone's own store: Apple in-app
// purchase on iPhone, Google Play Billing on Android (Shail, Dec 12-15, 2026).
// The phone app is a shell around this site; its store plugin
// (@capgo/native-purchases, see native-shell/) is reached through
// window.Capacitor. In a normal browser there is no store, so the plan page
// explains where to subscribe instead. The server checks every purchase with
// Apple or Google before the plan changes (functions/store-billing.js).

export type PlanKey = "pro" | "premium"
export type StorePlatform = "ios" | "android"

export interface StoreProductInfo {
  plan: PlanKey
  planName: string
  maxTechnicians: number
  productId: string
  basePlanId: string
}

export interface StoreBilling {
  accountToken: string
  billingProvider: "apple" | "google" | null
  products: StoreProductInfo[]
  planInfo: TeamPlan
}

/** A plan as the store sells it, with the store's own localized price. */
export interface StoreOffer extends StoreProductInfo {
  priceString: string
  title: string
  offerToken?: string
}

interface NativeTransaction {
  transactionId?: string
  productIdentifier?: string
  jwsRepresentation?: string
  purchaseToken?: string
}

interface NativeProduct {
  /** iPhone: the product id. Android subscriptions: the base plan id. */
  identifier: string
  /** Android subscriptions: the product id. */
  planIdentifier?: string
  title: string
  priceString: string
  offerToken?: string
  offerId?: string | null
}

type NativePurchasesPlugin = {
  getProducts: (o: { productIdentifiers: string[]; productType?: string }) => Promise<{ products: NativeProduct[] }>
  purchaseProduct: (o: {
    productIdentifier: string
    planIdentifier?: string
    offerToken?: string
    productType?: string
    appAccountToken?: string
    oldPurchaseToken?: string
    oldProductIdentifier?: string
    replacementMode?: "CHARGE_PRORATED_PRICE" | "WITH_TIME_PRORATION" | "DEFERRED" | "CHARGE_FULL_PRICE" | "WITHOUT_PRORATION"
  }) => Promise<NativeTransaction>
  getPurchases: (o?: { productType?: string; appAccountToken?: string }) => Promise<{ purchases: NativeTransaction[] }>
  restorePurchases: () => Promise<void>
  manageSubscriptions: () => Promise<void>
  isSubscriptionReplacementSupported?: () => Promise<{ supported: boolean }>
}

function nativeStore(): { plugin: NativePurchasesPlugin; platform: StorePlatform } | null {
  if (typeof window === "undefined") return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cap = (window as any).Capacitor
  if (!cap?.isNativePlatform?.()) return null
  const plugin = cap.Plugins?.NativePurchases as NativePurchasesPlugin | undefined
  const platform = cap.getPlatform?.()
  if (!plugin || (platform !== "ios" && platform !== "android")) return null
  return { plugin, platform }
}

/** "ios" or "android" inside a phone app that can buy; null in a browser. */
export function storePlatform(): StorePlatform | null {
  return nativeStore()?.platform ?? null
}

export async function loadStoreBilling(): Promise<StoreBilling> {
  const res = await httpsCallable<unknown, StoreBilling>(functions, "getStoreBilling")({})
  return res.data
}

/** The plans with the prices the store shows (in the person's currency). */
export async function loadStoreOffers(billing: StoreBilling): Promise<StoreOffer[]> {
  const store = nativeStore()
  if (!store) return []
  const ids = billing.products.map((p) => p.productId)
  const { products } = await store.plugin.getProducts({ productIdentifiers: ids, productType: "subs" })
  return billing.products.flatMap((p) => {
    // Google Play lists one entry per base plan and offer, named by the base
    // plan, with the product in planIdentifier; take the plain monthly base
    // plan (no special offer). Apple lists each product by its own id.
    const match =
      store.platform === "android"
        ? products.find((n) => n.planIdentifier === p.productId && n.identifier === p.basePlanId && !n.offerId) ??
          products.find((n) => n.planIdentifier === p.productId && n.identifier === p.basePlanId)
        : products.find((n) => n.identifier === p.productId)
    return match ? [{ ...p, priceString: match.priceString, title: match.title, offerToken: match.offerToken }] : []
  })
}

async function verify(platform: StorePlatform, tx: NativeTransaction) {
  const res = await httpsCallable<
    { platform: StorePlatform; jws?: string; purchaseToken?: string },
    TeamPlan
  >(functions, "verifyStorePurchase")({
    platform,
    jws: platform === "ios" ? tx.jwsRepresentation : undefined,
    purchaseToken: platform === "android" ? tx.purchaseToken : undefined,
  })
  return res.data
}

function isCancel(err: unknown) {
  const msg = String((err as { message?: string })?.message ?? err ?? "").toLowerCase()
  return msg.includes("cancel")
}

/**
 * Buys (or switches to) a plan through the phone's store and records it.
 * Returns null when the person backs out of the store's sheet.
 */
export async function buyPlan(billing: StoreBilling, offer: StoreOffer): Promise<TeamPlan | null> {
  const store = nativeStore()
  if (!store) throw new Error("Plans can be bought in the Verde app on iPhone or Android.")
  const base = {
    productIdentifier: offer.productId,
    productType: "subs",
    appAccountToken: billing.accountToken,
  }
  let tx: NativeTransaction
  try {
    if (store.platform === "android") {
      // Switching plans on Google Play replaces the current subscription
      // instead of adding a second one. On iPhone both plans are in one
      // subscription group, so Apple does the switch itself.
      const { purchases } = await store.plugin
        .getPurchases({ productType: "subs", appAccountToken: billing.accountToken })
        .catch(() => ({ purchases: [] as NativeTransaction[] }))
      const current = purchases.find((p) => p.productIdentifier && p.productIdentifier !== offer.productId && p.purchaseToken)
      const canReplace = current
        ? await store.plugin.isSubscriptionReplacementSupported?.().then((r) => r.supported).catch(() => false)
        : false
      tx = await store.plugin.purchaseProduct({
        ...base,
        planIdentifier: offer.basePlanId,
        offerToken: offer.offerToken,
        ...(current && canReplace
          ? {
              oldPurchaseToken: current.purchaseToken,
              oldProductIdentifier: current.productIdentifier,
              // Google's advice: an upgrade charges the prorated difference
              // now; a downgrade switches now and credits the unused time.
              replacementMode: offer.plan === "premium" ? ("CHARGE_PRORATED_PRICE" as const) : ("WITH_TIME_PRORATION" as const),
            }
          : {}),
      })
    } else {
      tx = await store.plugin.purchaseProduct(base)
    }
  } catch (err) {
    if (isCancel(err)) return null
    throw err
  }
  return verify(store.platform, tx)
}

/** Finds this business's existing store subscription (e.g. on a new phone). */
export async function restorePlan(billing: StoreBilling): Promise<TeamPlan | null> {
  const store = nativeStore()
  if (!store) return null
  await store.plugin.restorePurchases().catch(() => {})
  const { purchases } = await store.plugin.getPurchases({ productType: "subs" })
  const mine = purchases.filter((p) => billing.products.some((x) => x.productId === p.productIdentifier))
  let result: TeamPlan | null = null
  for (const tx of mine) {
    try {
      result = await verify(store.platform, tx)
    } catch {
      // A purchase made for another Verde business stays with that business.
    }
  }
  return result
}

/** Opens the store's own page for managing or cancelling the subscription. */
export async function manageStoreSubscription() {
  const store = nativeStore()
  if (store) await store.plugin.manageSubscriptions()
}
