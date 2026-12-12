import * as React from "react"
import { Check, Users } from "lucide-react"
import { Link, useSearchParams } from "react-router-dom"
import { TopBar } from "@/components/TopBar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  IS_NATIVE_APP,
  changePlan,
  formatDate,
  formatPrice,
  loadBillingOptions,
  openBillingPortal,
  startCheckout,
  useTeamPlan,
  type BillingOption,
  type TeamPlan,
} from "@/lib/billing"
import { useT } from "@/lib/i18n"

// Verde plans (decided by Shail, Dec 12, 2026): Pro $39.99/month up to 3
// crew, Premium $69.99/month up to 10 crew, and larger crews contact us.
// Payment happens on the web through Stripe Checkout, never in the app.

const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "incomplete"]
const CONTACT_EMAIL = "admin@dayolabs.com"

const FEATURES = [
  "Unlimited customers",
  "Visit reports with 5 photos, shared with each customer",
  "Invoices with Zelle and Venmo",
  "Chat translated between English and Spanish",
  "Crew logins with admin and crew roles",
]

type T = ReturnType<typeof useT>
type PlanKey = "pro" | "premium"

function monthly(options: BillingOption[], plan: PlanKey) {
  return options.find((o) => o.plan === plan && o.interval === "month")
}

function FeatureList({ t }: { t: T }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {FEATURES.map((f) => (
        <li key={f} className="flex items-start gap-2">
          <Check className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={3} />
          <span>{t(f)}</span>
        </li>
      ))}
    </ul>
  )
}

function noSubscriptionLine(plan: TeamPlan, t: T): string {
  switch (plan.access) {
    case "trial":
      return t("Your free trial runs until {date}. Pick a plan any time; you won't be charged before then.", {
        date: formatDate(plan.trialEndsAt),
      })
    case "grace":
      return t("Your free trial ended on {date}. Pick a plan by {grace} to keep making changes.", {
        date: formatDate(plan.trialEndsAt),
        grace: formatDate(plan.graceEndsAt),
      })
    case "expired":
      return t("Your free trial ended on {date}. Verde is view-only until you pick a plan.", {
        date: formatDate(plan.trialEndsAt),
      })
    default:
      return t("Pick the plan that fits your crew.")
  }
}

function LargeCrewCard({ t }: { t: T }) {
  return (
    <Card className="gap-1.5 p-4">
      <p className="text-base font-bold">{t("More than 10 crew?")}</p>
      <p className="text-sm text-muted-foreground">
        {t("Write to us at {email} and we'll set up a plan that fits your business.", { email: CONTACT_EMAIL })}
      </p>
      <a href={`mailto:${CONTACT_EMAIL}`} className="text-sm font-semibold text-primary underline-offset-2 hover:underline">
        {t("Contact us")}
      </a>
    </Card>
  )
}

export function SubscriptionPage() {
  const t = useT()
  const [searchParams] = useSearchParams()
  const billingResult = searchParams.get("billing")
  const [refresh, setRefresh] = React.useState(0)
  const { plan, loaded, reload } = useTeamPlan(true, refresh)
  const [options, setOptions] = React.useState<BillingOption[] | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const purchaseHidden = IS_NATIVE_APP && !plan?.showInNativeApp
  const hasSubscription = LIVE_STATUSES.includes(plan?.subscriptionStatus ?? "")

  // Right after Stripe checkout the webhook may land a moment later: check
  // every few seconds (up to about 30) until the subscription shows up.
  const [checks, setChecks] = React.useState(0)
  React.useEffect(() => {
    if (billingResult !== "success" || hasSubscription || checks >= 10) return
    const timer = setTimeout(() => {
      setChecks((n) => n + 1)
      setRefresh((n) => n + 1)
    }, 3000)
    return () => clearTimeout(timer)
  }, [billingResult, hasSubscription, checks])
  const finishing = billingResult === "success" && !hasSubscription && checks < 10

  React.useEffect(() => {
    if (purchaseHidden) return
    loadBillingOptions()
      .then(setOptions)
      .catch(() => setOptions([]))
  }, [purchaseHidden])

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key)
    setError(null)
    setNotice(null)
    try {
      await fn()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Something went wrong. Please try again."))
      setBusy(null)
    }
  }

  return (
    <div className="flex min-h-full flex-col gap-4 bg-background pb-8">
      <TopBar title={t("Subscription")} showBack backTo="/profile" />

      <div className="flex flex-col gap-4 px-4">
        {billingResult === "success" && (
          <Card className="border-success/30 bg-success/5 p-3 text-sm text-success">
            {t("Thanks! Your plan is set. It can take a few seconds to show here.")}
          </Card>
        )}
        {notice && <Card className="border-success/30 bg-success/5 p-3 text-sm text-success">{notice}</Card>}
        {error && <Card className="border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</Card>}

        {!plan && loaded && (
          <p className="text-sm text-muted-foreground">
            {t("We couldn't load your plan. Please try again, or")}{" "}
            <Link to="/support" className="font-medium text-primary underline-offset-2 hover:underline">
              {t("contact us")}
            </Link>
            .
          </p>
        )}

        {plan && purchaseHidden && (
          <Card className="gap-2 p-4">
            <p className="text-sm font-semibold">
              {plan.planName} {t("plan")}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("To pick or change your plan, sign in to Verde in a web browser.")}
            </p>
          </Card>
        )}

        {plan && !purchaseHidden && hasSubscription && (
          <SubscriberView
            plan={plan}
            options={options ?? []}
            busy={busy}
            run={run}
            onChanged={() => {
              setBusy(null)
              setNotice(t("Done. Your plan is updated."))
              reload()
            }}
            t={t}
          />
        )}

        {plan && !purchaseHidden && !hasSubscription && finishing && (
          <Card className="gap-1.5 p-5">
            <p className="text-base font-bold">{t("Finishing your setup...")}</p>
            <p className="text-sm text-muted-foreground">
              {t("Your card is saved. This takes a few seconds, then your plan shows here.")}
            </p>
          </Card>
        )}

        {plan && !purchaseHidden && !hasSubscription && !finishing && (
          <PlanPicker plan={plan} options={options} busy={busy} run={run} t={t} />
        )}
      </div>
    </div>
  )
}

function SubscriberView({
  plan,
  options,
  busy,
  run,
  onChanged,
  t,
}: {
  plan: TeamPlan
  options: BillingOption[]
  busy: string | null
  run: (key: string, fn: () => Promise<void>) => Promise<void>
  onChanged: () => void
  t: T
}) {
  const current = monthly(options, plan.plan)
  const atLimit = plan.used >= plan.maxTechnicians
  const trialing = plan.subscriptionStatus === "trialing"
  const priceText = current
    ? t("{price} a month", { price: formatPrice(current.amount, current.currency) })
    : t("your plan's price")
  const otherPlan: PlanKey = plan.plan === "pro" ? "premium" : "pro"
  const other = monthly(options, otherPlan)
  const upgrading = otherPlan === "premium"
  const tooBig = !!other && !upgrading && plan.used > other.maxTechnicians

  let statusText: string
  if (trialing) statusText = t("Free until {date}, then {price}. Your card is saved.", { date: formatDate(plan.currentPeriodEnd), price: priceText })
  else if (plan.subscriptionStatus === "active")
    statusText = plan.cancelAtPeriodEnd
      ? t("Cancelled. Verde keeps working until {date}.", { date: formatDate(plan.currentPeriodEnd) })
      : t("Renews {date} at {price}.", { date: formatDate(plan.currentPeriodEnd), price: priceText })
  else statusText = t("Your last payment didn't go through. Update your card to keep Verde running.")

  return (
    <>
      <Card className="gap-2 bg-primary p-5 text-primary-foreground">
        <span className="text-xs font-bold uppercase tracking-widest opacity-80">{t("Your plan")}</span>
        <span className="text-2xl font-extrabold">{plan.planName}</span>
        <span className="text-sm opacity-90">{statusText}</span>
      </Card>

      <Card className="gap-3 p-4">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-base font-bold">
            <Users className="size-4" /> {t("Crew")}
          </p>
          <p className="text-sm font-semibold">
            {plan.used} {t("of")} {plan.maxTechnicians}
          </p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full ${atLimit ? "bg-destructive" : "bg-primary"}`}
            style={{ width: `${Math.min(100, (plan.used / plan.maxTechnicians) * 100)}%` }}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {atLimit
            ? upgrading
              ? t("You're at the limit for Pro. Upgrade to add more crew.")
              : t("You're at the limit for Premium. For more than 10 crew, contact us.")
            : t("Anyone with a login counts as crew, you included.")}
        </p>
        <Link to="/team" className="text-sm font-bold text-primary">
          {t("Manage crew")} →
        </Link>
      </Card>

      {other && plan.subscriptionStatus !== "past_due" && (
        <Card className="gap-2 p-4">
          <div className="flex items-baseline justify-between">
            <span className="font-bold">{other.planName}</span>
            <span className="font-bold">{t("{price} a month", { price: formatPrice(other.amount, other.currency) })}</span>
          </div>
          <span className="text-xs text-muted-foreground">
            {t("Up to {n} crew. Same features.", { n: String(other.maxTechnicians) })}
          </span>
          {tooBig && (
            <span className="text-xs text-muted-foreground">
              {t("Your crew has {used} logins and {name} allows {max}.", {
                used: String(plan.used),
                name: other.planName,
                max: String(other.maxTechnicians),
              })}
            </span>
          )}
          <Button
            variant={upgrading ? "default" : "outline"}
            className="mt-1 h-11"
            disabled={busy !== null || tooBig}
            onClick={() =>
              run("plan", async () => {
                await changePlan(otherPlan, "month")
                onChanged()
              })
            }
          >
            {busy === "plan"
              ? t("Switching...")
              : upgrading
                ? t("Upgrade to {name}", { name: other.planName })
                : t("Switch to {name}", { name: other.planName })}
          </Button>
          <p className="text-xs text-muted-foreground">
            {trialing
              ? t("You won't be charged until your free time ends.")
              : t("The price difference is added to or credited on your next invoice.")}
          </p>
        </Card>
      )}

      <LargeCrewCard t={t} />

      <Card className="gap-2 p-4">
        <p className="text-base font-bold">{t("Payment and invoices")}</p>
        <p className="text-xs text-muted-foreground">
          {t("Update your card, download invoices, or cancel. If you cancel, Verde keeps working until the end of the month you paid for.")}
        </p>
        <Button variant="outline" className="h-11" disabled={busy !== null} onClick={() => run("portal", openBillingPortal)}>
          {busy === "portal" ? t("Opening...") : t("Manage billing")}
        </Button>
      </Card>
    </>
  )
}

function PlanPicker({
  plan,
  options,
  busy,
  run,
  t,
}: {
  plan: TeamPlan
  options: BillingOption[] | null
  busy: string | null
  run: (key: string, fn: () => Promise<void>) => Promise<void>
  t: T
}) {
  if (options === null) return <p className="text-sm text-muted-foreground">{t("Loading plans...")}</p>
  const plans = (["pro", "premium"] as const).map((k) => monthly(options, k)).filter(Boolean) as BillingOption[]
  if (plans.length === 0) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          {t("Plans can't be bought right now.")}{" "}
          <Link to="/support" className="font-medium text-primary underline-offset-2 hover:underline">
            {t("Contact us")}
          </Link>
          .
        </p>
        <LargeCrewCard t={t} />
      </>
    )
  }

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-extrabold leading-tight tracking-tight">
          {plan.needsPlanSetup ? t("Start your free trial") : t("Choose your plan")}
        </h2>
        <p className="text-sm text-muted-foreground">{noSubscriptionLine(plan, t)}</p>
      </div>

      {plans.map((o) => {
        const tooBig = plan.used > o.maxTechnicians
        return (
          <Card key={o.plan} className="gap-3 p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold">{o.planName}</span>
              <span className="text-lg font-bold">
                {formatPrice(o.amount, o.currency)}
                <span className="text-sm font-medium text-muted-foreground"> / {t("month")}</span>
              </span>
            </div>
            <p className="text-sm font-semibold">{t("Up to {n} crew", { n: String(o.maxTechnicians) })}</p>
            <FeatureList t={t} />
            {tooBig && (
              <p className="text-xs text-muted-foreground">
                {t("Your crew has {used} logins and {name} allows {max}.", {
                  used: String(plan.used),
                  name: o.planName,
                  max: String(o.maxTechnicians),
                })}
              </p>
            )}
            <Button
              variant={o.plan === "pro" ? "default" : "outline"}
              className="h-11"
              disabled={busy !== null || tooBig}
              onClick={() => run(o.plan, () => startCheckout(o.plan, "month"))}
            >
              {busy === o.plan ? t("Opening...") : t("Choose {name}", { name: o.planName })}
            </Button>
          </Card>
        )
      })}

      <LargeCrewCard t={t} />

      <p className="text-xs text-muted-foreground">
        {t("Payment is handled securely by Stripe. You can cancel any time.")}
      </p>
    </>
  )
}
