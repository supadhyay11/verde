import * as React from "react"
import { Check, Users } from "lucide-react"
import { Link } from "react-router-dom"
import { TopBar } from "@/components/TopBar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatDate, useTeamPlan, type TeamPlan } from "@/lib/billing"
import {
  buyPlan,
  loadStoreBilling,
  loadStoreOffers,
  manageStoreSubscription,
  restorePlan,
  storePlatform,
  type PlanKey,
  type StoreBilling,
  type StoreOffer,
  type StorePlatform,
} from "@/lib/store-billing"
import { useT } from "@/lib/i18n"

// Verde plans (decided by Shail, Dec 12, 2026): Pro $39.99/month up to 3
// crew, Premium $69.99/month up to 10 crew, and larger crews contact us.
// Plans are bought in the Verde phone app through Apple in-app purchase or
// Google Play Billing (Shail, Dec 13-15, 2026); a web browser shows the
// plan and explains where to subscribe. Prices in the app come from the
// store itself, in the person's own currency.

const LIVE_STATUSES = ["active", "trialing", "past_due", "unpaid", "incomplete"]
const CONTACT_EMAIL = "admin@dayolabs.com"

// Only for the browser, which has no store to ask: the US prices.
const BROWSER_PLANS: { plan: PlanKey; name: string; price: string; max: number }[] = [
  { plan: "pro", name: "Pro", price: "$39.99", max: 3 },
  { plan: "premium", name: "Premium", price: "$69.99", max: 10 },
]

const FEATURES = [
  "Unlimited customers",
  "Visit reports with 5 photos, shared with each customer",
  "Invoices with Zelle and Venmo",
  "Chat translated between English and Spanish",
  "Crew logins with admin and crew roles",
]

type T = ReturnType<typeof useT>

function storeName(provider: "apple" | "google" | StorePlatform | null, t: T) {
  return provider === "apple" || provider === "ios" ? t("the App Store") : t("Google Play")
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

function CrewCard({ plan, t }: { plan: TeamPlan; t: T }) {
  const atLimit = plan.used >= plan.maxTechnicians
  return (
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
          ? plan.plan === "pro"
            ? t("You're at the limit for Pro. Upgrade to add more crew.")
            : t("You're at the limit for Premium. For more than 10 crew, contact us.")
          : t("Anyone with a login counts as crew, you included.")}
      </p>
      <Link to="/team" className="text-sm font-bold text-primary">
        {t("Manage crew")} →
      </Link>
    </Card>
  )
}

/** What Apple and Google ask to be shown next to a subscription purchase. */
function StoreTerms({ platform, t }: { platform: StorePlatform; t: T }) {
  return (
    <p className="text-xs text-muted-foreground">
      {t(
        "Monthly subscription, paid through {store}. It renews each month until you cancel, and you can cancel any time in your {store} account settings at least a day before it renews.",
        { store: storeName(platform, t) }
      )}{" "}
      <a href="/terms.html" className="font-medium text-primary underline-offset-2 hover:underline">
        {t("Terms of Use")}
      </a>{" "}
      ·{" "}
      <a href="/privacy.html" className="font-medium text-primary underline-offset-2 hover:underline">
        {t("Privacy Policy")}
      </a>
    </p>
  )
}

function statusLine(plan: TeamPlan, t: T): string {
  const store = storeName(plan.billingProvider, t)
  if (plan.subscriptionStatus === "active")
    return plan.cancelAtPeriodEnd
      ? t("Cancelled. Verde keeps working until {date}.", { date: formatDate(plan.currentPeriodEnd) })
      : t("Renews {date} through {store}.", { date: formatDate(plan.currentPeriodEnd), store })
  if (plan.subscriptionStatus === "incomplete") return t("Your purchase is waiting for {store} to finish it.", { store })
  return t("Your last payment didn't go through. Update your payment in {store} to keep Verde running.", { store })
}

export function SubscriptionPage() {
  const t = useT()
  const platform = storePlatform()
  const { plan, loaded, reload } = useTeamPlan(true)
  const [billing, setBilling] = React.useState<StoreBilling | null>(null)
  const [offers, setOffers] = React.useState<StoreOffer[] | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!platform) return
    loadStoreBilling()
      .then(async (b) => {
        setBilling(b)
        setOffers(await loadStoreOffers(b).catch(() => []))
      })
      .catch(() => setOffers([]))
  }, [platform])

  const hasSubscription = LIVE_STATUSES.includes(plan?.subscriptionStatus ?? "")
  // A plan bought on the other kind of phone is managed there.
  const otherStore =
    hasSubscription &&
    !!platform &&
    !!plan?.billingProvider &&
    plan.billingProvider !== (platform === "ios" ? "apple" : "google")

  async function run(key: string, fn: () => Promise<string | null>) {
    setBusy(key)
    setError(null)
    setNotice(null)
    try {
      const done = await fn()
      if (done) setNotice(done)
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Something went wrong. Please try again."))
    } finally {
      setBusy(null)
    }
  }

  const buy = (offer: StoreOffer) =>
    run(offer.plan, async () => {
      if (!billing) return null
      const result = await buyPlan(billing, offer)
      return result ? t("Thanks! You're on {name}.", { name: result.planName }) : null
    })

  const restore = () =>
    run("restore", async () => {
      if (!billing) return null
      const result = await restorePlan(billing)
      return result
        ? t("Found your subscription. You're on {name}.", { name: result.planName })
        : t("No Verde subscription was found for this {store} account.", { store: storeName(platform, t) })
    })

  return (
    <div className="flex min-h-full flex-col gap-4 bg-background pb-8">
      <TopBar title={t("Subscription")} showBack backTo="/profile" />

      <div className="flex flex-col gap-4 px-4">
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

        {plan && hasSubscription && (
          <>
            <Card className="gap-2 bg-primary p-5 text-primary-foreground">
              <span className="text-xs font-bold uppercase tracking-widest opacity-80">{t("Your plan")}</span>
              <span className="text-2xl font-extrabold">{plan.planName}</span>
              <span className="text-sm opacity-90">{statusLine(plan, t)}</span>
            </Card>
            <CrewCard plan={plan} t={t} />
          </>
        )}

        {plan && hasSubscription && platform && !otherStore && (
          <SubscriberStoreView plan={plan} platform={platform} offers={offers} busy={busy} buy={buy} run={run} t={t} />
        )}

        {plan && hasSubscription && (!platform || otherStore) && (
          <Card className="gap-2 p-4">
            <p className="text-base font-bold">{t("Change or cancel")}</p>
            <p className="text-sm text-muted-foreground">
              {plan.billingProvider === "apple"
                ? t("Your plan was bought through the App Store. To change or cancel it, open Verde on the iPhone you subscribed with, or go to Settings > Apple Account > Subscriptions.")
                : t("Your plan was bought through Google Play. To change or cancel it, open Verde on the Android phone you subscribed with, or go to Google Play > Payments & subscriptions.")}
            </p>
          </Card>
        )}

        {plan && !hasSubscription && !platform && <BrowserPlans plan={plan} t={t} />}

        {plan && !hasSubscription && platform && (
          <StorePicker plan={plan} platform={platform} offers={offers} busy={busy} buy={buy} restore={restore} t={t} />
        )}

        {plan && <LargeCrewCard t={t} />}
      </div>
    </div>
  )
}

function SubscriberStoreView({
  plan,
  platform,
  offers,
  busy,
  buy,
  run,
  t,
}: {
  plan: TeamPlan
  platform: StorePlatform
  offers: StoreOffer[] | null
  busy: string | null
  buy: (offer: StoreOffer) => void
  run: (key: string, fn: () => Promise<string | null>) => Promise<void>
  t: T
}) {
  const other = offers?.find((o) => o.plan !== plan.plan)
  const upgrading = other?.plan === "premium"
  const tooBig = !!other && !upgrading && plan.used > other.maxTechnicians

  return (
    <>
      {other && plan.subscriptionStatus === "active" && (
        <Card className="gap-2 p-4">
          <div className="flex items-baseline justify-between">
            <span className="font-bold">{other.planName}</span>
            <span className="font-bold">{t("{price} a month", { price: other.priceString })}</span>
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
            onClick={() => buy(other)}
          >
            {busy === other.plan
              ? t("Switching...")
              : upgrading
                ? t("Upgrade to {name}", { name: other.planName })
                : t("Switch to {name}", { name: other.planName })}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("{store} works out the price difference for the rest of the month.", { store: storeName(platform, t) })}
          </p>
        </Card>
      )}

      <Card className="gap-2 p-4">
        <p className="text-base font-bold">{t("Payment and cancelling")}</p>
        <p className="text-xs text-muted-foreground">
          {t("Your payment, receipts and cancelling are handled by {store}. If you cancel, Verde keeps working until the end of the month you paid for.", {
            store: storeName(platform, t),
          })}
        </p>
        <Button
          variant="outline"
          className="h-11"
          disabled={busy !== null}
          onClick={() =>
            run("manage", async () => {
              await manageStoreSubscription()
              return null
            })
          }
        >
          {busy === "manage" ? t("Opening...") : t("Manage subscription")}
        </Button>
      </Card>

      <StoreTerms platform={platform} t={t} />
    </>
  )
}

function StorePicker({
  plan,
  platform,
  offers,
  busy,
  buy,
  restore,
  t,
}: {
  plan: TeamPlan
  platform: StorePlatform
  offers: StoreOffer[] | null
  busy: string | null
  buy: (offer: StoreOffer) => void
  restore: () => void
  t: T
}) {
  if (offers === null) return <p className="text-sm text-muted-foreground">{t("Loading plans...")}</p>

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-extrabold leading-tight tracking-tight">{t("Choose your plan")}</h2>
        <p className="text-sm text-muted-foreground">{noSubscriptionLine(plan, t)}</p>
      </div>

      {offers.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t("Plans can't be bought right now.")}{" "}
          <Link to="/support" className="font-medium text-primary underline-offset-2 hover:underline">
            {t("Contact us")}
          </Link>
          .
        </p>
      )}

      {offers.map((o) => {
        const tooBig = plan.used > o.maxTechnicians
        return (
          <Card key={o.plan} className="gap-3 p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-bold">{o.planName}</span>
              <span className="text-lg font-bold">
                {o.priceString}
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
              onClick={() => buy(o)}
            >
              {busy === o.plan ? t("Opening...") : t("Subscribe to {name}", { name: o.planName })}
            </Button>
          </Card>
        )
      })}

      <Button variant="ghost" className="h-11" disabled={busy !== null} onClick={restore}>
        {busy === "restore" ? t("Checking...") : t("Restore purchases")}
      </Button>

      <StoreTerms platform={platform} t={t} />
    </>
  )
}

function BrowserPlans({ plan, t }: { plan: TeamPlan; t: T }) {
  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-extrabold leading-tight tracking-tight">{t("Choose your plan")}</h2>
        <p className="text-sm text-muted-foreground">{noSubscriptionLine(plan, t)}</p>
      </div>

      <Card className="gap-2 border-primary/30 bg-primary/5 p-4">
        <p className="text-base font-bold">{t("Subscribe in the Verde app")}</p>
        <p className="text-sm text-muted-foreground">
          {t("Plans are bought in the Verde app on iPhone or Android, through the App Store or Google Play. Sign in there with this same account and open Subscription.")}
        </p>
      </Card>

      {BROWSER_PLANS.map((o) => (
        <Card key={o.plan} className="gap-3 p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-bold">{o.name}</span>
            <span className="text-lg font-bold">
              {o.price}
              <span className="text-sm font-medium text-muted-foreground"> / {t("month")}</span>
            </span>
          </div>
          <p className="text-sm font-semibold">{t("Up to {n} crew", { n: String(o.max) })}</p>
          <FeatureList t={t} />
        </Card>
      ))}
    </>
  )
}
