import * as React from "react"
import { Link, Navigate, useLocation } from "react-router-dom"
import { AlertTriangle } from "lucide-react"
import { isBizAdmin, useAuth } from "@/lib/auth-context"
import { formatDate, IS_NATIVE_APP, useTeamPlan, type TeamPlan } from "@/lib/billing"
import { setWriteLocked } from "@/lib/billing-lock"
import { useT } from "@/lib/i18n"
import { isImpersonatingSession } from "@/pages/ImpersonatePage"

// How early the "free time is ending" reminder starts.
const REMINDER_DAYS = 7

type T = ReturnType<typeof useT>

function bannerFor(plan: TeamPlan, admin: boolean, t: T): { text: string; urgent: boolean } | null {
  // Only when Verde has switched enforcement on (config/billing.enforce);
  // before that nobody is ever asked to pay or put into view-only mode.
  if (!plan.enforce) return null
  const who = admin ? "" : " " + t("Ask your business admin to pick a plan.")
  if (plan.access === "trial" && plan.trialEndsAt) {
    const days = Math.ceil((new Date(plan.trialEndsAt).getTime() - Date.now()) / 86_400_000)
    if (days > REMINDER_DAYS) return null
    return {
      urgent: false,
      text:
        (days === 1
          ? t("Your free period ends in 1 day ({date}). Add a card to keep going.", { date: formatDate(plan.trialEndsAt) })
          : t("Your free period ends in {n} days ({date}). Add a card to keep going.", {
              n: String(days),
              date: formatDate(plan.trialEndsAt),
            })) + who,
    }
  }
  if (plan.access === "grace") {
    if (plan.subscriptionStatus === "past_due") {
      return { urgent: true, text: t("Your last payment didn't go through. Update your card to avoid interruption.") + who }
    }
    return {
      urgent: true,
      text: t("Your free period has ended. Pick a plan by {date} or Verde becomes view-only.", {
        date: formatDate(plan.graceEndsAt),
      }) + who,
    }
  }
  if (plan.access === "expired") {
    return { urgent: true, text: t("Verde is view-only until a plan is picked.") + who }
  }
  return null
}

/** Reminder banner for a business's plan, and "view-only" mode once the
 * grace days after the free period run out. All of it only happens when a
 * Verde admin has switched enforcement on (config/billing.enforce); until
 * then the app behaves exactly as before. View-only keeps every page
 * readable; writes are stopped in firebase-jobs-store via billing-lock.
 * Customers are never affected: they don't pay Verde. */
export function BillingGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const location = useLocation()
  const t = useT()
  const isProvider = user?.role === "provider"
  const { plan } = useTeamPlan(
    isProvider,
    location.pathname === "/profile" || location.pathname === "/team" || location.pathname === "/subscription"
      ? location.key
      : 0
  )

  const viewOnly = isProvider && !isImpersonatingSession() && plan?.enforce === true && plan.access === "expired"
  React.useEffect(() => {
    setWriteLocked(viewOnly)
    return () => setWriteLocked(false)
  }, [viewOnly])

  const admin = isBizAdmin(user)

  // Once billing is switched on, a new business starts its free trial on the
  // plan screen: pick a plan and save a card (charged only when the trial
  // ends). Not for crew members, older businesses, "View as", or inside the
  // phone app while purchases there are switched off.
  const needsSetup =
    isProvider &&
    admin &&
    !isImpersonatingSession() &&
    plan?.enforce === true &&
    plan.needsPlanSetup === true &&
    !(IS_NATIVE_APP && !plan.showInNativeApp)
  const setupAllowed = ["/subscription", "/profile", "/support", "/verify-email"].includes(location.pathname)
  if (needsSetup && !setupAllowed) return <Navigate to="/subscription" replace />

  const banner = isProvider && !isImpersonatingSession() && plan ? bannerFor(plan, admin, t) : null
  const showLink = admin && !(IS_NATIVE_APP && !plan?.showInNativeApp)

  return (
    <>
      {banner && (
        <div
          className={
            "flex items-start gap-2 px-4 py-2 text-sm " +
            (banner.urgent ? "bg-destructive/10 text-destructive" : "bg-amber-100 text-amber-900")
          }
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 flex-1">
            {banner.text}{" "}
            {showLink && (
              <Link to="/subscription" className="font-semibold underline">
                {t("Choose a plan")}
              </Link>
            )}
          </p>
        </div>
      )}
      {children}
    </>
  )
}
