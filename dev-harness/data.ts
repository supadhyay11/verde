// Sample data for the screen harness (dev only - never shipped in the app).
import { localTodayIso } from "@/lib/date"

function offset(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${dd}`
}
const now = new Date().toISOString()
const B = "biz1"

export const user = {
  id: "u1", businessId: B, role: "provider", businessRole: "admin",
  name: "Carlos Reyes", email: "carlos@example.com", language: (new URLSearchParams(location.search).get("lang") === "es" ? "es" : "en") as "en" | "es",
}
const tech2 = { id: "u2", businessId: B, role: "provider", businessRole: "technician", name: "Miguel Soto", email: "m@example.com" }

const prop = (id: string, name: string, address: string, rate?: number) => ({
  id, businessId: B, customerName: name, ownerId: null, inviteCode: "ABC123", claimed: false,
  address, phone: "5551230000", email: `${id}@example.com`, monthlyRate: rate, createdAt: now,
})
export const properties = [
  prop("p1", "Michael Chen", "212 Willow Way", 180),
  prop("p2", "Martinez Residence", "418 Oakridge Dr", 250),
  prop("p3", "Sarah Johnson", "77 Maple Ct", 180),
  prop("p4", "David Williams", "9 Cedar Ln", 250),
  prop("p5", "Elena Garcia", "31 Birch St", 120),
]

const job = (id: string, p: string, status: string, type: string, date: string, time: string, extra: object = {}) => ({
  id, businessId: B, propertyId: p, ownerId: null, technicianId: "u1", status, serviceType: type,
  scheduledDate: date, scheduledTime: time, estMinutes: 45, tasks: [], recurrence: "weekly", createdAt: now, ...extra,
})
const today = localTodayIso()
export const jobs = [
  job("j1", "p1", "completed", "Garden Maintenance", today, "9:30 AM", { completedAt: now, reportFirstViewedAt: now }),
  job("j2", "p2", "in-progress", "Lawn Mowing", today, "10:30 AM", { distanceMiles: 3.2 }),
  job("j3", "p3", "scheduled", "Hedge & Shrub Trimming", today, "1:00 PM", { technicianId: "u2", recurrence: "none" }),
  job("j4", "p4", "scheduled", "Seasonal Cleanup", offset(1), "9:00 AM"),
  job("j5", "p5", "scheduled", "Garden Maintenance", offset(2), "11:00 AM"),
]

const inv = (id: string, p: string, n: number, amount: number, period: string, status: string, extra: object = {}) => ({
  id, businessId: B, propertyId: p, ownerId: null, amount, period, status, createdAt: now, invoiceNumber: n,
  sentAt: now, snapCustomerName: properties.find((x) => x.id === p)!.customerName, ...extra,
})
const month = new Date().toISOString()
export const invoices = [
  inv("i1", "p2", 1042, 250, "December 2026", "unpaid", { notes: "Monthly garden maintenance + hedge trimming" }),
  inv("i2", "p4", 1039, 250, "November 2026", "unpaid"),
  inv("i3", "p3", 1041, 180, "December 2026", "paid", { paidAt: month }),
  inv("i4", "p1", 1040, 180, "December 2026", "paid", { paidAt: month }),
  inv("i5", "p5", 1043, 120, "January 2027", "unpaid", { scheduledSendAt: offset(5), sentAt: undefined }),
]

export const business = { id: B, name: "Reyes Gardens", ownerUid: "u1", nextInvoiceNumber: 1044, phone: "(925) 555-0142", venmoUsername: "Reyes-Gardens", zelleContact: "pay@reyesgardens.com" }
export const messages: unknown[] = []
