// Harness-only: real firebase/firestore, but getDoc() answers from sample data
// so the public (link) pages can be screenshotted without a backend.
export * from "../node_modules/firebase/firestore/dist/esm/index.esm.js"
import { doc as realDoc } from "../node_modules/firebase/firestore/dist/esm/index.esm.js"
import { invoices, jobs } from "./data"

export function getDoc(ref: { path: string }) {
  const [col, id] = ref.path.split("/")
  if (col === "jobs") {
    const j = jobs.find((x) => x.id === id)
    if (!j) return Promise.resolve({ exists: () => false, id, data: () => undefined })
    return Promise.resolve({
      exists: () => true,
      id,
      data: () => ({
        ...j,
        tasks: [
          { id: "t1", label: "Mowing", done: true },
          { id: "t2", label: "Edging", done: true },
          { id: "t3", label: "Hedge Trimming", done: true },
          { id: "t4", label: "Weed Control", done: false },
        ],
        report: { waterStatus: "wait", waitHours: 2, equipmentStatus: "running" },
        reportBusinessName: "Reyes Garden Care",
        reportCustomerName: "Martinez Residence",
        reportAddress: "418 Oakridge Dr",
        reportTechnicianName: "Carlos Reyes",
        reportInviteCode: "ABC123",
        notes: "Front lawn looks great. Reminder: sprinklers run Tuesday and Friday.",
        ownerId: null,
      }),
    })
  }
  const found = col === "invoices" ? invoices.find((i) => i.id === id) : undefined
  if (!found) return Promise.resolve({ exists: () => false, id, data: () => undefined })
  const { id: _omit, ...rest } = found as { id: string }
  void _omit
  return Promise.resolve({
    exists: () => true,
    id,
    data: () => ({
      ...rest,
      snapBusinessName: "Reyes Garden Care",
      snapCustomerName: "Michael Chen",
      snapAddress: "212 Willow Way",
      snapVenmoUsername: "@reyes-garden",
      snapZelleContact: "carlos@reyesgarden.com",
      snapLanguage: "en",
      invoiceNumber: 1042,
    }),
  })
}
export const _realDoc = realDoc
