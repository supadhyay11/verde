import { formatPhone } from "@/lib/display"
import { BackButton } from "@/components/BackButton"
import { LanguageToggle, useI18n, useT, locale } from "@/lib/i18n"
import { VerdeMark } from "@/components/VerdeMark"
import * as React from "react"
import { useParams } from "react-router-dom"
import { doc, getDoc } from "firebase/firestore"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Surface } from "@/components/olivio/ui"
import { db } from "@/lib/firebase"
import { money } from "@/lib/invoice-view"
import type { Invoice } from "@/types"

// Public, unauthenticated page: anyone with the link (sent via the
// provider's "Send Invoice" button) can view it, same pattern as
// JobReportPage. It only ever reads the invoice document itself - never
// the property or business docs - relying on the snapXxx fields captured
// when the invoice was created. There is no real payment processor behind
// this: Venmo only pre-fills the amount inside its own app, and Zelle has
// no way to accept a pre-filled request at all, so the customer always
// finishes the payment by hand and the provider marks it Paid manually.
export function InvoicePage() {
  const t = useT()
  const { setLang } = useI18n()
  const { invoiceId } = useParams()
  const [invoice, setInvoice] = React.useState<Invoice | null | undefined>(undefined)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!invoiceId) return
    let cancelled = false
    getDoc(doc(db, "invoices", invoiceId))
      .then((snap) => {
        if (cancelled) return
        if (!snap.exists()) {
          setInvoice(null)
          return
        }
        const loaded = { id: snap.id, ...snap.data() } as Invoice
        setInvoice(loaded)
        // Open in the customer's language unless this visitor already chose one.
        try {
          if (!localStorage.getItem("verde-lang") && loaded.snapLanguage) setLang(loaded.snapLanguage)
        } catch {
          // ignore
        }
      })
      .catch(() => {
        if (!cancelled) setError(t("This invoice link isn't available right now."))
      })
    return () => {
      cancelled = true
    }
  }, [invoiceId])

  if (invoice === undefined && !error) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <span className="flex size-14 animate-pulse items-center justify-center rounded-full bg-primary text-primary-foreground">
          <VerdeMark className="size-7" />
        </span>
      </div>
    )
  }

  if (error || !invoice) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-6 text-center">
        <VerdeMark className="size-8 text-primary" />
        <p className="font-semibold">{t("Invoice not available")}</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {error ?? t("This link may be incorrect or the invoice may have been removed.")}
        </p>
      </div>
    )
  }

  return <InvoiceView invoice={invoice} />
}

function addDays15(day: string): string {
  const [y, m, d] = day.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d + 15)).toISOString().slice(0, 10)
}

/** The customer-facing invoice. Used by the public /invoice/:id page and,
 * with preview=true, by the "Preview" step when creating an invoice (so the
 * gardener sees exactly what the customer will, Venmo/Zelle included). */
export function InvoiceView({ invoice, preview = false }: { invoice: Invoice; preview?: boolean }) {
  const t = useT()
  const [copied, setCopied] = React.useState(false)
  const amountStr = invoice.amount.toLocaleString(locale(), {
    style: "currency",
    currency: "USD",
  })

  const venmoLink = invoice.snapVenmoUsername
    ? `https://venmo.com/${encodeURIComponent(invoice.snapVenmoUsername)}?txn=pay&amount=${invoice.amount}&note=${encodeURIComponent(
        `${invoice.snapBusinessName || t("Garden service")} - ${invoice.period}`
      )}`
    : null

  const paid = invoice.status === "paid"
  const copyZelle = () => {
    if (!invoice.snapZelleContact) return
    navigator.clipboard
      ?.writeText(invoice.snapZelleContact)
      .then(() => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      })
      .catch(() => {})
  }

  return (
    <div className={(preview ? "" : "min-h-dvh ") + "bg-background pb-10"}>
      {!preview && (
        <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-20">
          <BackButton backTo="/billing" onlyWithHistory className="shadow-sm" />
        </div>
      )}
      <div className="mx-auto flex max-w-lg items-center justify-between gap-3 px-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-deep-forest text-white">
            {invoice.snapBusinessLogoUrl ? (
              <img src={invoice.snapBusinessLogoUrl} alt="" className="size-full object-cover" />
            ) : (
              <VerdeMark className="size-6" />
            )}
          </span>
          <p className="font-display truncate text-[15px] font-semibold">
            {invoice.snapBusinessName || t("Garden Service Invoice")}
          </p>
        </div>
        {!preview && (
          <div className="print:hidden">
            <LanguageToggle />
          </div>
        )}
      </div>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4">
        <Surface className="flex flex-col gap-4 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">{paid ? t("Total paid") : t("Balance due")}</p>
              <p
                className={
                  "font-display mt-1 text-[40px] leading-[44px] font-bold tabular " +
                  (paid ? "text-primary" : "text-foreground")
                }
              >
                {amountStr}
              </p>
            </div>
            <Pill tone={paid ? "sage" : "warning"}>{paid ? t("Paid") : t("Unpaid")}</Pill>
          </div>
          {!paid && (
            <p className="text-sm text-muted-foreground">
              {t("Due {date}", {
                date: new Date(
                  `${invoice.dueDate ?? addDays15(invoice.scheduledSendAt ?? invoice.createdAt.slice(0, 10))}T12:00:00`
                ).toLocaleDateString(locale(), { month: "long", day: "numeric", year: "numeric" }),
              })}
            </p>
          )}
          <div className="flex items-center justify-between border-t border-border pt-3 text-sm text-muted-foreground">
            <span>{t("Invoice")}</span>
            {invoice.invoiceNumber != null && (
              <span className="font-mono text-foreground">#{invoice.invoiceNumber}</span>
            )}
          </div>
        </Surface>

        <Surface className="flex flex-col gap-1">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("Bill to")}</p>
          <p className="font-display text-lg font-semibold">{invoice.snapCustomerName || t("Customer")}</p>
          {invoice.snapAddress && <p className="text-sm text-muted-foreground">{invoice.snapAddress}</p>}
        </Surface>

        <Surface className="flex flex-col gap-3">
          <p className="font-display font-semibold">{t("Line items")}</p>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] font-medium">{t("Service")}</p>
              <p className="text-sm text-muted-foreground">{invoice.period}</p>
            </div>
            <span className="font-display font-semibold tabular">
              {money((invoice.amount ?? 0) - (invoice.extraCharges ?? []).reduce((a, e) => a + e.amount, 0))}
            </span>
          </div>
          {(invoice.extraCharges ?? []).map((e, i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <p className="min-w-0 text-[15px] font-medium">{e.description}</p>
              <span className="font-display font-semibold tabular">{money(e.amount)}</span>
            </div>
          ))}
          {invoice.notes && (
            <p className="border-t border-border pt-3 text-sm text-muted-foreground">{invoice.notes}</p>
          )}
          <div className="flex items-center justify-between border-t border-border pt-3">
            <span className="font-semibold">{t("Total")}</span>
            <span className="font-display text-lg font-bold tabular">{amountStr}</span>
          </div>
        </Surface>

        {paid ? (
          <Surface className="flex flex-col items-center gap-1 bg-secondary text-center">
            <Icon name="check_circle" filled className="text-[32px] text-primary" />
            <p className="font-display font-semibold text-primary">{t("This invoice has been marked as paid.")}</p>
            <p className="text-sm text-muted-foreground">{t("Thank you!")}</p>
          </Surface>
        ) : (
          <>
            {(venmoLink || invoice.snapZelleContact) && (
              <p className="px-1 text-center text-sm text-muted-foreground">
                {t("Pay however's easiest - payment is completed on your end; your provider will mark this invoice paid once it comes through.")}
              </p>
            )}

            {venmoLink && (
              <Surface className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <img src="/brand/venmo-icon.png" alt="Venmo" width={44} height={44} className="size-11 shrink-0 rounded-xl" />
                  <div>
                    <p className="font-display font-semibold">{t("Pay with Venmo")}</p>
                    <p className="text-sm text-muted-foreground">
                      {t("Opens Venmo with the amount and note pre-filled.")}
                    </p>
                  </div>
                </div>
                <p className="rounded-lg bg-background px-3 py-2.5 text-center font-mono text-sm font-semibold">
                  {invoice.snapVenmoUsername}
                </p>
                <a
                  href={venmoLink}
                  className="inline-flex min-h-12 items-center justify-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
                >
                  {t("Pay")} {amountStr} {t("with Venmo")}
                </a>
              </Surface>
            )}

            {invoice.snapZelleContact && (
              <Surface className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <img src="/brand/zelle-icon.png" alt="Zelle" width={44} height={44} className="size-11 shrink-0 rounded-xl" />
                  <div>
                    <p className="font-display font-semibold">{t("Pay with Zelle")}</p>
                    <p className="text-sm text-muted-foreground">
                      {t("Send")} {amountStr} {t("via Zelle in your banking app to:")}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copyZelle}
                  className="flex min-h-12 items-center justify-between gap-2 rounded-lg bg-background px-3 text-left"
                >
                  <span className="font-mono text-sm font-semibold">{invoice.snapZelleContact}</span>
                  <span className="flex items-center gap-1 text-xs font-semibold text-primary">
                    <Icon name={copied ? "check" : "content_copy"} className="text-[16px]" />
                    {copied ? t("Copied") : t("Copy")}
                  </span>
                </button>
              </Surface>
            )}

            {!venmoLink && !invoice.snapZelleContact && (
              <Surface className="text-center text-sm text-muted-foreground">
                {t("Contact")} {invoice.snapBusinessName || "your provider"} {t("to arrange payment.")}
              </Surface>
            )}
          </>
        )}

        {!preview && (
        <button
          type="button"
          onClick={() => window.print()}
          className="mx-auto inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-primary print:hidden"
        >
          <Icon name="print" className="text-[18px]" /> {t("Print")}
        </button>
        )}

        <p className="px-2 text-center text-xs text-muted-foreground">
          {invoice.snapBusinessName ? t("Sent by {name}", { name: invoice.snapBusinessName }) : t("Thanks for your business!")}
          {invoice.snapBusinessPhone ? `  ${formatPhone(invoice.snapBusinessPhone)}` : ""}
        </p>
      </div>
    </div>
  )
}
