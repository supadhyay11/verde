import * as React from "react"
import { httpsCallable } from "firebase/functions"
import { useT, locale } from "@/lib/i18n"
import { TopBar } from "@/components/TopBar"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Segmented, Surface } from "@/components/olivio/ui"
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
const INCLUDED: { icon: string; label: string }[] = [
  { icon: "route", label: "Smart job scheduling & route maps" },
  { icon: "photo_camera", label: "Professional service reports with photos" },
  { icon: "receipt_long", label: "Easy invoicing with Venmo & Zelle" },
  { icon: "forum", label: "Direct customer messaging" },
  { icon: "groups", label: "Crew accounts with easy phone sign-in" },
  { icon: "translate", label: "Bilingual experience — English & Español" },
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

  return (
    <div className="flex min-h-full flex-col bg-background pb-8">
      <TopBar title={t("Plan")} showBack backTo="/profile" />
      <div className="flex flex-col gap-4 px-4 py-4">
        <Surface className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">{t("Your plan")}</p>
              <h2 className="font-display text-2xl font-bold">{info ? info.planName : "…"}</h2>
            </div>
            <Pill tone={status === "active" ? "sage" : status === "expired" ? "error" : "info"}>
              {status === "active" ? t("Active") : status === "expired" ? t("Trial ended") : t("Free trial")}
            </Pill>
          </div>
          {status === "trial" && left !== null && (
            <p className="text-sm text-muted-foreground">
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
            <div className="flex flex-col gap-1.5 border-t border-border pt-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t("Technicians")}</span>
                <span className="tabular font-semibold">
                  {info.used} / {info.maxTechnicians}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, (info.used / info.maxTechnicians) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </Surface>

        {message && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground">
            <Icon name="info" className="text-[18px]" /> {message}
          </div>
        )}

        <section className="flex flex-col gap-3">
          <h3 className="font-display text-xl font-semibold">{t("Choose a plan")}</h3>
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
            const current = info?.plan === p.key && status === "active"
            return (
              <div key={p.key} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-baseline justify-between">
                  <h4 className="font-display text-lg font-semibold">{p.name}</h4>
                  <p className="font-display text-lg font-bold tabular">
                    {interval === "yearly" ? p.yearly : p.monthly}
                    <span className="text-sm font-medium text-muted-foreground">
                      {" "}
                      {interval === "yearly" ? t("/ year") : t("/ month")}
                    </span>
                  </p>
                </div>
                {interval === "yearly" && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Pill tone="sage">{t("Save {amount}", { amount: p.saves })}</Pill>
                    <span className="text-muted-foreground">{t("Just {price} a month", { price: p.yearlyPerMonth })}</span>
                  </div>
                )}
                <ul className="flex flex-col gap-1.5 text-sm">
                  <li className="flex items-center gap-2">
                    <Icon name="check" className="text-[18px] text-primary" />
                    {t("Up to {n} technicians", { n: p.techs })}
                  </li>
                  <li className="flex items-center gap-2">
                    <Icon name="check" className="text-[18px] text-primary" />
                    {t("All features included")}
                  </li>
                </ul>
                {current ? (
                  <Pill tone="sage">{t("Your current plan")}</Pill>
                ) : native ? (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleBuy(p.key)}
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-deep-forest disabled:opacity-60"
                  >
                    {busy === p.key ? t("Working…") : t("Subscribe")}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => handleBuy(p.key)}
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-deep-forest disabled:opacity-60"
                  >
                    {busy === p.key ? t("Working…") : t("Subscribe")}
                  </button>
                )}
              </div>
            )
          })}
          <Surface className="flex flex-col gap-3">
            <p className="font-display font-semibold">{t("Included in every plan")}</p>
            <ul className="grid grid-cols-1 gap-2.5 text-sm">
              {INCLUDED.map((f) => (
                <li key={f.label} className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sage text-primary">
                    <Icon name={f.icon} className="text-[18px]" />
                  </span>
                  {t(f.label)}
                </li>
              ))}
            </ul>
          </Surface>
          {!native && info?.hasWebSubscription && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => openLink("createBillingPortalLink", {}, "portal")}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-primary disabled:opacity-60"
            >
              {busy === "portal" ? t("Working…") : t("Manage subscription")}
            </button>
          )}
          {!native && (
            <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">
              {t("Pay by card here, or subscribe in the Olivio app on your iPhone or Android phone.")}
            </p>
          )}
        </section>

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
