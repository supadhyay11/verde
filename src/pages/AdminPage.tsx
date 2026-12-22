import * as React from "react"
import { collection, getDocs } from "firebase/firestore"
import { httpsCallable } from "firebase/functions"
import { Building2, ChevronDown, ChevronRight, LogOut, Search, ShieldCheck, Users } from "lucide-react"
import { Input } from "@/components/ui/input"
import { db, functions } from "@/lib/firebase"
import { useAuth } from "@/lib/auth-context"
import type { AppUser, Business, Property } from "@/types"

interface PlanSummary {
  planName: string
  status: "trial" | "active" | "expired"
  trialEndsAt: string | null
  store: string | null
  interval: string | null
  used: number
  maxTechnicians: number
  adminLocked?: boolean
  plan?: "pro" | "premium"
}

type AdminAction = "setPlan" | "extendTrial" | "markPaid" | "unmarkPaid" | "lock" | "unlock" | "setMaxTechnicians"

function planChip(p?: PlanSummary) {
  if (!p) return { text: "No plan info", cls: "bg-muted text-muted-foreground" }
  if (p.adminLocked) return { text: `${p.planName} - locked by admin`, cls: "bg-red-100 text-red-800" }
  if (p.status === "active")
    return { text: `${p.planName} - paid${p.interval ? ` (${p.interval})` : ""}`, cls: "bg-emerald-100 text-emerald-800" }
  if (p.status === "expired") return { text: `${p.planName} - trial ended`, cls: "bg-red-100 text-red-800" }
  const days = p.trialEndsAt ? Math.ceil((new Date(p.trialEndsAt).getTime() - Date.now()) / 86_400_000) : null
  return {
    text: days === null ? `${p.planName} - trial` : `${p.planName} - trial, ${Math.max(days, 0)}d left`,
    cls: "bg-amber-100 text-amber-800",
  }
}

/** Olivio platform admin console. Read-only: every business, its team and
 * its customers. Only reachable by accounts whose role is "admin". */
export function AdminPage() {
  const { user, logout } = useAuth()
  const [businesses, setBusinesses] = React.useState<Business[]>([])
  const [users, setUsers] = React.useState<AppUser[]>([])
  const [props, setProps] = React.useState<Property[]>([])
  const [plans, setPlans] = React.useState<Record<string, PlanSummary>>({})
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [q, setQ] = React.useState("")
  const [open, setOpen] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  async function run(
    businessId: string,
    action: AdminAction,
    extra: Record<string, unknown> = {},
    confirmText?: string
  ) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(businessId)
    setNotice(null)
    try {
      const res = await httpsCallable<unknown, PlanSummary>(functions, "adminUpdateBusiness")({
        businessId,
        action,
        ...extra,
      })
      setPlans((prev) => ({ ...prev, [businessId]: res.data }))
      setNotice("Saved.")
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "That didn't work.")
    } finally {
      setBusy(null)
    }
  }

  React.useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [b, u, p] = await Promise.all([
          getDocs(collection(db, "businesses")),
          getDocs(collection(db, "users")),
          getDocs(collection(db, "properties")),
        ])
        if (cancelled) return
        setBusinesses(b.docs.map((d) => ({ ...(d.data() as Business), id: d.id })))
        setUsers(u.docs.map((d) => ({ ...(d.data() as AppUser), id: d.id })))
        setProps(p.docs.map((d) => ({ ...(d.data() as Property), id: d.id })))
        try {
          const res = await httpsCallable<unknown, { plans: Record<string, PlanSummary> }>(
            functions,
            "adminListBusinessPlans"
          )({})
          if (!cancelled) setPlans(res.data.plans)
        } catch {
          // Plan info is a bonus; the rest of the console still works.
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Couldn't load data.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [])

  const rows = React.useMemo(() => {
    const needle = q.trim().toLowerCase()
    return businesses
      .map((b) => {
        const team = users.filter((u) => u.role === "provider" && u.businessId === b.id)
        const customers = props.filter((p) => p.businessId === b.id)
        return { b, team, customers }
      })
      .filter(({ b, team, customers }) => {
        if (!needle) return true
        const hay = [
          b.name,
          b.address,
          ...team.flatMap((t) => [t.name, t.email, t.phone ?? ""]),
          ...customers.flatMap((c) => [c.customerName, c.email ?? "", c.phone ?? "", c.address]),
        ]
          .join(" ")
          .toLowerCase()
        return hay.includes(needle)
      })
      .sort((a, b) => a.b.name.localeCompare(b.b.name))
  }, [businesses, users, props, q])

  const totalCustomers = props.length
  const claimed = props.filter((p) => p.claimed).length

  return (
    <div className="mx-auto min-h-dvh w-full max-w-3xl bg-background px-4 pb-10 pt-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <ShieldCheck className="size-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-extrabold leading-tight">Olivio admin</h1>
            <p className="text-xs text-muted-foreground">{user?.email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-sm font-semibold text-primary"
        >
          <LogOut className="size-4" /> Sign out
        </button>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          ["Businesses", businesses.length],
          ["Customers", totalCustomers],
          ["Signed up", claimed],
        ].map(([label, n]) => (
          <div key={label as string} className="rounded-2xl border border-border bg-card px-2 py-3">
            <div className="font-display text-2xl font-extrabold">{n as number}</div>
            <div className="text-xs text-muted-foreground">{label}</div>
          </div>
        ))}
      </div>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="Search business, person, email, phone or address"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      {loading && <p className="mt-6 text-center text-sm text-muted-foreground">Loading...</p>}

      <ul className="mt-4 flex flex-col gap-3">
        {rows.map(({ b, team, customers }) => {
          const chip = planChip(plans[b.id])
          const isOpen = open === b.id
          return (
            <li key={b.id} className="rounded-2xl border border-border bg-card">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : b.id)}
                className="flex w-full items-start gap-3 p-4 text-left"
              >
                <Building2 className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{b.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{b.address}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-semibold ${chip.cls}`}>{chip.text}</span>
                    <span className="text-muted-foreground">
                      {team.length} team - {customers.length} customers
                    </span>
                  </div>
                </div>
                {isOpen ? <ChevronDown className="size-5" /> : <ChevronRight className="size-5" />}
              </button>
              {isOpen && (
                <div className="border-t border-border px-4 pb-4 pt-3 text-sm">
                  {plans[b.id] ? (
                    <div className="mb-4 rounded-xl bg-muted/50 p-3">
                      <h3 className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                        Manage - {plans[b.id].used}/{plans[b.id].maxTechnicians} technicians
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {(["pro", "premium"] as const).map((pl) => (
                          <button
                            key={pl}
                            type="button"
                            disabled={busy === b.id || plans[b.id].plan === pl}
                            onClick={() => run(b.id, "setPlan", { plan: pl })}
                            className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold disabled:opacity-50"
                          >
                            {plans[b.id].plan === pl ? `On ${pl === "pro" ? "Pro" : "Premium"}` : `Move to ${pl === "pro" ? "Pro" : "Premium"}`}
                          </button>
                        ))}
                        {[7, 14, 30].map((d) => (
                          <button
                            key={d}
                            type="button"
                            disabled={busy === b.id}
                            onClick={() => run(b.id, "extendTrial", { days: d })}
                            className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold disabled:opacity-50"
                          >
                            +{d} days trial
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={busy === b.id}
                          onClick={() => {
                            const v = window.prompt("Technician limit for this business (blank = plan default):")
                            if (v === null) return
                            const n = v.trim() === "" ? null : Number(v)
                            if (n !== null && !Number.isInteger(n)) return setNotice("Enter a whole number.")
                            run(b.id, "setMaxTechnicians", { max: n }, n !== null && n < plans[b.id].used ? "That is below the current team size. Continue?" : undefined)
                          }}
                          className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold disabled:opacity-50"
                        >
                          Technician limit
                        </button>
                        {plans[b.id].status === "active" ? (
                          <button
                            type="button"
                            disabled={busy === b.id}
                            onClick={() =>
                              run(b.id, "unmarkPaid", {}, `Remove the manual "paid" mark from ${b.name}? They may become read-only.`)
                            }
                            className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold disabled:opacity-50"
                          >
                            Remove paid mark
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy === b.id}
                            onClick={() => run(b.id, "markPaid")}
                            className="min-h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold disabled:opacity-50"
                          >
                            Mark as paid
                          </button>
                        )}
                        {plans[b.id].adminLocked ? (
                          <button
                            type="button"
                            disabled={busy === b.id}
                            onClick={() => run(b.id, "unlock")}
                            className="min-h-9 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                          >
                            Unlock
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy === b.id}
                            onClick={() =>
                              run(b.id, "lock", {}, `Lock ${b.name}? They will be read-only until you unlock them.`)
                            }
                            className="min-h-9 rounded-full border border-red-300 bg-red-50 px-3 text-xs font-semibold text-red-800 disabled:opacity-50"
                          >
                            Lock (read-only)
                          </button>
                        )}
                      </div>
                      {b.id.startsWith("demo-") && (
                        <button
                          type="button"
                          disabled={busy === b.id}
                          onClick={async () => {
                            if (!window.confirm(`Reset the sample customers, visits and invoices in ${b.name}? Changes made to them are overwritten.`)) return
                            setBusy(b.id)
                            setNotice(null)
                            try {
                              const res = await httpsCallable<unknown, { refreshed?: boolean }>(
                                functions,
                                "adminSeedDemoBusiness"
                              )({ businessId: b.id })
                              setNotice(res.data.refreshed ? "Demo data refreshed with today's dates." : "Demo data added.")
                            } catch (err) {
                              setNotice(err instanceof Error ? err.message : "That didn't work.")
                            } finally {
                              setBusy(null)
                            }
                          }}
                          className="mt-2 min-h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold disabled:opacity-50"
                        >
                          Fill or refresh demo data
                        </button>
                      )}
                      {notice && <p className="mt-2 text-xs text-muted-foreground">{notice}</p>}
                    </div>
                  ) : (
                    <p className="mb-4 text-xs text-muted-foreground">Plan controls need the backend update (not live yet).</p>
                  )}
                  <h3 className="mb-1 flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    <Users className="size-3.5" /> Team
                  </h3>
                  <ul className="mb-4 flex flex-col gap-1.5">
                    {team.map((t) => (
                      <li key={t.id}>
                        <span className="font-semibold">{t.name}</span>{" "}
                        <span className="text-xs text-muted-foreground">
                          ({(t.businessRole ?? "admin") === "admin" ? "admin" : "technician"})
                        </span>
                        <div className="text-xs text-muted-foreground">
                          {[t.email, t.phone].filter(Boolean).join(" - ")}
                        </div>
                      </li>
                    ))}
                    {team.length === 0 && <li className="text-xs text-muted-foreground">No team members.</li>}
                  </ul>
                  <h3 className="mb-1 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    Customers ({customers.length})
                  </h3>
                  <ul className="flex flex-col gap-1.5">
                    {customers
                      .slice()
                      .sort((x, y) => x.customerName.localeCompare(y.customerName))
                      .map((c) => (
                        <li key={c.id}>
                          <span className="font-semibold">{c.customerName}</span>{" "}
                          <span
                            className={`text-xs ${c.claimed ? "text-emerald-700" : "text-muted-foreground"}`}
                          >
                            {c.claimed ? "has an account" : "not signed up"}
                          </span>
                          <div className="text-xs text-muted-foreground">
                            {[c.address, c.email, c.phone].filter(Boolean).join(" - ")}
                          </div>
                        </li>
                      ))}
                    {customers.length === 0 && (
                      <li className="text-xs text-muted-foreground">No customers yet.</li>
                    )}
                  </ul>
                </div>
              )}
            </li>
          )
        })}
        {!loading && rows.length === 0 && (
          <li className="py-6 text-center text-sm text-muted-foreground">No businesses match.</li>
        )}
      </ul>
    </div>
  )
}
