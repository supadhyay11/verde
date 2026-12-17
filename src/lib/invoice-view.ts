import { locale, tr } from "@/lib/i18n"
import type { Invoice } from "@/types"

export function money(amount: number): string {
  return amount.toLocaleString(locale(), { style: "currency", currency: "USD" })
}

export type InvoiceState = "paid" | "scheduled" | "unpaid"

/** One word for where an invoice stands: paid, waiting for its send date, or
 * sent and still unpaid. */
export function invoiceState(inv: Invoice): InvoiceState {
  if (inv.status === "paid") return "paid"
  if (inv.scheduledSendAt && !inv.sentAt) return "scheduled"
  return "unpaid"
}

export function invoiceStateLabel(state: InvoiceState): string {
  return state === "paid" ? tr("Paid") : state === "scheduled" ? tr("Scheduled") : tr("Unpaid")
}

export function invoiceNumberLabel(inv: Invoice): string {
  return inv.invoiceNumber != null ? `#${inv.invoiceNumber}` : ""
}

/** Is this ISO timestamp inside the current calendar month? */
export function isThisMonth(iso: string | undefined): boolean {
  if (!iso) return false
  const d = new Date(iso)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()
}
