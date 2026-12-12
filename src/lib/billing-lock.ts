import { tr } from "@/lib/i18n"

// "View-only" mode for a business whose plan has ended (and only when
// Verde has switched enforcement on). BillingGate sets this; the store's
// write functions call assertCanWrite() first, so every page keeps working
// for reading and every change is stopped in one place.
let writeLocked = false

export function setWriteLocked(locked: boolean) {
  writeLocked = locked
}

export function assertCanWrite() {
  if (writeLocked) {
    throw new Error(tr("Your Verde plan has ended, so the app is view-only. Pick a plan in Profile to make changes."))
  }
}
