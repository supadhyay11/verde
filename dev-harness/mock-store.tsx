import * as React from "react"
import { business, invoices, jobs, messages, properties, user } from "./data"

const asyncNoop = async () => {}
const value = {
  jobs, properties, business, businessUsers: [user, { id: "u2", businessId: "biz1", role: "provider", businessRole: "technician", name: "Miguel Soto", email: "m@example.com" }],
  messages, invoices, loading: false,
  updateJob: asyncNoop, addJob: asyncNoop, addCustomer: async () => ({ propertyId: "p1", code: "X" }),
  updateCustomer: asyncNoop, deleteCustomer: asyncNoop, uploadJobPhoto: async () => "", removeJobPhoto: asyncNoop,
  uploadBusinessLogo: async () => "", addMessage: asyncNoop, uploadChatPhoto: asyncNoop, markThreadRead: asyncNoop,
  getProperty: (id: string | null | undefined) => properties.find((p) => p.id === id),
  getUser: (id: string | null | undefined) => (id === "u1" ? user : id === "u2" ? value.businessUsers[1] : undefined),
  createInvoice: async () => "i-new", updateInvoice: asyncNoop, setRecurringInvoice: asyncNoop, markInvoicePaid: asyncNoop, deleteInvoice: asyncNoop,
  deleteJob: asyncNoop, updateCustomerSentiment: asyncNoop, updateBusiness: asyncNoop,
}
export function JobsStoreProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
export function useJobsStore() {
  return value as never as ReturnType<typeof import("@/lib/firebase-jobs-store").useJobsStore>
}
