import * as React from "react"
import { user } from "./data"

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
export function useAuth() {
  return { user, emailVerified: true, loading: false, error: null, clearError: () => {}, sendPhoneCode: async () => {}, confirmPhoneCode: async () => {}, signInWithIdentifier: async () => {} } as never as ReturnType<typeof import("@/lib/firebase-auth-context").useAuth>
}
export function isBizAdmin(u: { role?: string; businessRole?: string } | null | undefined) {
  return !!u && u.role === "provider" && (u.businessRole ?? "admin") === "admin"
}
export type { UserRole } from "@/types"
