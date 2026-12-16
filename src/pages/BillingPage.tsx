import { useT, locale, tr } from "@/lib/i18n"
import * as React from "react"
import { Link } from "react-router-dom"
import {
  Calendar,
  CalendarX,
  ChevronDown,
  ChevronUp,
  FileText,
  Pencil,
  Printer,
  Send,
  Trash2,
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
import { useJobsStore } from "@/lib/jobs-store"
import { localTodayIso } from "@/lib/date"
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
function formatSentAt(iso: string): string {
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
function formatScheduledDate(ymd: string): string {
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
function propertyBillingStatus(invoices: Invoice[]) {
  if (invoices.length === 0) return { label: tr("No invoices yet"), tone: "muted" as const }
  const latest = invoices[0]
  if (latest.scheduledSendAt && !latest.sentAt) {
    return { label: tr("Scheduled {date}", { date: latest.scheduledSendAt }), tone: "info" as const }
  }
  if (latest.status === "paid") return { label: tr("Paid"), tone: "success" as const }
  return { label: tr("Unpaid"), tone: "destructive" as const }
}

function SendInvoiceForm({
  property,
  onCancel,
  onCreated,
}: {
  property: Property
  onCancel: () => void
  onCreated: (result: { propertyId: string; invoiceId: string; scheduled: boolean }) => void
}) {
  const t = useT()
  const { createInvoice } = useJobsStore()
  const [amount, setAmount] = React.useState(
    property.monthlyRate != null ? String(property.monthlyRate) : ""
  )
  const [periodMode, setPeriodMode] = React.useState<"month" | "custom">("month")
  const [monthValue, setMonthValue] = React.useState(currentMonthValue())
  const [customPeriod, setCustomPeriod] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [scheduledDate, setScheduledDate] = React.useState(localTodayIso())
  // Which action is in flight, if any - drives the per-button "Sending..."
  // / "Scheduling..." label and disables both buttons while either is
  // submitting, without needing a separate boolean per button.
  const [submitting, setSubmitting] = React.useState<"now" | "scheduled" | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  async function submit(scheduled: boolean) {
    const numericAmount = Number(amount)
    if (!amount.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
      setError(t("Enter a valid amount."))
      return
    }
    const period = periodMode === "month" ? monthValueLabel(monthValue) : customPeriod.trim()
    if (periodMode === "month" && !monthValue) {
      setError(t("Pick a service month."))
      return
    }
    if (periodMode === "custom" && !period) {
      setError(t("Describe this invoice, e.g. \"One-time mulch and planting\"."))
      return
    }
    if (scheduled && !scheduledDate) {
      setError(t("Pick a date to send this invoice."))
      return
    }
    setError(null)
    setSubmitting(scheduled ? "scheduled" : "now")
    try {
      const invoiceId = await createInvoice({
        propertyId: property.id,
        amount: numericAmount,
        period,
        notes: notes.trim() || undefined,
        scheduledSendAt: scheduled ? scheduledDate : undefined,
      })
      onCreated({ propertyId: property.id, invoiceId, scheduled })
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Couldn't create that invoice."))
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <Card className="gap-3 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">{t("Send Invoice -")} {property.customerName}</p>
        <button type="button" onClick={onCancel} aria-label={t("Close")}>
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>
      <div className="flex flex-col gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">{t("Amount")}</Label>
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
            <Input
              type="month"
              value={monthValue}
              onChange={(e) => setMonthValue(e.target.value)}
            />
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
        <div className="space-y-1.5">
          <Label className="text-xs">
            {t("Schedule date (only used if you tap \"Schedule\" below)")}
          </Label>
          <Input
            type="date"
            min={localTodayIso()}
            value={scheduledDate}
            onChange={(e) => setScheduledDate(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={submitting !== null}
            onClick={() => submit(false)}
            className="flex-1"
          >
            {submitting === "now" ? t("Sending...") : t("Send Now")}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={submitting !== null}
            onClick={() => submit(true)}
            className="flex-1"
          >
            {submitting === "scheduled" ? t("Scheduling...") : "Schedule"}
          </Button>
        </div>
      </div>
    </Card>
  )
}

function EditInvoiceForm({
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

function CustomerBillingRow({
  property,
  invoices,
  onInvoiceCreated,
}: {
  property: Property
  invoices: Invoice[]
  onInvoiceCreated: (result: { propertyId: string; invoiceId: string; scheduled: boolean }) => void
}) {
  const t = useT()
  const { markInvoicePaid, deleteInvoice } = useJobsStore()
  const [open, setOpen] = React.useState(false)
  const [showInvoiceForm, setShowInvoiceForm] = React.useState(false)
  const [editingInvoiceId, setEditingInvoiceId] = React.useState<string | null>(null)
  const sorted = React.useMemo(
    () => invoices.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [invoices]
  )
  const status = propertyBillingStatus(sorted)
  // Excludes invoices that are scheduled for a future send date but
  // haven't actually gone out yet - the customer doesn't know about
  // those, so they shouldn't count as money owed yet.
  const unpaidTotal = sorted
    .filter((i) => i.status !== "paid" && !(i.scheduledSendAt && !i.sentAt))
    .reduce((sum, i) => sum + i.amount, 0)

  return (
    <Card className="gap-2 p-4">
      <button
        type="button"
        className="flex w-full items-start justify-between text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <div>
          <p className="font-bold">{property.customerName}</p>
          <p className="text-xs text-muted-foreground">
            {property.monthlyRate != null
              ? t("{amount} / month", { amount: money(property.monthlyRate) })
              : t("No monthly rate set")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={
              "rounded-full px-2 py-1 text-xs font-medium " +
              (status.tone === "success"
                ? "bg-success/10 text-success"
                : status.tone === "destructive"
                  ? "bg-destructive/10 text-destructive"
                  : status.tone === "info"
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground")
            }
          >
            {status.label}
          </span>
          {open ? (
            <ChevronUp className="size-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="size-4 text-muted-foreground" />
          )}
        </div>
      </button>

      {unpaidTotal > 0 && (
        <p className="text-xs text-muted-foreground">{money(unpaidTotal)} {t("outstanding")}</p>
      )}

      {showInvoiceForm ? (
        <SendInvoiceForm
          property={property}
          onCancel={() => setShowInvoiceForm(false)}
          onCreated={(result) => {
            setShowInvoiceForm(false)
            setOpen(true)
            onInvoiceCreated(result)
          }}
        />
      ) : (
        <Button variant="outline" size="sm" onClick={() => setShowInvoiceForm(true)}>
          <Send className="size-3.5" /> {t("Send Invoice")}
        </Button>
      )}

      {open && (
        <div className="flex flex-col gap-1.5 pt-1">
          {sorted.length === 0 && (
            <p className="py-2 text-xs text-muted-foreground">{t("No invoices sent to this customer yet.")}</p>
          )}
          {sorted.map((inv) => {
            const pendingSend = Boolean(inv.scheduledSendAt && !inv.sentAt)
            if (editingInvoiceId === inv.id) {
              return (
                <EditInvoiceForm
                  key={inv.id}
                  invoice={inv}
                  onCancel={() => setEditingInvoiceId(null)}
                  onSaved={() => setEditingInvoiceId(null)}
                />
              )
            }
            return (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2.5 text-xs"
              >
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-semibold">
                    {inv.invoiceNumber != null ? t("Invoice #{n}", { n: inv.invoiceNumber }) : t("Invoice")}
                    {" · "}
                    {inv.period} · {money(inv.amount)}
                  </p>
                  <p
                    className={
                      "flex items-center gap-1 " +
                      (pendingSend
                        ? "text-primary"
                        : inv.status === "paid"
                          ? "text-success"
                          : "text-muted-foreground")
                    }
                  >
                    {pendingSend ? (
                      <>
                        <Calendar className="size-3" /> {t("Scheduled to send")}{" "}
                        {formatScheduledDate(inv.scheduledSendAt!)} {t("as a PDF")}
                      </>
                    ) : inv.status === "paid" ? (
                      t("Marked as paid")
                    ) : (
                      t("Sent · not yet paid")
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    {pendingSend
                      ? inv.sentByName
                        ? t("Set up by {name}", { name: inv.sentByName })
                        : t("Set up automatically")
                      : inv.sentAt
                        ? (inv.sentByName ? t("Sent {when} by {name}", { when: formatSentAt(inv.sentAt), name: inv.sentByName }) : t("Sent {when} automatically", { when: formatSentAt(inv.sentAt) }))
                        : t("Not sent yet")}
                  </p>
                  {inv.status === "paid" && inv.paidAt && (
                    <p className="text-success">{t("Paid")} {formatSentAt(inv.paidAt)}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => window.open(`/invoice/${inv.id}`, "_blank")}
                    aria-label={t("Print invoice")}
                    title={t("Print invoice")}
                  >
                    <Printer className="size-3.5" />
                  </Button>
                  {inv.status !== "paid" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingInvoiceId(inv.id)}
                      aria-label={t("Edit invoice")}
                      title={t("Edit invoice")}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                  )}
                  {!pendingSend && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      aria-label={t("Delete invoice")}
                      title={t("Delete invoice")}
                      onClick={() => {
                        const warning =
                          inv.status === "paid"
                            ? t("Permanently delete invoice #{n}? It's marked paid, so deleting it will also reduce your reported revenue totals. This can't be undone.", { n: inv.invoiceNumber ?? "" })
                            : t("Permanently delete invoice #{n}? This can't be undone.", { n: inv.invoiceNumber ?? "" })
                        if (window.confirm(warning)) {
                          deleteInvoice(inv.id)
                        }
                      }}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                  {pendingSend && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        if (
                          window.confirm(
                            t("Cancel this scheduled invoice? It hasn't been sent yet, so canceling removes it completely.")
                          )
                        ) {
                          deleteInvoice(inv.id)
                        }
                      }}
                      aria-label={t("Cancel scheduled invoice")}
                      title={t("Cancel scheduled invoice")}
                    >
                      <CalendarX className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => markInvoicePaid(inv.id, inv.status !== "paid")}
                  >
                    {t("Mark")} {inv.status === "paid" ? t("Unpaid") : t("Paid")}
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Card>
  )
}

type BillingView = "invoices" | "customers"
type InvoiceFilter = "all" | "unpaid" | "paid" | "scheduled"

export function BillingPage() {
  const t = useT()
  const { properties, invoices, getProperty } = useJobsStore()
  const [view, setView] = React.useState<BillingView>("invoices")
  const [filter, setFilter] = React.useState<InvoiceFilter>("all")
  const [search, setSearch] = React.useState("")
  const [note, setNote] = React.useState<string | null>(null)

  function handleInvoiceCreated({ scheduled }: { propertyId: string; invoiceId: string; scheduled: boolean }) {
    setNote(
      scheduled
        ? t("Invoice created - it'll email as a PDF automatically on the date you chose.")
        : t("Invoice created and emailed as a PDF.")
    )
  }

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

  const linkCls =
    "flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-secondary/40"

  return (
    <div className="flex min-h-full flex-col bg-background pb-6">
      <TopBar title={t("Business")} />

      <div className="flex flex-col gap-4 px-4 pt-2 pb-4">
        <div className="flex flex-wrap gap-2">
          <Link to="/team" className={linkCls}>
            <Icon name="groups" className="text-[20px]" /> {t("Team")}
          </Link>
          <Link to="/profile" className={linkCls}>
            <Icon name="settings" className="text-[20px]" /> {t("Settings")}
          </Link>
          <Link to="/referrals" className={linkCls}>
            <Icon name="person_add" className="text-[20px]" /> {t("Referrals")}
          </Link>
        </div>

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

        {note && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground">
            <Icon name="check_circle" filled className="text-[18px]" /> {note}
          </div>
        )}

        <Segmented
          label={t("Billing view")}
          value={view}
          onChange={setView}
          options={[
            { id: "invoices", label: t("Invoices") },
            { id: "customers", label: t("Customers") },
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
                      <span className="truncate text-sm text-muted-foreground">{inv.period}</span>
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
                    {t("Open the Customers tab and tap Send Invoice to bill someone.")}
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
              {visibleProperties.map((property) => (
                <CustomerBillingRow
                  key={property.id}
                  property={property}
                  invoices={invoicesByProperty.get(property.id) ?? []}
                  onInvoiceCreated={handleInvoiceCreated}
                />
              ))}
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
