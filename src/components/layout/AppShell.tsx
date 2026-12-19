import { useT, tr } from "@/lib/i18n"
import { VerdeMark } from "@/components/VerdeMark"
import * as React from "react"
import { NavLink, Outlet } from "react-router-dom"
import { httpsCallable } from "firebase/functions"
import { functions } from "@/lib/firebase"
import { Mail, ShieldAlert } from "lucide-react"
import { Icon } from "@/components/olivio/Icon"
import { AddToHomeScreenBanner } from "@/components/AddToHomeScreenBanner"
import { cn } from "@/lib/utils"
import { isBizAdmin, useAuth } from "@/lib/auth-context"
import { useJobsStore } from "@/lib/jobs-store"
import { listenForForegroundPush } from "@/lib/push-notifications"
import { isImpersonatingSession } from "@/pages/ImpersonatePage"

// Anything at this width or wider is treated as "a laptop/desktop browser
// window", not a phone or tablet held in one hand - 1024px is the
// conventional breakpoint for that (Tailwind's own `lg:`). Below it,
// nothing changes from the existing phone-app experience; at/above it,
// AppShell swaps the bottom tab bar for a sidebar and lets the page use
// the room a real monitor has, instead of staying pinned to a
// phone-width column in the middle of the screen.
const DESKTOP_QUERY = "(min-width: 1024px)"

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = React.useState(
    () => typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches
  )
  React.useEffect(() => {
    const mql = window.matchMedia(DESKTOP_QUERY)
    const handleChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    setIsDesktop(mql.matches)
    mql.addEventListener("change", handleChange)
    return () => mql.removeEventListener("change", handleChange)
  }, [])
  return isDesktop
}

function toMillis(value: unknown): number {
  if (!value) return 0
  if (typeof value === "string") {
    const t = new Date(value).getTime()
    return Number.isNaN(t) ? 0 : t
  }
  return 0
}

// Olivio navigation. A business admin: Today / Jobs / Customers / Inbox /
// Billing / Profile. Technicians and customers have no Billing/Customers admin tabs.
const BASE_NAV_ITEMS = [
  { to: "/dashboard", label: "Today", icon: "today" },
  { to: "/jobs", label: "Jobs", icon: "calendar_month" },
]

const PROVIDER_NAV_ITEMS = [{ to: "/customers", label: "Customers", icon: "groups" }]

// A customer's own view of what they owe/have paid - see
// MyInvoicesPage.tsx. Only shown for the "owner" role; a technician gets
// the base + tail tabs (no billing of any kind).
const OWNER_NAV_ITEMS = [{ to: "/my-billing", label: "Billing", icon: "receipt_long" }]

const INBOX_NAV_ITEM = { to: "/chat", label: "Inbox", icon: "forum" }
const BILLING_NAV_ITEM = { to: "/billing", label: "Billing", icon: "receipt_long" }
const PROFILE_NAV_ITEM = { to: "/profile", label: "Profile", icon: "person" }

// Soft reminder for anyone who hasn't verified their email yet - mainly
// technicians, since business admins are stopped at the full-screen code
// screen (see RequireAuth in App.tsx) until they verify. Opens the same
// 6-digit-code screen. Hidden during platform-admin "view as" so previewing
// an account never emails that person.
function VerifyEmailBanner() {
  const t = useT()
  const { user, emailVerified } = useAuth()

  // `emailVerified === undefined` just means Firebase Auth hasn't reported a
  // value back yet, not that it's actually unverified.
  if (user?.role !== "provider" || !user.email || emailVerified !== false || isImpersonatingSession()) return null
  // Technicians added with only a phone number sign in through a made-up
  // "@technicians.verde.internal" address (functions/team.js). Nothing can
  // be delivered there, so don't ask them to verify it.
  if (user.email?.toLowerCase().endsWith(".internal")) return null

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 bg-warning px-3 py-1.5 text-center text-xs font-semibold text-warning-foreground">
      <span className="flex items-center gap-1.5">
        <Mail className="size-3.5" /> {t("Please verify your email address (")}{user.email})
      </span>
      <NavLink to="/verify-email" className="underline underline-offset-2">
        {t("Enter code")}
      </NavLink>
    </div>
  )
}

// Shown when the free trial is over and nothing is paid: the account is
// read-only (enforced in firestore.rules). Only providers have a plan.
function TrialEndedBanner() {
  const t = useT()
  const { user } = useAuth()
  const [expired, setExpired] = React.useState(false)
  const isProvider = user?.role === "provider"
  React.useEffect(() => {
    if (!isProvider || isImpersonatingSession()) return
    httpsCallable<unknown, { status?: string }>(functions, "getTeamPlan")({})
      .then((r) => setExpired(r.data.status === "expired"))
      .catch(() => {})
  }, [isProvider])
  if (!expired) return null
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 bg-warning px-3 py-1.5 text-center text-xs font-semibold text-warning-foreground">
      <span>{t("Your free trial has ended. You can view everything, but changes are paused.")}</span>
      {isBizAdmin(user) ? (
        <NavLink to="/plan" className="underline underline-offset-2">
          {t("Choose a plan")}
        </NavLink>
      ) : (
        <span>{t("Ask your admin to choose a plan.")}</span>
      )}
    </div>
  )
}

export function AppShell() {
  const t = useT()
  const { user } = useAuth()
  const { messages } = useJobsStore()
  const isDesktop = useIsDesktop()
  // Customers/Billing are administrative tabs - a technician (a
  // "provider" role account that isn't a business admin) gets the same
  // 4 tabs as an owner, not the full 5.
  const showAdminTabs = isBizAdmin(user)
  const navItems = showAdminTabs
    ? [...BASE_NAV_ITEMS, ...PROVIDER_NAV_ITEMS, INBOX_NAV_ITEM, BILLING_NAV_ITEM, PROFILE_NAV_ITEM]
    : user?.role === "owner"
      ? [...BASE_NAV_ITEMS, ...OWNER_NAV_ITEMS, INBOX_NAV_ITEM, PROFILE_NAV_ITEM]
      : [...BASE_NAV_ITEMS, INBOX_NAV_ITEM, PROFILE_NAV_ITEM]

  // Only shows a notification for messages that arrive while the app is
  // already open in a background/hidden tab - a foreground, visible tab
  // already reflects new messages live via Firestore listeners, and the
  // service worker's own background handler covers the app being fully
  // closed. Safe to call unconditionally; it's a no-op if permission was
  // never granted (see getPushSupport in push-notifications.ts).
  React.useEffect(() => {
    let unsubscribe: (() => void) | undefined
    listenForForegroundPush().then((fn) => {
      unsubscribe = fn
    })
    return () => unsubscribe?.()
  }, [])

  const lastReadAt = user?.lastReadAt ?? {}
  const unreadTotal = messages.filter((m) => {
    if (m.senderId === user?.id) return false
    const readSince = lastReadAt[m.propertyId]
    const readMillis = readSince ? toMillis(readSince) : 0
    return toMillis(m.createdAt) > readMillis
  }).length

  const impersonationBanner = isImpersonatingSession() && (
    <div className="flex shrink-0 items-center justify-center gap-1.5 bg-warning px-3 py-1.5 text-center text-xs font-semibold text-warning-foreground">
      <ShieldAlert className="size-3.5" /> {t("Viewing as")} {user?.name ?? "provider"} {t("(admin preview) - close this tab to exit")}
    </div>
  )

  // Desktop/laptop browser window: a left sidebar nav that stays put
  // while the page scrolls, and the page itself gets real width to work
  // with instead of being squeezed into a phone-width column. Same
  // routes, same pages, same <Outlet/> as the mobile shell below - only
  // the surrounding chrome changes.
  if (isDesktop) {
    return (
      <div className="flex h-dvh w-full bg-muted/40">
        <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-card">
          <div className="flex items-center gap-2.5 px-5 py-5">
            <span className="bg-brand-gradient shadow-elevated flex size-8 items-center justify-center rounded-full text-white">
              <VerdeMark className="size-4.5" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-foreground">
              {t("Olivio")}
            </span>
          </div>
          <nav className="flex flex-1 flex-col gap-1 px-3">
            {navItems.map(({ to, label, icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className="relative flex items-center justify-center">
                      <Icon name={icon} filled={isActive} className="text-[22px]" />
                      {to === "/chat" && unreadTotal > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground">
                          {unreadTotal > 9 ? "9+" : unreadTotal}
                        </span>
                      )}
                    </span>
                    {tr(label)}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {impersonationBanner}
          <VerifyEmailBanner />
          <TrialEndedBanner />
          <main className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-6xl px-10 py-10">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-env(safe-area-inset-top))] w-full max-w-md flex-col bg-background sm:my-4 sm:h-[850px] sm:rounded-[2.5rem] sm:border-8 sm:border-neutral-900 sm:shadow-[0_30px_80px_-20px_rgba(15,23,42,0.35)] overflow-hidden">
      {impersonationBanner}
      <VerifyEmailBanner />
      <TrialEndedBanner />
      <AddToHomeScreenBanner />
      <main className="flex-1 overflow-y-auto overscroll-contain">
        <Outlet />
      </main>
      <nav
        aria-label="Primary navigation"
        className="grid shrink-0 border-t border-border bg-card px-1 pb-[env(safe-area-inset-bottom)]"
        style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
      >
        {navItems.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center gap-0.5 pt-2 pb-2.5 text-xs font-medium transition-colors",
                isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
              )
            }
          >
            {({ isActive }) => (
              <>
                <span className="relative flex h-7 items-center justify-center">
                  <Icon name={icon} filled={isActive} className="text-[24px]" />
                  {to === "/chat" && unreadTotal > 0 && (
                    <span className="absolute -top-0.5 -right-2.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-bold text-destructive-foreground">
                      {unreadTotal > 9 ? "9+" : unreadTotal}
                    </span>
                  )}
                </span>
                {tr(label)}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
