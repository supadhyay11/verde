import { periodLabel } from "@/lib/date"
import { useT, tr, locale } from "@/lib/i18n"
import * as React from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Surface } from "@/components/olivio/ui"
import { TopBar } from "@/components/TopBar"
import { StatusBadge } from "@/components/StatusBadge"
import { mapsLink } from "@/lib/maps"
import { invoiceNumberLabel, invoiceState, invoiceStateLabel } from "@/lib/invoice-view"
import { Button } from "@/components/ui/button"
import { useJobsStore } from "@/lib/jobs-store"

function money(amount: number): string {
  return amount.toLocaleString(locale(), { style: "currency", currency: "USD" })
}

// Full date + time, e.g. "Oct 18, 2026, 2:30 PM" - for ISO timestamps.
function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(locale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

// Plain date, e.g. "Oct 18, 2026" - for either an ISO timestamp or a
// plain "YYYY-MM-DD" date-only string (both parse fine through `new
// Date` for display purposes here).
function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(locale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
}

// "Oct 18, 2026 (3 months ago)" - falls back to "Unknown" for customers
// added before Property.createdAt existed (see its doc comment).
function customerSinceLabel(createdAt: string | undefined): string {
  if (!createdAt) return tr("Unknown")
  const days = daysSince(createdAt)
  if (days < 1) return tr("{date} (today)", { date: formatDate(createdAt) })
  if (days < 30) return tr(days === 1 ? "{date} ({n} day ago)" : "{date} ({n} days ago)", { date: formatDate(createdAt), n: days })
  const months = Math.floor(days / 30)
  if (months < 24) return tr(months === 1 ? "{date} ({n} month ago)" : "{date} ({n} months ago)", { date: formatDate(createdAt), n: months })
  const years = Math.floor(months / 12)
  return tr(years === 1 ? "{date} ({n} year ago)" : "{date} ({n} years ago)", { date: formatDate(createdAt), n: years })
}

const SENTIMENT_BANDS = [
  { max: 25, label: "Unhappy", className: "text-destructive" },
  { max: 60, label: "Neutral", className: "text-muted-foreground" },
  { max: 101, label: "Happy", className: "text-success" },
] as const

function sentimentLabel(value: number) {
  return SENTIMENT_BANDS.find((band) => value <= band.max) ?? SENTIMENT_BANDS[1]
}

export function CustomerProfilePage() {
  const t = useT()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const { getProperty, jobs, invoices, getUser, updateCustomerSentiment } = useJobsStore()
  const property = getProperty(id)

  // Local slider state so the thumb moves smoothly while dragging - the
  // actual Firestore write only fires once the drag ends (onMouseUp /
  // onTouchEnd below), not on every intermediate value.
  const [sliderValue, setSliderValue] = React.useState<number>(property?.sentiment ?? 50)
  React.useEffect(() => {
    setSliderValue(property?.sentiment ?? 50)
  }, [property?.sentiment])

  const propertyJobs = React.useMemo(
    () =>
      jobs
        .filter((j) => j.propertyId === id)
        .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate)),
    [jobs, id]
  )
  const propertyInvoices = React.useMemo(
    () =>
      invoices
        .filter((inv) => inv.propertyId === id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [invoices, id]
  )

  const completedJobs = propertyJobs.filter((j) => j.status === "completed")
  const lifetimePaid = propertyInvoices
    .filter((inv) => inv.status === "paid")
    .reduce((sum, inv) => sum + inv.amount, 0)
  const outstanding = propertyInvoices
    .filter((inv) => inv.status !== "paid")
    .reduce((sum, inv) => sum + inv.amount, 0)

  if (!property) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <Button variant="outline" size="sm" onClick={() => navigate("/customers")}>
          <Icon name="arrow_back" className="text-[16px]" /> {t("Back to Customers")}
        </Button>
        <p className="text-sm text-muted-foreground">
          {t("Couldn't find that customer - they may have been removed.")}
        </p>
      </div>
    )
  }

  const sentiment = sentimentLabel(sliderValue)
  const propertyId = property.id

  function commitSentiment() {
    updateCustomerSentiment(propertyId, sliderValue)
  }

  const initials = property.customerName
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()
  const action =
    "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-card text-[13px] font-semibold text-primary"

  return (
    <div className="flex min-h-full flex-col bg-background pb-6">
      <TopBar title={t("Customer")} showBack backTo="/customers" />
      <div className="flex flex-col gap-4 px-4 py-4">
        <Surface className="flex flex-col gap-4 p-5">
          <div className="flex items-center gap-4">
            <span className="font-display flex size-16 shrink-0 items-center justify-center rounded-full bg-secondary text-xl font-semibold text-primary">
              {initials}
            </span>
            <div className="min-w-0">
              <h2 className="font-display truncate text-xl font-semibold">{property.customerName}</h2>
              <p className="text-sm text-muted-foreground">{property.address}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("Customer since")} {customerSinceLabel(property.createdAt)}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {property.phone && (
              <a href={`tel:${property.phone}`} className={action}>
                <Icon name="call" className="text-[18px]" /> {t("Call")}
              </a>
            )}
            {property.phone && (
              <a href={`sms:${property.phone}`} className={action}>
                <Icon name="sms" className="text-[18px]" /> {t("Text")}
              </a>
            )}
            {property.email && (
              <a href={`mailto:${property.email}`} className={action}>
                <Icon name="mail" className="text-[18px]" /> {t("Email")}
              </a>
            )}
            <a href={mapsLink(property.address)} target="_blank" rel="noreferrer" className={action}>
              <Icon name="directions" className="text-[18px]" />
            </a>
          </div>
          <Button onClick={() => navigate(`/jobs/new?propertyId=${property.id}`)}>
            <Icon name="event" className="text-[18px]" /> {t("Schedule Service")}
          </Button>
        </Surface>

        <div className="grid grid-cols-3 gap-2">
          <Surface className="p-3">
            <p className="text-xs text-muted-foreground">{t("Jobs completed")}</p>
            <p className="font-display mt-1 text-xl font-semibold">{completedJobs.length}</p>
          </Surface>
          <Surface className="p-3">
            <p className="text-xs text-muted-foreground">{t("Lifetime paid")}</p>
            <p className="font-display mt-1 text-xl font-semibold text-primary">{money(lifetimePaid)}</p>
          </Surface>
          <Surface className="p-3">
            <p className="text-xs text-muted-foreground">{t("Outstanding")}</p>
            <p className={"font-display mt-1 text-xl font-semibold " + (outstanding > 0 ? "text-destructive" : "")}>
              {money(outstanding)}
            </p>
          </Surface>
        </div>

        <Surface className="flex flex-col gap-3">
          <p className="font-display font-semibold">{t("Customer sentiment")}</p>
          <p className="text-xs text-muted-foreground">
            {t("How's this relationship going? You set this yourself for now - later we'll be able to pick it up automatically from chat.")}
          </p>
        <div className="relative h-2.5 w-full rounded-full bg-gradient-to-r from-[#CB4545] via-[#E2E8E3] to-[#247A52]">
          <input
            type="range"
            min={0}
            max={100}
            value={sliderValue}
            onChange={(e) => setSliderValue(Number(e.target.value))}
            onMouseUp={commitSentiment}
            onTouchEnd={commitSentiment}
            className="absolute inset-0 h-2.5 w-full cursor-pointer appearance-none bg-transparent [&::-webkit-slider-runnable-track]:bg-transparent [&::-moz-range-track]:bg-transparent [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-primary [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-primary [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:shadow"
            aria-label={t("Customer sentiment")}
          />
        </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{t("Unhappy")}</span>
            <span>{t("Neutral")}</span>
            <span>{t("Happy")}</span>
          </div>
          <p className={"text-center text-sm font-semibold " + sentiment.className}>{tr(sentiment.label)}</p>
        </Surface>

        <section className="flex flex-col gap-2">
          <h3 className="font-display text-xl font-semibold">{t("Job history")}</h3>
          {propertyJobs.length === 0 && (
            <p className="py-2 text-sm text-muted-foreground">{t("No jobs for this customer yet.")}</p>
          )}
          {propertyJobs.map((job) => {
            const tech = getUser(job.technicianId)
            return (
              <button
                key={job.id}
                type="button"
                onClick={() => navigate(`/jobs/${job.id}`)}
                className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4 text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-display text-[15px] font-semibold">{tr(job.serviceType)}</p>
                  <StatusBadge status={job.status} />
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatDate(job.scheduledDate)}
                  {tech ? ` \u00b7 ${tech.name}` : ""}
                </p>
                {job.completedAt && (
                  <p className="flex items-center gap-1 text-xs text-primary">
                    <Icon name="check_circle" className="text-[16px]" /> {t("Completed")} {formatDateTime(job.completedAt)}
                  </p>
                )}
                {job.notes && <p className="text-sm text-muted-foreground">\u201c{job.notes}\u201d</p>}
              </button>
            )
          })}
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="font-display text-xl font-semibold">{t("Invoice history")}</h3>
          {propertyInvoices.length === 0 && (
            <p className="py-2 text-sm text-muted-foreground">{t("No invoices for this customer yet.")}</p>
          )}
          {propertyInvoices.map((inv) => {
            const st = invoiceState(inv)
            return (
              <Link
                key={inv.id}
                to={`/billing/invoices/${inv.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
              >
                <div className="min-w-0">
                  <p className="font-display text-[15px] font-semibold">
                    {periodLabel(inv.period)} <span className="font-mono text-xs font-normal text-muted-foreground">{invoiceNumberLabel(inv)}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {inv.paidAt && st === "paid"
                      ? `${t("Paid")} ${formatDateTime(inv.paidAt)}`
                      : inv.sentAt
                        ? t("Sent {when} automatically", { when: formatDateTime(inv.sentAt) })
                        : t("Not sent yet")}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="font-display font-semibold">{money(inv.amount)}</span>
                  <Pill tone={st === "paid" ? "sage" : st === "scheduled" ? "neutral" : "info"}>
                    {invoiceStateLabel(st)}
                  </Pill>
                </div>
              </Link>
            )
          })}
        </section>
      </div>
    </div>
  )
}
