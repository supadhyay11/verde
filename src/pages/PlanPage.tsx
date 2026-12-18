import * as React from "react"
import { httpsCallable } from "firebase/functions"
import { useT, locale } from "@/lib/i18n"
import { Link } from "react-router-dom"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Segmented } from "@/components/olivio/ui"
import { functions } from "@/lib/firebase"
import { buyPlan, isNativeStoreApp, restorePurchases, storeName, type BillingInterval, type PlanKey } from "@/lib/store-purchases"

interface TeamPlan {
  plan: PlanKey
  planName: string
  maxTechnicians: number
  used: number
  trialEndsAt: string | null
  status?: "trial" | "active" | "expired"
  store?: "apple" | "google" | "stripe" | null
  hasWebSubscription?: boolean
  renewsAt?: string | null
}

// Yearly = about two months free (17% off twelve monthly payments).
const INCLUDED: { icon: string; label: string; sub: string }[] = [
  { icon: "route", label: "Smart job scheduling & route maps", sub: "Plan jobs, optimize routes, and keep your crew on schedule." },
  { icon: "photo_camera", label: "Professional service reports with photos", sub: "Send clean, branded job reports to customers." },
  { icon: "receipt_long", label: "Easy invoicing with Venmo & Zelle", sub: "Create invoices and get paid faster." },
  { icon: "forum", label: "Direct customer messaging", sub: "Keep all your customer conversations in one place." },
  { icon: "groups", label: "Crew accounts with easy phone sign-in", sub: "Add technicians and get them started in minutes." },
  { icon: "translate", label: "Bilingual experience \u2014 English & Espa\u00f1ol", sub: "A simple, seamless experience for your whole team." },
]

const PLAN_CARDS: {
  key: PlanKey
  name: string
  monthly: string
  yearly: string
  yearlyPerMonth: string
  saves: string
  techs: number
}[] = [
  { key: "pro", name: "Pro", monthly: "$39.99", yearly: "$399.99", yearlyPerMonth: "$33.33", saves: "$79.89", techs: 3 },
  { key: "premium", name: "Premium", monthly: "$69.99", yearly: "$699.99", yearlyPerMonth: "$58.33", saves: "$139.89", techs: 10 },
]

function daysLeft(iso: string | null): number | null {
  if (!iso) return null
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
}

export function PlanPage() {
  const t = useT()
  const [info, setInfo] = React.useState<TeamPlan | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [interval, setInterval] = React.useState<BillingInterval>("yearly")
  const [selected, setSelected] = React.useState<PlanKey>("pro")
  const [message, setMessage] = React.useState<string | null>(null)
  const native = isNativeStoreApp()
  const store = storeName()
  const storeLabel = store === "apple" ? "App Store" : store === "google" ? "Google Play" : null

  const load = React.useCallback(() => {
    httpsCallable<unknown, TeamPlan>(functions, "getTeamPlan")({})
      .then((r) => setInfo(r.data))
      .catch(() => setInfo(null))
  }, [])
  React.useEffect(load, [load])

  const status = info?.status ?? "trial"
  const left = daysLeft(info?.trialEndsAt ?? null)

  async function openLink(name: "createSubscriptionCheckout" | "createBillingPortalLink", data: object, key: string) {
    setBusy(key)
    setMessage(null)
    try {
      const r = await httpsCallable<object, { url: string }>(functions, name)(data)
      window.location.href = r.data.url
    } catch (err) {
      const e = err as { message?: string }
      setBusy(null)
      setMessage(
        /unavailable/i.test(e.message ?? "")
          ? t("Card payments aren't switched on yet. You can keep using Olivio during your free trial.")
          : (e.message ?? t("Something went wrong. Please try again."))
      )
    }
  }

  async function handleBuy(plan: PlanKey) {
    if (!native) return openLink("createSubscriptionCheckout", { plan, interval }, plan)
    setBusy(plan)
    setMessage(null)
    const res = await buyPlan(plan, interval)
    setBusy(null)
    if (res.ok) {
      setMessage(t("Thanks! Your plan will update in a moment."))
      setTimeout(load, 3000)
    } else if (res.reason === "unavailable") {
      setMessage(t("Subscriptions aren't switched on yet. You can keep using Olivio during your free trial."))
    } else if (res.reason === "error") {
      setMessage(res.message ?? t("Something went wrong. Please try again."))
    }
  }

  async function handleRestore() {
    setBusy("restore")
    setMessage(null)
    const res = await restorePurchases()
    setBusy(null)
    if (res.ok) {
      setMessage(t("Checked your purchases."))
      load()
    } else {
      setMessage(
        res.reason === "unavailable"
          ? t("Subscriptions aren't switched on yet. You can keep using Olivio during your free trial.")
          : (res.message ?? t("Something went wrong. Please try again."))
      )
    }
  }

  const selectedCard = PLAN_CARDS.find((c) => c.key === selected) ?? PLAN_CARDS[0]
  const selectedIsCurrent = info?.plan === selected && status === "active"

  return (
    <div className="flex min-h-full flex-col bg-background pb-8">
      <header className="flex items-center gap-2 px-3 pt-6 pb-2">
        <Link to="/profile" aria-label={t("Back")} className="flex size-11 items-center justify-center rounded-full">
          <Icon name="arrow_back" className="text-[26px]" />
        </Link>
        <h1 className="font-display text-[22px] font-semibold">{t("Plan & Subscription")}</h1>
      </header>
      <div className="flex flex-col gap-5 px-4 py-2">
        <div className="flex flex-col gap-3 rounded-2xl bg-secondary p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="font-display text-[17px] font-semibold">
              {t("Your plan")} · {info ? info.planName : "…"}
            </p>
            <span className="text-sm font-semibold text-primary">
              {status === "active" ? t("Active") : status === "expired" ? t("Trial ended") : t("Free trial")}
            </span>
          </div>
          {status === "trial" && left !== null && (
            <p className="font-display text-2xl font-semibold text-primary">
              {t("{n} days left in your free trial.", { n: left })}
            </p>
          )}
          {status === "expired" && (
            <p className="text-sm text-muted-foreground">{t("Your free trial has ended. Choose a plan to keep going.")}</p>
          )}
          {status === "active" && info?.renewsAt && (
            <p className="text-sm text-muted-foreground">
              {t("Renews {date}", {
                date: new Date(info.renewsAt).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" }),
              })}
              {info.store ? ` · ${info.store === "apple" ? "App Store" : info.store === "google" ? "Google Play" : t("Card")}` : ""}
            </p>
          )}
          {info && (
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("Technicians")}</span>
                <span className="tabular font-semibold">
                  {info.used} / {info.maxTechnicians}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, (info.used / info.maxTechnicians) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {message && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground">
            <Icon name="info" className="text-[18px]" /> {message}
          </div>
        )}

        <section className="flex flex-col gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold">{t("A plan for every crew.")}</h2>
            <p className="text-sm text-muted-foreground">{t("Same powerful features. Choose the right team size.")}</p>
          </div>
          <Segmented
            label={t("Billing")}
            value={interval}
            onChange={setInterval}
            options={[
              { id: "monthly", label: t("Monthly") },
              { id: "yearly", label: t("Yearly - save 17%") },
            ]}
          />
          {PLAN_CARDS.map((p) => {
            const on = selected === p.key
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setSelected(p.key)}
                className={`flex flex-col gap-1.5 rounded-2xl bg-card p-4 text-left ${on ? "border-2 border-primary" : "border border-border"}`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-semibold">{p.name}</h3>
                  <span
                    className={`flex size-6 items-center justify-center rounded-full ${on ? "bg-primary text-primary-foreground" : "border-2 border-border"}`}
                  >
                    {on && <Icon name="check" className="text-[16px]" />}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {p.key === "pro" ? t("For independent pros & small crews") : t("For growing landscaping businesses")}
                </p>
                <p className="font-display pt-1 text-[32px] leading-none font-bold tabular">
                  {interval === "yearly" ? p.yearlyPerMonth : p.monthly}
                  <span className="text-sm font-medium text-muted-foreground"> {t("/ month")}</span>
                </p>
                {interval === "yearly" && (
                  <p className="text-sm text-muted-foreground">
                    {t("{price} billed annually", { price: p.yearly })} · {t("Save {amount}", { amount: p.saves })}
                  </p>
                )}
                <p className="flex items-center gap-2 pt-1 text-[15px] font-semibold">
                  <Icon name="groups" className="text-[20px] text-primary" />
                  {t("Up to {n} technicians", { n: p.techs })}
                </p>
              </button>
            )
          })}
          {selectedIsCurrent ? (
            <Pill tone="sage">{t("Your current plan")}</Pill>
          ) : (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleBuy(selected)}
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground transition-colors hover:bg-deep-forest disabled:opacity-60"
            >
              {busy === selected ? t("Working\u2026") : t("Subscribe to {plan}", { plan: selectedCard.name })}
            </button>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
          <p className="font-display font-semibold">{t("Included in every plan")}</p>
          <ul className="flex flex-col gap-3">
            {INCLUDED.map((f) => (
              <li key={f.label} className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                  <Icon name={f.icon} className="text-[20px]" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold">{t(f.label)}</span>
                  <span className="block text-sm text-muted-foreground">{t(f.sub)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        {!native && info?.hasWebSubscription && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => openLink("createBillingPortalLink", {}, "portal")}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-primary disabled:opacity-60"
          >
            {busy === "portal" ? t("Working\u2026") : t("Manage subscription")}
          </button>
        )}
        {!native && (
          <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
            {t("Pay by card here, or subscribe in the Olivio app on your iPhone or Android phone.")}
          </p>
        )}
        {native && (
          <div className="flex flex-col items-center gap-2 pt-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleRestore}
              className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary"
            >
              <Icon name="restore" className="text-[18px]" /> {t("Restore purchases")}
            </button>
            <p className="text-center text-xs text-muted-foreground">
              {t("Payment is charged to your {store} account and renews until cancelled in your {store} settings.", { store: storeLabel ?? "" })}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
