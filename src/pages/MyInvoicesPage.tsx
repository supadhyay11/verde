import { periodLabel } from "@/lib/date"
import { useT, trc, locale } from "@/lib/i18n"
import { Navigate } from "react-router-dom"
import { Icon } from "@/components/olivio/Icon"
import { Pill } from "@/components/olivio/ui"
import { TopBar } from "@/components/TopBar"
import { useAuth } from "@/lib/auth-context"
import { useJobsStore } from "@/lib/jobs-store"
import type { Invoice } from "@/types"

function money(amount: number): string {
  return amount.toLocaleString(locale(), { style: "currency", currency: "USD" })
}

function InvoiceRow({ invoice }: { invoice: Invoice }) {
  const t = useT()
  const paid = invoice.status === "paid"
  return (
    <a
      href={`/invoice/${invoice.id}`}
      target="_blank"
      rel="noreferrer"
      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="min-w-0">
        <p className="font-display text-[15px] font-semibold">{periodLabel(invoice.period)}</p>
        {invoice.invoiceNumber != null && (
          <p className="font-mono text-xs text-muted-foreground">#{invoice.invoiceNumber}</p>
        )}
        <p className="mt-1 text-sm font-semibold text-primary">
          {paid ? t("View invoice") : t("View & pay")}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1.5">
        <span className="font-display text-lg font-bold tabular">{money(invoice.amount)}</span>
        <Pill tone={paid ? "sage" : "warning"}>{paid ? t("Paid") : t("Unpaid")}</Pill>
      </div>
    </a>
  )
}

// Lets a customer (owner) see their own billing history and pay an open
// invoice from inside the app, instead of only ever seeing one if they
// still have the emailed/texted link handy. Reuses the existing public
// /invoice/:id page (InvoicePage.tsx) for the actual view-and-pay screen -
// it already shows the Venmo/Zelle pay options - rather than duplicating
// that UI here. There's no in-app card/ACH payment yet (that's a planned
// follow-up once Stripe Connect's "Pay with card" flow is built on top of
// the existing Connect setup - see ProfilePage's Stripe card); for now
// "pay" means the same Venmo/Zelle flow the emailed invoice already offers.
export function MyInvoicesPage() {
  const t = useT()
  const { user } = useAuth()
  const { invoices } = useJobsStore()

  // Providers already have the full-business version of this at /billing -
  // this page is scoped to one property's invoices (via the propertyId
  // filter useJobsStore already applies for an owner) and isn't meant for
  // them.
  if (user?.role === "provider") {
    return <Navigate to="/billing" replace />
  }

  const sorted = [...invoices].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const unpaid = sorted.filter((i) => i.status !== "paid")
  const paid = sorted.filter((i) => i.status === "paid")

  return (
    <div className="flex min-h-full flex-col bg-background">
      <TopBar title={t("Billing")} />
      <div className="flex flex-col gap-4 px-4 py-4">
        {invoices.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center text-sm text-muted-foreground">
            <Icon name="receipt_long" className="text-[40px] text-muted-foreground/60" />
            <p>{t("No invoices yet - they'll show up here once your provider sends one.")}</p>
          </div>
        ) : (
          <>
            {unpaid.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="font-display px-1 text-xl font-semibold">
                  {t("Unpaid")}
                </h3>
                {unpaid.map((invoice) => (
                  <InvoiceRow key={invoice.id} invoice={invoice} />
                ))}
              </div>
            )}
            {paid.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="font-display px-1 text-xl font-semibold">
                  {trc("invoices", "Paid")}
                </h3>
                {paid.map((invoice) => (
                  <InvoiceRow key={invoice.id} invoice={invoice} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
