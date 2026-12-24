import { useT, locale, tr } from "@/lib/i18n"
import * as React from "react"
import { Link } from "react-router-dom"
import {
  FileText,
  X,
} from "lucide-react"
import { TopBar } from "@/components/TopBar"
import { Icon } from "@/components/olivio/Icon"
import { FilterChips, Pill, SearchField, Segmented, Surface } from "@/components/olivio/ui"
import { invoiceNumberLabel, invoiceState, invoiceStateLabel, isThisMonth, money } from "@/lib/invoice-view"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { InvoiceView } from "@/pages/InvoicePage"
import { useJobsStore } from "@/lib/jobs-store"
import { localTodayIso, periodLabel } from "@/lib/date"
import type { Invoice, Property } from "@/types"

/** "YYYY-MM" for right now - the value a native <input type="month">
 * expects/produces, and what monthValue defaults to on a fresh form. */
function currentMonthValue(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

/** Turns an <input type="month"> value ("2026-08") into the same
 * human-readable label createInvoice/the PDF expect ("August 2026"). */
function monthValueLabel(value: string): string {
  const [y, m] = value.split("-").map(Number)
  if (!y || !m) return value
  return new Date(y, m - 1, 1).toLocaleDateString(locale(), { month: "long", year: "numeric" })
}

// Full date + time, e.g. "Oct 18, 2026, 2:30 PM" - used for sentAt/
// paidAt, which are ISO timestamps (not just a date).
export function formatSentAt(iso: string): string {
  return new Date(iso).toLocaleString(locale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

// scheduledSendAt is a plain "YYYY-MM-DD" string with no time component -
// parsed as a local date (not UTC) to avoid an off-by-one day.
export function formatScheduledDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(locale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

/** What one property's billing currently looks like, derived from its
 * invoice history - used both for the summary stats at the top and the
 * status badge on each customer row. */
export function propertyBillingStatus(invoices: Invoice[]) {
  if (invoices.length === 0) return { label: tr("No invoices yet"), tone: "muted" as const }
  const latest = invoices[0]
  if (latest.scheduledSendAt && !latest.sentAt) {
    return { label: tr("Scheduled {date}", { date: formatScheduledDate(latest.scheduledSendAt) }), tone: "info" as const }
  }
  if (latest.status === "paid") return { label: tr("Paid"), tone: "success" as const }
  return { label: tr("Unpaid"), tone: "destructive" as const }
}

export function SendInvoiceForm({
  property,
  onCancel,
  onCreated,
}: {
  property: Property
  onCancel: () => void
  onCreated: (result: { propertyId: string; invoiceId: string; scheduled: boolean; recurring?: boolean; amount: number }) => void
}) {
  const t = useT()
  const { createInvoice, setRecurringInvoice, business } = useJobsStore()
  const [previewing, setPreviewing] = React.useState(false)
  const [amount, setAmount] = React.useState(
    property.monthlyRate != null ? String(property.monthlyRate) : ""
  )
  // "month" = regular monthly service; "custom" = a one-time job.
  const [periodMode, setPeriodMode] = React.useState<"month" | "custom">("month")
  const [repeat, setRepeat] = React.useState<"once" | "monthly">("once")
  const [monthValue, setMonthValue] = React.useState(currentMonthValue())
  const [customPeriod, setCustomPeriod] = React.useState("")
  const [extras, setExtras] = React.useState<{ description: string; amount: string }[]>([])
  const [notes, setNotes] = React.useState("")
  const [sendWhen, setSendWhen] = React.useState<"now" | "date">("now")
  const [scheduledDate, setScheduledDate] = React.useState(localTodayIso())
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const baseNum = Number(amount)
  const extrasTotal = extras.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  const total = (Number.isFinite(baseNum) ? baseNum : 0) + extrasTotal
  const repeats = periodMode === "month" && repeat === "monthly"
  const startDate = sendWhen === "date" ? scheduledDate : localTodayIso()
  const runDay = Math.min(28, Number(startDate.slice(8, 10)) || 1)

  function updateExtra(i: number, patch: Partial<{ description: string; amount: string }>) {
    setExtras((list) => list.map((e, idx) => (idx === i ? { ...e, ...patch } : e)))
  }

  /** Checks the form; returns what to create, or null after showing the error. */
  function validate() {
    if (!amount.trim() || Number.isNaN(baseNum) || baseNum <= 0) {
      setError(t("Enter a valid amount."))
      return null
    }
    const period = periodMode === "month" ? monthValueLabel(monthValue) : customPeriod.trim()
    if (periodMode === "month" && !monthValue) {
      setError(t("Pick a service month."))
      return null
    }
    if (periodMode === "custom" && !period) {
      setError(t("Describe this invoice, e.g. \"One-time mulch and planting\"."))
      return null
    }
    if (sendWhen === "date" && !scheduledDate) {
      setError(t("Pick a date to send this invoice."))
      return null
    }
    const cleanExtras: { description: string; amount: number }[] = []
    for (const e of extras) {
      if (!e.description.trim() && !e.amount.trim()) continue
      const n = Number(e.amount)
      if (!e.description.trim() || Number.isNaN(n) || n <= 0) {
        setError(t("Each extra charge needs a description and an amount."))
        return null
      }
      cleanExtras.push({ description: e.description.trim(), amount: n })
    }
    const scheduled = sendWhen === "date" && scheduledDate > localTodayIso()
    setError(null)
    return { period, cleanExtras, scheduled }
  }

  async function submit() {
    const v = validate()
    if (!v) {
      setPreviewing(false)
      return
    }
    const { period, cleanExtras, scheduled } = v
    setSubmitting(true)
    try {
      const invoiceId = await createInvoice({
        propertyId: property.id,
        amount: baseNum + cleanExtras.reduce((s, e) => s + e.amount, 0),
        period,
        notes: notes.trim() || undefined,
        extraCharges: cleanExtras.length > 0 ? cleanExtras : undefined,
        scheduledSendAt: scheduled ? scheduledDate : undefined,
      })
      if (repeats) {
        // The first invoice is created now; the daily job makes the rest,
        // on the same day each month. One-time charges don't repeat.
        const d = new Date(`${startDate}T00:00:00`)
        const next = new Date(d.getFullYear(), d.getMonth() + 1, runDay)
        const nextRunOn = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(runDay).padStart(2, "0")}`
        await setRecurringInvoice(property.id, {
          amount: baseNum,
          dayOfMonth: runDay,
          nextRunOn,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        })
      }
      onCreated({
        propertyId: property.id,
        invoiceId,
        scheduled,
        recurring: repeats,
        amount: baseNum + cleanExtras.reduce((sum, e) => sum + e.amount, 0),
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Couldn't create that invoice."))
    } finally {
      setSubmitting(false)
    }
  }

  const choice = (active: boolean) =>
    "flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors " +
    (active ? "border-primary bg-primary/10 text-primary" : "border-input text-muted-foreground")

  return (
    <Card className="gap-3 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{t("Create Invoice -")} {property.customerName}</p>
        <button type="button" onClick={onCancel} aria-label={t("Close")}>
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>
      <div className="flex flex-col gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs">{t("What is this invoice for?")}</Label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPeriodMode("month")} className={choice(periodMode === "month")}>
              {t("Monthly service")}
            </button>
            <button
              type="button"
              onClick={() => {
                setPeriodMode("custom")
                setRepeat("once")
              }}
              className={choice(periodMode === "custom")}
            >
              {t("One-time job")}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{periodMode === "month" ? t("Service amount") : t("Amount")}</Label>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="120"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        {periodMode === "month" ? (
          <>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("Service month")}</Label>
              <Input type="month" value={monthValue} onChange={(e) => setMonthValue(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t("Repeat")}</Label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setRepeat("once")} className={choice(repeat === "once")}>
                  {t("Just this month")}
                </button>
                <button type="button" onClick={() => setRepeat("monthly")} className={choice(repeat === "monthly")}>
                  {t("Every month")}
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            <Label className="text-xs">{t("Description")}</Label>
            <Input
              placeholder={t("One-time mulch and planting")}
              value={customPeriod}
              onChange={(e) => setCustomPeriod(e.target.value)}
            />
          </div>
        )}

        <div className="space-y-2">
          <Label className="text-xs">{t("One-time charges (optional)")}</Label>
          {extras.map((e, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                className="min-w-0 flex-1"
                placeholder={t("Mulch, plants, repair...")}
                value={e.description}
                onChange={(ev) => updateExtra(i, { description: ev.target.value })}
              />
              <Input
                className="w-24 shrink-0"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={e.amount}
                onChange={(ev) => updateExtra(i, { amount: ev.target.value })}
              />
              <button
                type="button"
                aria-label={t("Remove charge")}
                onClick={() => setExtras((list) => list.filter((_, idx) => idx !== i))}
              >
                <X className="size-4 text-muted-foreground" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setExtras((list) => [...list, { description: "", amount: "" }])}
            className="inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-primary"
          >
            <Icon name="add" className="text-[18px]" /> {t("Add a one-time charge")}
          </button>
          {repeats && extras.length > 0 && (
            <p className="text-xs text-muted-foreground">{t("One-time charges are only on this first invoice.")}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{t("Notes (optional - shown on the PDF)")}</Label>
          <Input
            placeholder={t("Extra mulch, fertilizer, plant replacement, etc.")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">{repeats ? t("First invoice") : t("Send")}</Label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSendWhen("now")} className={choice(sendWhen === "now")}>
              {t("Now")}
            </button>
            <button type="button" onClick={() => setSendWhen("date")} className={choice(sendWhen === "date")}>
              {t("On a date")}
            </button>
          </div>
          {sendWhen === "date" && (
            <Input type="date" min={localTodayIso()} value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
          )}
          {repeats && (
            <p className="text-xs text-muted-foreground">
              {t("Then a new invoice goes out automatically on day {n} of every month. You can stop it any time.", { n: runDay })}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="text-sm font-semibold">{t("Total")}</span>
          <span className="font-display text-lg font-bold tabular">{money(total)}</span>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button
          type="button"
          disabled={submitting}
          onClick={() => {
            if (validate()) setPreviewing(true)
          }}
        >
          {t("Preview invoice")}
        </Button>
      </div>
      {previewing && (
        <div className="fixed inset-0 z-50 flex flex-col bg-background">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-display text-[17px] font-semibold">{t("Invoice preview")}</p>
            <button type="button" aria-label={t("Close")} onClick={() => setPreviewing(false)}>
              <X className="size-5 text-muted-foreground" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="pointer-events-none">
              <InvoiceView
                preview
                invoice={{
                  id: "preview",
                  businessId: property.businessId,
                  propertyId: property.id,
                  ownerId: property.ownerId ?? null,
                  amount: total,
                  period: periodMode === "month" ? monthValueLabel(monthValue) : customPeriod.trim(),
                  status: "unpaid",
                  createdAt: new Date().toISOString(),
                  scheduledSendAt: sendWhen === "date" ? scheduledDate : undefined,
                  invoiceNumber: business?.nextInvoiceNumber,
                  notes: notes.trim() || undefined,
                  extraCharges: extras
                    .filter((e) => e.description.trim() && Number(e.amount) > 0)
                    .map((e) => ({ description: e.description.trim(), amount: Number(e.amount) })),
                  snapCustomerName: property.customerName,
                  snapAddress: property.address,
                  snapBusinessName: business?.name,
                  snapBusinessPhone: business?.phone,
                  snapBusinessLogoUrl: business?.logoUrl,
                  snapVenmoUsername: business?.venmoUsername,
                  snapZelleContact: business?.zelleContact,
                }}
              />
            </div>
            {!business?.venmoUsername && !business?.zelleContact && (
              <p className="mx-4 mb-4 rounded-lg border border-border bg-secondary p-3 text-sm">
                {t("Add your Venmo and Zelle in Profile so customers can pay from the invoice.")}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2 border-t border-border bg-card p-4">
            {error && <p className="text-sm text-destructive">{error}</p>}
            <p className="text-center text-xs text-muted-foreground">
              {property.email || property.phone
                ? t("Sends to the customer by email{text}.", { text: property.phone ? t(" and lets you text it") : "" })
                : t("This customer has no email or phone on file.")}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setPreviewing(false)}>
                {t("Edit")}
              </Button>
              <Button type="button" className="flex-1" disabled={submitting} onClick={submit}>
                {submitting
                  ? t("Working...")
                  : repeats
                    ? t("Start monthly invoices")
                    : sendWhen === "date"
                      ? t("Schedule invoice")
                      : t("Create & send")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  )
}

export function EditInvoiceForm({
  invoice,
  onCancel,
  onSaved,
}: {
  invoice: Invoice
  onCancel: () => void
  onSaved: () => void
}) {
  const t = useT()
  const { updateInvoice } = useJobsStore()
  // "Service month" periods are always produced by monthValueLabel, e.g.
  // "August 2026" - matching that shape is how we tell a month-mode
  // invoice apart from a custom/one-time one when re-opening it to edit,
  // since nothing on the Invoice itself records which mode created it.
  const isMonthPeriod = /^[A-Za-z]+ \d{4}$/.test(invoice.period)
  const [periodMode, setPeriodMode] = React.useState<"month" | "custom">(
    isMonthPeriod ? "month" : "custom"
  )
  const [monthValue, setMonthValue] = React.useState(currentMonthValue())
  const [customPeriod, setCustomPeriod] = React.useState(isMonthPeriod ? "" : invoice.period)
  const [amount, setAmount] = React.useState(String(invoice.amount))
  const [notes, setNotes] = React.useState(invoice.notes ?? "")
  const pendingSend = Boolean(invoice.scheduledSendAt && !invoice.sentAt)
  const [scheduledDate, setScheduledDate] = React.useState(invoice.scheduledSendAt ?? localTodayIso())
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function submit() {
    const numericAmount = Number(amount)
    if (!amount.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
      setError(t("Enter a valid amount."))
      return
    }
    const period = periodMode === "month" ? monthValueLabel(monthValue) : customPeriod.trim()
    if (periodMode === "custom" && !period) {
      setError(t("Describe this invoice, e.g. \"One-time mulch and planting\"."))
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      await updateInvoice(invoice.id, {
        amount: numericAmount,
        period,
        notes: notes.trim() || undefined,
        scheduledSendAt: pendingSend ? scheduledDate : invoice.scheduledSendAt,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Couldn't save those changes."))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card className="gap-3 border-primary/30 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">
          {t("Edit Invoice")}{invoice.invoiceNumber != null ? ` #${invoice.invoiceNumber}` : ""}
        </p>
        <button type="button" onClick={onCancel} aria-label={t("Close")}>
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>
      {!pendingSend && (
        <p className="rounded-md bg-warning/10 px-2.5 py-1.5 text-xs text-warning-foreground">
          {t("This invoice was already sent to the customer - they may still have the old amount/PDF. Consider letting them know separately.")}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">{t("Amount")}</Label>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{t("Billing period")}</Label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPeriodMode("month")}
              className={
                "flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors " +
                (periodMode === "month"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-input text-muted-foreground")
              }
            >
              {t("Service month")}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode("custom")}
              className={
                "flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors " +
                (periodMode === "custom"
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-input text-muted-foreground")
              }
            >
              {t("Custom / one-time")}
            </button>
          </div>
          {periodMode === "month" ? (
            <Input type="month" value={monthValue} onChange={(e) => setMonthValue(e.target.value)} />
          ) : (
            <Input
              placeholder={t("One-time mulch and planting")}
              value={customPeriod}
              onChange={(e) => setCustomPeriod(e.target.value)}
            />
          )}
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{t("Notes (optional - shown on the PDF)")}</Label>
          <Input
            placeholder={t("Extra mulch, fertilizer, plant replacement, etc.")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        {pendingSend && (
          <div className="space-y-1.5">
            <Label className="text-xs">{t("Scheduled send date")}</Label>
            <Input
              type="date"
              min={localTodayIso()}
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
            />
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="button" disabled={submitting} onClick={submit}>
          {submitting ? t("Saving...") : t("Save Changes")}
        </Button>
      </div>
    </Card>
  )
}

type BillingView = "customers" | "invoices"
type InvoiceFilter = "all" | "unpaid" | "paid" | "scheduled"

export function BillingPage() {
  const t = useT()
  const { properties, invoices, getProperty } = useJobsStore()
  const [view, setView] = React.useState<BillingView>("customers")
  const [filter, setFilter] = React.useState<InvoiceFilter>("all")
  const [search, setSearch] = React.useState("")

  const invoicesByProperty = React.useMemo(() => {
    const map = new Map<string, Invoice[]>()
    for (const inv of invoices) {
      const list = map.get(inv.propertyId) ?? []
      list.push(inv)
      map.set(inv.propertyId, list)
    }
    return map
  }, [invoices])

  const collectedThisMonth = invoices
    .filter((i) => i.status === "paid" && isThisMonth(i.paidAt))
    .reduce((sum, i) => sum + i.amount, 0)
  const unpaid = invoices.filter((i) => invoiceState(i) === "unpaid")
  const outstanding = unpaid.reduce((sum, i) => sum + i.amount, 0)
  const scheduledCount = invoices.filter((i) => invoiceState(i) === "scheduled").length
  const recurringCustomers = properties.filter((p) => (p.monthlyRate ?? 0) > 0)
  const recurringMonthly = recurringCustomers.reduce((sum, p) => sum + (p.monthlyRate ?? 0), 0)

  const shownInvoices = React.useMemo(
    () =>
      invoices
        .slice()
        .sort((a, b) => (b.invoiceNumber ?? 0) - (a.invoiceNumber ?? 0) || b.createdAt.localeCompare(a.createdAt))
        .filter((i) => filter === "all" || invoiceState(i) === filter),
    [invoices, filter]
  )

  const visibleProperties = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return [...properties]
      .filter((p) => !q || p.customerName.toLowerCase().includes(q))
      .sort((a, b) => a.customerName.localeCompare(b.customerName))
  }, [properties, search])

  return (
    <div className="flex min-h-full flex-col bg-background pb-6">
      <TopBar title={t("Billing")} />

      <div className="flex flex-col gap-4 px-4 pt-2 pb-4">
        <Surface className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[13px] leading-[18px] text-muted-foreground">{t("Collected this month")}</span>
            <h1 className="font-display text-[28px] leading-[34px] font-bold tracking-tight text-primary tabular">
              {money(collectedThisMonth)}
            </h1>
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-border pt-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{t("Outstanding")}</span>
              <span className="font-display text-[17px] leading-[22px] font-semibold tabular">{money(outstanding)}</span>
              <span className="text-xs text-muted-foreground tabular">
                {t("{n} unpaid", { n: unpaid.length })}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">{t("Recurring monthly")}</span>
              <span className="font-display text-[17px] leading-[22px] font-semibold tabular">{money(recurringMonthly)}</span>
              <span className="text-xs text-muted-foreground tabular">
                {t("{n} active customers", { n: recurringCustomers.length })}
              </span>
            </div>
          </div>
        </Surface>

        {scheduledCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setView("invoices")
              setFilter("scheduled")
            }}
            className="flex w-full items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:bg-secondary/40"
          >
            <span className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-container text-on-warning-container">
                <Icon name="schedule_send" className="text-[20px]" />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] leading-5 font-semibold">
                  {t("{n} scheduled to send", { n: scheduledCount })}
                </span>
                <span className="text-sm text-muted-foreground">{t("They email automatically on their date")}</span>
              </span>
            </span>
            <Icon name="chevron_right" className="text-[20px] text-muted-foreground" />
          </button>
        )}

        <Segmented
          label={t("Billing view")}
          value={view}
          onChange={setView}
          options={[
            { id: "customers", label: t("Customers") },
            { id: "invoices", label: t("All Invoices") },
          ]}
        />

        {view === "invoices" ? (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[17px] leading-[22px] font-semibold">{t("Recent Invoices")}</h2>
              <span className="text-[13px] text-muted-foreground tabular">
                {t("{n} shown", { n: shownInvoices.length })}
              </span>
            </div>
            <FilterChips
              label={t("Invoice filter")}
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: t("All") },
                { id: "unpaid", label: t("Unpaid") },
                { id: "paid", label: t("Paid") },
                { id: "scheduled", label: t("Scheduled") },
              ]}
            />
            <div className="flex flex-col gap-2">
              {shownInvoices.map((inv) => {
                const state = invoiceState(inv)
                const name = inv.snapCustomerName ?? getProperty(inv.propertyId)?.customerName ?? ""
                return (
                  <Link
                    key={inv.id}
                    to={`/billing/invoices/${inv.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-secondary/30"
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] leading-5 font-semibold">{name}</span>
                        <span className="font-mono text-[13px] text-muted-foreground">{invoiceNumberLabel(inv)}</span>
                      </div>
                      <span className="truncate text-sm text-muted-foreground">{periodLabel(inv.period)}</span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-display text-[15px] leading-5 font-semibold tabular">{money(inv.amount)}</span>
                      <Pill tone={state === "paid" ? "sage" : state === "scheduled" ? "neutral" : "info"}>
                        {invoiceStateLabel(state)}
                      </Pill>
                    </div>
                  </Link>
                )
              })}
              {shownInvoices.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-6 text-center">
                  <Icon name="receipt_long" className="text-[28px] text-muted-foreground" />
                  <p className="text-[15px] font-semibold">{t("No invoices here yet")}</p>
                  <p className="text-sm text-muted-foreground">
                    {t("Open a customer under Customers and tap Send Invoice to bill them.")}
                  </p>
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="flex flex-col gap-3">
            {properties.length > 0 && (
              <SearchField value={search} onChange={setSearch} placeholder={t("Search customers")} />
            )}
            <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4">
              {visibleProperties.map((property) => {
                const list = (invoicesByProperty.get(property.id) ?? [])
                  .slice()
                  .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
                const status = propertyBillingStatus(list)
                const owed = list
                  .filter((i) => invoiceState(i) === "unpaid")
                  .reduce((sum, i) => sum + i.amount, 0)
                return (
                  <Link
                    key={property.id}
                    to={`/billing/customers/${property.id}`}
                    className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-secondary/30"
                  >
                    <span className="font-display flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary">
                      {property.customerName
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display truncate text-[15px] font-semibold">{property.customerName}</p>
                      <p className="text-sm text-muted-foreground">
                        {property.monthlyRate != null
                          ? t("{amount} / month", { amount: money(property.monthlyRate) })
                          : t("No monthly rate set")}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {owed > 0 && (
                        <span className="font-display text-[15px] font-semibold text-destructive tabular">
                          {money(owed)}
                        </span>
                      )}
                      <Pill
                        tone={
                          status.tone === "success"
                            ? "sage"
                            : status.tone === "destructive"
                              ? "error"
                              : status.tone === "info"
                                ? "info"
                                : "neutral"
                        }
                      >
                        {status.label}
                      </Pill>
                    </div>
                  </Link>
                )
              })}
              {visibleProperties.length === 0 && properties.length > 0 && (
                <p className="py-6 text-center text-sm text-muted-foreground lg:col-span-2">
                  {t("No customers match \"{q}\".", { q: search })}
                </p>
              )}
              {properties.length === 0 && (
                <p className="flex flex-col items-center gap-1 py-10 text-center text-sm text-muted-foreground lg:col-span-2">
                  <FileText className="mb-1 size-6" />
                  {t("Add a customer first, then come back here to bill them.")}
                </p>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
