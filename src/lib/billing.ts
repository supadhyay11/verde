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
  /** Which store the subscription was bought through, if any. */
  billingProvider: "apple" | "google" | null
  /** active | grace | trial | expired (see accessFrom in functions/plans.js) */
  access: "active" | "grace" | "trial" | "expired"
  /** New business in its free trial that hasn't subscribed yet, when Verde asks for a plan at signup. */
  needsPlanSetup: boolean
  /** End of the grace days after the free period (null once a plan exists). */
  graceEndsAt: string | null
  /** When false, an ended trial never makes the app view-only. */
  enforce: boolean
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

export function formatDate(iso: string | null) {
  if (!iso) return ""
  return new Date(iso).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" })
}
