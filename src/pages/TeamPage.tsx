import { useT, tr, getLang } from "@/lib/i18n"
import * as React from "react"
import { httpsCallable } from "firebase/functions"
import { Check, Copy, Plus, ShieldCheck, Trash2, UserCog, Users, X } from "lucide-react"
import { Link } from "react-router-dom"
import { Pill } from "@/components/olivio/ui"
import { TopBar } from "@/components/TopBar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { functions } from "@/lib/firebase"
import { useAuth } from "@/lib/auth-context"
import { smsLink, technicianWelcomeMessage } from "@/lib/invite"
import { useJobsStore } from "@/lib/jobs-store"
import type { BusinessRole } from "@/types"

const ROLE_LABEL: Record<BusinessRole, string> = {
  admin: "Admin",
  technician: "Crew member",
}

function CopyableCredential({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = React.useState(false)
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
      <div>
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="font-mono text-sm font-semibold">{value}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          navigator.clipboard.writeText(value).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          })
        }}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </Button>
    </div>
  )
}

interface TeamPlan {
  plan: "pro" | "premium"
  planName: string
  maxTechnicians: number
  used: number
  trialEndsAt: string | null
}

export function TeamPage() {
  const t = useT()
  const { user } = useAuth()
  const { businessUsers } = useJobsStore()

  const team = businessUsers
    .filter((u) => u.role === "provider")
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))

  // The plan decides how many people can have a login (Pro 3, Premium 10).
  // The server enforces it when adding; this just shows it and explains.
  const [plan, setPlan] = React.useState<TeamPlan | null>(null)
  React.useEffect(() => {
    httpsCallable<unknown, TeamPlan>(functions, "getTeamPlan")({})
      .then((res) => setPlan(res.data))
      .catch(() => setPlan(null))
    // Refetch when someone is added or removed.
  }, [team.length])
  const atLimit = plan !== null && plan.used >= plan.maxTechnicians

  const [adding, setAdding] = React.useState(false)
  const [name, setName] = React.useState("")
  const [phone, setPhone] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [created, setCreated] = React.useState<{ name: string; phone: string } | null>(null)
  // Technicians who were added but haven't signed in yet.
  const [pending, setPending] = React.useState<{ id: string; name: string; phone: string }[]>([])
  const loadPending = React.useCallback(() => {
    httpsCallable<unknown, { invites: { id: string; name: string; phone: string }[] }>(
      functions,
      "listTechnicianInvites"
    )({})
      .then((res) => setPending(res.data.invites ?? []))
      .catch(() => setPending([]))
  }, [])
  React.useEffect(loadPending, [loadPending, team.length])

  const [busyUid, setBusyUid] = React.useState<string | null>(null)
  const [rowError, setRowError] = React.useState<string | null>(null)
  const [confirmRemoveUid, setConfirmRemoveUid] = React.useState<string | null>(null)

  function resetAddForm() {
    setName("")
    setPhone("")
    setError(null)
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !phone.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      await httpsCallable(functions, "createTechnician")({ name: name.trim(), phone: phone.trim() })
      setCreated({ name: name.trim(), phone: phone.trim() })
      setAdding(false)
      resetAddForm()
      loadPending()
      httpsCallable<unknown, TeamPlan>(functions, "getTeamPlan")({}).then((r) => setPlan(r.data)).catch(() => {})
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Couldn't add that teammate."))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelInvite(id: string) {
    setBusyUid(id)
    setRowError(null)
    try {
      await httpsCallable(functions, "cancelTechnicianInvite")({ id })
      loadPending()
      httpsCallable<unknown, TeamPlan>(functions, "getTeamPlan")({}).then((r) => setPlan(r.data)).catch(() => {})
    } catch (err) {
      setRowError(err instanceof Error ? err.message : t("Couldn't remove that teammate."))
    } finally {
      setBusyUid(null)
    }
  }

  async function handleChangeRole(uid: string, role: BusinessRole) {
    setBusyUid(uid)
    setRowError(null)
    try {
      await httpsCallable(functions, "updateTeamMemberRole")({ uid, businessRole: role })
    } catch (err) {
      setRowError(err instanceof Error ? err.message : t("Couldn't update that role."))
    } finally {
      setBusyUid(null)
    }
  }

  async function handleRemove(uid: string) {
    setBusyUid(uid)
    setRowError(null)
    try {
      await httpsCallable(functions, "removeTeamMember")({ uid })
      setConfirmRemoveUid(null)
    } catch (err) {
      setRowError(err instanceof Error ? err.message : t("Couldn't remove that teammate."))
    } finally {
      setBusyUid(null)
    }
  }

  return (
    <div className="flex min-h-full flex-col gap-4 bg-background pb-8">
      <TopBar title={t("Team")} showBack backTo="/profile" />

      <div className="flex flex-col gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          {t("Add crew members to your team so they can log in and complete the jobs you schedule for them. Admins can manage customers, billing, and the team; crew members only see and complete their assigned jobs.")}
        </p>

        {plan && (
          <Card className="gap-1 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">
                {plan.used} {t("of")} {plan.maxTechnicians} {t("crew members")}
              </p>
              <Pill tone="sage">
                {t("{plan} plan", { plan: plan.planName })}
              </Pill>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${atLimit ? "bg-destructive" : "bg-primary"}`}
                style={{ width: `${Math.min(100, (plan.used / plan.maxTechnicians) * 100)}%` }}
              />
            </div>
            {atLimit && (
              <p className="pt-1 text-xs text-muted-foreground">
                {plan.plan === "pro"
                  ? t("You're at the limit for Pro. Premium covers up to 10 crew members.")
                  : t("You're at the limit for Premium.")}{" "}
                <Link to="/support" className="font-medium text-primary underline-offset-2 hover:underline">
                  {plan.plan === "pro" ? t("Contact us to upgrade") : t("Contact us to add more")}
                </Link>
                .
              </p>
            )}
          </Card>
        )}

        {created && (
          <Card className="gap-3 border-success/30 bg-success/5 p-4">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-success">
                <ShieldCheck className="size-4" /> {created.name} {t("is added")}
              </p>
              <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
                <X className="size-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("No password needed. Send them the steps below; when they enter their number, Olivio texts them a 6-digit code to sign in.")}
            </p>
            <a
              href={smsLink(created.phone, technicianWelcomeMessage(getLang(), created.name))}
              className="flex h-11 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
            >
              {t("Text them the sign-in steps")}
            </a>
            <CopyableCredential label={t("Phone Number")} value={created.phone} />
            <CopyableCredential label={t("Sign-in page")} value="https://verde-gardener-app.web.app/login" />
          </Card>
        )}

        {rowError && <p className="text-sm text-destructive">{rowError}</p>}

        <div className="flex flex-col gap-2.5">
          {team.map((member) => {
            const role: BusinessRole = member.businessRole ?? "admin"
            const isSelf = member.id === user?.id
            return (
              <Card key={member.id} className="gap-2 p-4">
                <div className="flex items-center gap-3">
                  <span className="font-display flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary">
                    {member.name
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display truncate text-[15px] font-semibold">
                      {member.name} {isSelf && <span className="font-normal text-muted-foreground">{t("(you)")}</span>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">
                      {member.phone || member.email}
                    </p>
                  </div>
                  <Pill tone={role === "admin" ? "sage" : "neutral"}>{tr(ROLE_LABEL[role])}</Pill>
                </div>

                {!isSelf && (
                  <div className="flex items-center gap-2 pt-1">
                    <select
                      value={role}
                      onChange={(e) => handleChangeRole(member.id, e.target.value as BusinessRole)}
                      disabled={busyUid === member.id}
                      className="h-9 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-xs"
                    >
                      <option value="admin">{t("Admin")}</option>
                      <option value="technician">{t("Crew member")}</option>
                    </select>
                    {confirmRemoveUid === member.id ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={busyUid === member.id}
                          onClick={() => handleRemove(member.id)}
                        >
                          {t("Confirm")}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmRemoveUid(null)}
                        >
                          {t("Cancel")}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setConfirmRemoveUid(member.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            )
          })}
        </div>

        {pending.map((inv) => (
          <Card key={inv.id} className="gap-2 p-4">
            <div className="flex items-center gap-3">
              <span className="font-display flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold text-muted-foreground">
                {inv.name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display truncate text-[15px] font-semibold">{inv.name}</p>
                <p className="truncate text-sm text-muted-foreground">{inv.phone}</p>
              </div>
              <Pill tone="neutral">{t("Waiting to sign in")}</Pill>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                disabled={busyUid === inv.id}
                aria-label={t("Cancel invite")}
                onClick={() => handleCancelInvite(inv.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </Card>
        ))}

        {adding ? (
          <Card className="gap-3 p-4">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Users className="size-4" /> {t("Add a Teammate")}
            </p>
            <form onSubmit={handleAdd} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="techName">{t("Name")}</Label>
                <Input id="techName" value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="techPhone">{t("Phone Number")}</Label>
                <Input
                  id="techPhone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(555) 123-4567"
                  required
                />
                <p className="text-xs text-muted-foreground">
                  {t("They'll sign in with this number. We text them a 6-digit code, so no password is needed.")}
                </p>
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1"
                  disabled={submitting}
                  onClick={() => {
                    setAdding(false)
                    resetAddForm()
                  }}
                >
                  {t("Cancel")}
                </Button>
                <Button type="submit" className="flex-1" disabled={submitting}>
                  {submitting ? t("Adding...") : t("Add Teammate")}
                </Button>
              </div>
            </form>
          </Card>
        ) : (
          <Button
            variant="outline"
            className="w-full"
            disabled={atLimit}
            onClick={() => setAdding(true)}
          >
            <Plus className="size-4" /> {t("Add a Crew Member")}
          </Button>
        )}

        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <UserCog className="size-3.5" /> {t("Every business needs at least one admin, so you can't demote or remove the last one.")}
        </p>
      </div>
    </div>
  )
}
