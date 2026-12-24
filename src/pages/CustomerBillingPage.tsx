import { periodLabel } from "@/lib/date"
import * as React from "react"
import { Link, useParams } from "react-router-dom"
import { useT, locale } from "@/lib/i18n"
import { TopBar } from "@/components/TopBar"
import { Icon } from "@/components/olivio/Icon"
import { Pill, PillButton, Surface } from "@/components/olivio/ui"
import { EditInvoiceForm, SendInvoiceForm } from "@/pages/BillingPage"
import { invoiceNumberLabel, invoiceState, invoiceStateLabel, money } from "@/lib/invoice-view"
import { useJobsStore } from "@/lib/jobs-store"
import { invoiceTextMessage, smsLink } from "@/lib/invite"

// Billing for one customer: what they owe, what they've paid, and every
// invoice with a way to send a new one. Reached from the Billing tab.
export function CustomerBillingPage() {
  const t = useT()
  const { id } = useParams()
  const { getProperty, invoices, setRecurringInvoice, business } = useJobsStore()
  const property = id ? getProperty(id) : undefined
  const [showSend, setShowSend] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [note, setNote] = React.useState<string | null>(null)
  const [lastInvoice, setLastInvoice] = React.useState<{ id: string; amount: number } | null>(null)

  const list = React.useMemo(
    () =>
      invoices
        .filter((i) => i.propertyId === id)
        .sort((a, b) => (b.invoiceNumber ?? 0) - (a.invoiceNumber ?? 0) || b.createdAt.localeCompare(a.createdAt)),
    [invoices, id]
  )

  if (!property) {
    return (
      <div className="flex min-h-full flex-col bg-background">
        <TopBar title={t("Billing")} showBack backTo="/billing" />
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t("Customer not found.")}</p>
      </div>
    )
  }

  const owed = list.filter((i) => invoiceState(i) === "unpaid").reduce((sum, i) => sum + i.amount, 0)
  const paidTotal = list.filter((i) => i.status === "paid").reduce((sum, i) => sum + i.amount, 0)
  const scheduled = list.filter((i) => invoiceState(i) === "scheduled").length
  const initials = property.customerName
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase()

  return (
    <div className="flex min-h-full flex-col bg-background pb-6">
      <TopBar title={t("Billing")} showBack backTo="/billing" />
      <div className="flex flex-col gap-4 px-4 py-4">
        <Surface className="flex flex-col gap-4 p-5">
          <div className="flex items-center gap-4">
            <span className="font-display flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-semibold text-primary">
              {initials}
            </span>
            <div className="min-w-0">
              <h2 className="font-display truncate text-xl font-semibold">{property.customerName}</h2>
              <p className="truncate text-sm text-muted-foreground">{property.address}</p>
              <p className="text-sm text-muted-foreground">
                {property.monthlyRate != null
                  ? t("{amount} / month", { amount: money(property.monthlyRate) })
                  : t("No monthly rate set")}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <PillButton icon="send" onClick={() => setShowSend(true)}>
              {t("Create Invoice")}
            </PillButton>
            <Link
              to={`/customers/${property.id}`}
              className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-primary"
            >
              <Icon name="person" className="text-[18px]" /> {t("Customer")}
            </Link>
          </div>
        </Surface>

        <div className="grid grid-cols-2 gap-3">
          <Surface className="p-4">
            <p className="text-xs text-muted-foreground">{t("Outstanding")}</p>
            <p className={"font-display mt-1 text-[22px] leading-7 font-bold tabular " + (owed > 0 ? "text-destructive" : "")}>
              {money(owed)}
            </p>
          </Surface>
          <Surface className="p-4">
            <p className="text-xs text-muted-foreground">{t("Lifetime paid")}</p>
            <p className="font-display mt-1 text-[22px] leading-7 font-bold text-primary tabular">{money(paidTotal)}</p>
          </Surface>
        </div>

        {property.recurringInvoice && (
          <Surface className="flex items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                <Icon name="autorenew" className="text-[20px]" />
              </span>
              <div>
                <p className="text-[15px] font-semibold">
                  {t("{amount} every month", { amount: money(property.recurringInvoice.amount) })}
                </p>
                <p className="text-sm text-muted-foreground">
                  {t("Next invoice {date}", {
                    date: new Date(`${property.recurringInvoice.nextRunOn}T00:00:00`).toLocaleDateString(locale(), {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    }),
                  })}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="text-[13px] font-semibold text-destructive"
              onClick={() => {
                if (window.confirm(t("Stop the monthly invoices for this customer? Invoices already created stay as they are."))) {
                  void setRecurringInvoice(property.id, null)
                }
              }}
            >
              {t("Stop")}
            </button>
          </Surface>
        )}

        {note && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground">
            <Icon name="check_circle" filled className="text-[18px]" /> {note}
          </div>
        )}

        {lastInvoice && property.phone && (
          <a
            href={smsLink(
              property.phone,
              invoiceTextMessage(
                property.language ?? "en",
                property.customerName,
                business?.name ?? "",
                money(lastInvoice.amount),
                `${window.location.origin}/invoice/${lastInvoice.id}`
              )
            )}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-primary"
          >
            <Icon name="send" className="text-[18px]" /> {t("Text this invoice to {name}", { name: property.customerName })}
          </a>
        )}

        {showSend && (
          <SendInvoiceForm
            property={property}
            onCancel={() => setShowSend(false)}
            onCreated={({ scheduled: wasScheduled, recurring, invoiceId, amount }) => {
              setShowSend(false)
              setLastInvoice({ id: invoiceId, amount })
              setNote(
                recurring
                  ? t("Monthly invoices are on. The first one is created.")
                  : wasScheduled
                  ? t("Invoice created - it'll email as a PDF automatically on the date you chose.")
                  : t("Invoice created and emailed as a PDF.")
              )
            }}
          />
        )}

        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-xl font-semibold">{t("Invoices")}</h3>
            {scheduled > 0 && <Pill tone="neutral">{t("{n} scheduled to send", { n: scheduled })}</Pill>}
          </div>
          {list.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-6 text-center">
              <Icon name="receipt_long" className="text-[28px] text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{t("No invoices sent to this customer yet.")}</p>
            </div>
          )}
          {list.map((inv) => {
            const state = invoiceState(inv)
            if (editingId === inv.id) {
              return (
                <EditInvoiceForm
                  key={inv.id}
                  invoice={inv}
                  onCancel={() => setEditingId(null)}
                  onSaved={() => setEditingId(null)}
                />
              )
            }
            return (
              <div key={inv.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                <Link to={`/billing/invoices/${inv.id}`} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-display text-[15px] font-semibold">{periodLabel(inv.period)}</p>
                    <p className="font-mono text-xs text-muted-foreground">{invoiceNumberLabel(inv)}</p>
                    <p className="text-sm text-muted-foreground">
                      {state === "paid" && inv.paidAt
                        ? `${t("Paid")} ${new Date(inv.paidAt).toLocaleDateString(locale(), { month: "short", day: "numeric" })}`
                        : state === "scheduled"
                          ? t("Emails automatically on {date}", { date: inv.scheduledSendAt ?? "" })
                          : t("Sent \u00b7 not yet paid")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="font-display text-[17px] font-bold tabular">{money(inv.amount)}</span>
                    <Pill tone={state === "paid" ? "sage" : state === "scheduled" ? "neutral" : "info"}>
                      {invoiceStateLabel(state)}
                    </Pill>
                  </div>
                </Link>
                {state !== "paid" && (
                  <div className="flex gap-2 border-t border-border pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(inv.id)}
                      className="inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-primary"
                    >
                      <Icon name="edit" className="text-[16px]" /> {t("Edit invoice")}
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}
