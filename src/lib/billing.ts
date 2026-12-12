import * as React from "react"
import { httpsCallable } from "firebase/functions"
import { functions } from "@/lib/firebase"
import { locale } from "@/lib/i18n"

/** What getTeamPlan returns (see functions/plans.js). */
export interface TeamPlan {
  plan: "pro" | "premium"
  planName: string
  maxTechnicians: number
  used: number
  trialEndsAt: string | null
  subscriptionStatus: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  interval: "month" | "year" | null
  hasBillingAccount: boolean
  /** active | grace | trial | expired (see accessFrom in functions/plans.js) */
  access: "active" | "grace" | "trial" | "expired"
  /** New business still in its free trial that hasn't picked a plan and saved a card yet. */
  needsPlanSetup: boolean
  /** End of the grace days after the free period (null once a plan exists). */
  graceEndsAt: string | null
  /** When false, an ended trial never makes the app view-only. */
  enforce: boolean
  /** When false, the iPhone/Android app shows no purchase buttons. */
  showInNativeApp: boolean
}

export interface BillingOption {
  plan: "pro" | "premium"
  planName: string
  maxTechnicians: number
  interval: "month" | "year"
  amount: number
  currency: string
}

/** True inside the Verde iPhone/Android app shell (a WebView around this
 * site) rather than a browser. Same signals as AddToHomeScreenBanner. */
export const IS_NATIVE_APP =
  (typeof window !== "undefined" &&
    (window as unknown as { VERDE_NATIVE_APP?: boolean }).VERDE_NATIVE_APP === true) ||
  (typeof navigator !== "undefined" && /VerdeNativeApp/.test(navigator.userAgent)) ||
  (typeof window !== "undefined" &&
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true)

/** Loads the caller's business plan (business accounts only). */
export function useTeamPlan(enabled: boolean, refreshKey: unknown = 0) {
  const [plan, setPlan] = React.useState<TeamPlan | null>(null)
  const [loaded, setLoaded] = React.useState(false)
  const reload = React.useCallback(() => {
    if (!enabled) return
    httpsCallable<unknown, TeamPlan>(functions, "getTeamPlan")({})
      .then((res) => setPlan(res.data))
      .catch(() => setPlan(null))
      .finally(() => setLoaded(true))
  }, [enabled])
  React.useEffect(() => {
    reload()
  }, [reload, refreshKey])
  return { plan, loaded, reload }
}

export function formatPrice(amount: number, currency: string) {
  return new Intl.NumberFormat(locale(), { style: "currency", currency: currency.toUpperCase() }).format(amount / 100)
}

/** Sends the browser to a Stripe-hosted page. In the app shell, a page that
 * isn't a Verde page opens in the phone's own browser, which is what Apple
 * and Google expect for a payment made outside their stores. */
function go(url: string) {
  window.location.assign(url)
}

export async function startCheckout(plan: "pro" | "premium", interval: "month" | "year") {
  const res = await httpsCallable<{ plan: string; interval: string }, { url: string }>(
    functions,
    "createSubscriptionCheckout"
  )({ plan, interval })
  go(res.data.url)
}

/** Switch the existing subscription to another plan and/or billing interval
 * (no interval = keep the current one). */
export async function changePlan(plan: "pro" | "premium", interval?: "month" | "year") {
  await httpsCallable<{ plan: string; interval?: string }, { plan: string }>(
    functions,
    "changeSubscriptionPlan"
  )({ plan, interval })
}

export async function openBillingPortal() {
  const res = await httpsCallable<unknown, { url: string }>(functions, "createBillingPortalLink")({})
  go(res.data.url)
}

export async function loadBillingOptions() {
  const res = await httpsCallable<unknown, { options: BillingOption[] }>(functions, "getBillingOptions")({})
  return res.data.options
}

export function formatDate(iso: string | null) {
  if (!iso) return ""
  return new Date(iso).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" })
}
