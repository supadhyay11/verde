import { periodLabel } from "@/lib/date"
import { locale, useT } from "@/lib/i18n"
import * as React from "react"
import { useNavigate, useParams } from "react-router-dom"
import { TopBar } from "@/components/TopBar"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Surface } from "@/components/olivio/ui"
import { doc, updateDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { InvoiceView } from "@/pages/InvoicePage"
import { useJobsStore } from "@/lib/jobs-store"
import { invoiceNumberLabel, invoiceState, invoiceStateLabel, money } from "@/lib/invoice-view"
import { invoiceTextMessage, smsLink } from "@/lib/invite"

function addDays15(day: string): string {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + 15)).toISOString().slice(0, 10)
}

/** One invoice, Olivio-style: who/what, balance, line items, and the actions a
 * gardener needs (mark paid by Zelle/Venmo/cash, share the link, delete). */
export function InvoiceDetailPage() {
  const t = useT()
  const { id } = useParams()
  const navigate = useNavigate()
  const { invoices, getProperty, markInvoicePaid, deleteInvoice, business } = useJobsStore()
  const invoice = invoices.find((i) => i.id === id)
  const [busy, setBusy] = React.useState(false)
  const [message] = React.useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const [previewing, setPreviewing] = React.useState(false)

  // The customer's invoice page reads Venmo/Zelle from the invoice itself (it
  // can't see your Profile). So an unpaid invoice made before those were set,
  // or changed since, is brought up to date with the Profile settings here.
  const venmo = business?.venmoUsername ?? ""
  const zelle = business?.zelleContact ?? ""
  React.useEffect(() => {
    if (!invoice || invoice.status === "paid") return
    if (!venmo && !zelle) return
    if ((invoice.snapVenmoUsername ?? "") === venmo && (invoice.snapZelleContact ?? "") === zelle) return
    void updateDoc(doc(db, "invoices", invoice.id), {
      snapVenmoUsername: venmo || null,
      snapZelleContact: zelle || null,
    }).catch(() => {})
  }, [invoice, venmo, zelle])

  if (!invoice) {
    return (
      <div className="flex min-h-full flex-col bg-background">
        <TopBar title={t("Invoice")} showBack backTo="/billing" />
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t("Invoice not found.")}</p>
      </div>
    )
  }

  const property = getProperty(invoice.propertyId)
  const name = invoice.snapCustomerName ?? property?.customerName ?? ""
  const state = invoiceState(invoice)
  const link = `${window.location.origin}/invoice/${invoice.id}`

  async function togglePaid() {
    if (!invoice) return
    setBusy(true)
    try {
      await markInvoicePaid(invoice.id, invoice.status !== "paid")
    } finally {
      setBusy(false)
    }
  }

  // Opens the phone's Messages app with the invoice link ready to send to the customer.
  const textHref = invoice?.snapCustomerPhone
    ? smsLink(
        invoice.snapCustomerPhone,
        invoiceTextMessage(
          invoice.snapLanguage ?? "en",
          invoice.snapCustomerName ?? "",
          invoice.snapBusinessName ?? "",
          money(invoice.amount),
          link
        )
      )
    : null

  async function remove() {
    if (!invoice) return
    setBusy(true)
    try {
      await deleteInvoice(invoice.id)
      navigate("/billing", { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const secondary =
    "flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-primary transition-colors hover:bg-secondary/40 disabled:opacity-60"

  return (
    <div className="flex min-h-full flex-col bg-background pb-8">
      <TopBar title={t("Invoice")} showBack backTo="/billing" />
      <div className="flex flex-col gap-3 px-4 pt-2">
        <Surface className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background text-foreground">
            <Icon name="receipt_long" className="text-[22px]" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <h1 className="font-mono text-[15px] leading-5 font-semibold">
              {t("Invoice")} {invoiceNumberLabel(invoice)}
            </h1>
            <p className="truncate text-sm text-muted-foreground">
              {name} {"·"} {periodLabel(invoice.period)}
            </p>
          </div>
          <Pill tone={state === "paid" ? "sage" : state === "scheduled" ? "neutral" : "info"}>
            {invoiceStateLabel(state)}
          </Pill>
        </Surface>

        <Surface className="flex flex-col gap-1">
          <span className="text-[13px] text-muted-foreground">
            {state === "paid" ? t("Paid in full") : t("Total balance due")}
          </span>
          <p
            className={
              "font-display text-[28px] leading-[34px] font-bold tracking-tight tabular " +
              (state === "paid" ? "text-primary" : "text-foreground")
            }
          >
            {money(invoice.amount)}
          </p>
          {property?.address && <p className="text-sm text-muted-foreground">{property.address}</p>}
          {state !== "paid" && (
            <p className="text-sm font-medium text-foreground">
              {t("Due {date}", {
                date: new Date(
                  `${invoice.dueDate ?? addDays15(invoice.scheduledSendAt ?? invoice.createdAt.slice(0, 10))}T12:00:00`
                ).toLocaleDateString(locale(), { month: "long", day: "numeric", year: "numeric" }),
              })}
            </p>
          )}
          {state === "scheduled" && invoice.scheduledSendAt && (
            <p className="text-sm text-muted-foreground">
              {t("Emails automatically on {date}", { date: invoice.scheduledSendAt })}
            </p>
          )}
        </Surface>

        <Surface className="flex flex-col gap-3">
          <h2 className="font-display text-[17px] leading-[22px] font-semibold">{t("Line items")}</h2>
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1 text-[13px] font-medium text-primary">
              <Icon name="autorenew" className="text-[15px]" /> {t("Service")}
            </span>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[15px] leading-5 font-semibold">{periodLabel(invoice.period)}</p>
                {invoice.notes && <p className="mt-0.5 text-sm text-muted-foreground">{invoice.notes}</p>}
              </div>
              <p className="font-display text-[15px] font-semibold tabular">
                {money(invoice.amount - (invoice.extraCharges ?? []).reduce((a, e) => a + e.amount, 0))}
              </p>
            </div>
          </div>
          {(invoice.extraCharges ?? []).map((e, i) => (
            <div key={i} className="flex flex-col gap-1">
              <span className="flex items-center gap-1 text-[13px] font-medium text-primary">
                <Icon name="add" className="text-[15px]" /> {t("One-time charge")}
              </span>
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] leading-5 font-semibold">{e.description}</p>
                <p className="font-display text-[15px] font-semibold tabular">{money(e.amount)}</p>
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between border-t border-border pt-3">
            <span className="font-display text-[17px] font-semibold">{t("Total")}</span>
            <span className="font-display text-xl font-bold tabular">{money(invoice.amount)}</span>
          </div>
        </Surface>

        <div className="flex gap-2">
          {textHref && (
            <a href={textHref} className={secondary}>
              <Icon name="send" className="text-[20px]" /> {t("Text invoice")}
            </a>
          )}
          <button
            type="button"
            className={secondary}
            onClick={() => setPreviewing(true)}
          >
            <Icon name="visibility" className="text-[20px]" /> {t("Preview")}
          </button>
          <button
            type="button"
            className={secondary}
            disabled={busy || state === "scheduled"}
            onClick={togglePaid}
          >
            <Icon name={state === "paid" ? "refresh" : "payments"} className="text-[20px]" />
            {state === "paid" ? t("Mark unpaid") : t("Record payment")}
          </button>
        </div>

        {state !== "paid" && (
          <p className="px-1 text-center text-xs text-muted-foreground">
            {t("Customers pay you by Zelle, Venmo or cash. Record it here once it arrives.")}
          </p>
        )}

        {message && <p className="px-1 text-center text-sm font-medium text-primary">{message}</p>}

        {previewing && (
          <div className="fixed inset-0 z-50 flex flex-col bg-background">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="font-display text-[17px] font-semibold">{t("Invoice preview")}</p>
              <button type="button" aria-label={t("Close")} onClick={() => setPreviewing(false)}>
                <Icon name="close" className="text-[22px] text-muted-foreground" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <InvoiceView
                preview
                invoice={{
                  ...invoice,
                  snapVenmoUsername: invoice.status === "paid" ? invoice.snapVenmoUsername : venmo || invoice.snapVenmoUsername,
                  snapZelleContact: invoice.status === "paid" ? invoice.snapZelleContact : zelle || invoice.snapZelleContact,
                }}
              />
            </div>
          </div>
        )}

        {state !== "paid" &&
          (confirmDelete ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-error-container p-3">
              <span className="text-sm font-medium text-on-error-container">{t("Delete this invoice?")}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-10 rounded-full px-3 text-sm font-medium">
                  {t("Cancel")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={remove}
                  className="min-h-10 rounded-full bg-destructive px-4 text-sm font-semibold text-destructive-foreground"
                >
                  {t("Delete")}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mx-auto min-h-10 text-sm font-medium text-destructive"
            >
              {t("Delete invoice")}
            </button>
          ))}
      </div>
    </div>
  )
}
