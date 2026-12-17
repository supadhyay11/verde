import { useT, tr } from "@/lib/i18n"
import * as React from "react"
import { useNavigate, useSearchParams, Link } from "react-router-dom"
import { Icon } from "@/components/olivio/Icon"
import { Surface } from "@/components/olivio/ui"
import { cn } from "@/lib/utils"
import { TopBar } from "@/components/TopBar"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useJobsStore } from "@/lib/jobs-store"
import { useAuth } from "@/lib/auth-context"
import { formatTime12h } from "@/lib/date"
import { BASE_TASKS, extraTasksFor } from "@/lib/tasks"
import type { RecurrenceRule, ServiceType } from "@/types"

const SERVICE_TYPES: ServiceType[] = [
  "Weekly Garden Service",
  "Full Service",
  "Lawn Mowing",
  "Hedge & Shrub Trimming",
  "Seasonal Cleanup",
  "One-Time Visit",
]

export function AssignJobPage() {
  const t = useT()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user } = useAuth()
  const { properties, businessUsers, addJob } = useJobsStore()

  const preselectedId = searchParams.get("propertyId")

  const [propertyId, setPropertyId] = React.useState(
    preselectedId ?? properties[0]?.id ?? ""
  )
  // Everyone on the team (admins + technicians) can be handed a job -
  // only shown when there's actually more than one person to pick from,
  // so a solo business's flow looks exactly like it always has.
  const team = businessUsers.filter((u) => u.role === "provider")
  const [technicianId, setTechnicianId] = React.useState(user?.id ?? "")

  React.useEffect(() => {
    if (!technicianId && user) setTechnicianId(user.id)
  }, [user, technicianId])
  const [date, setDate] = React.useState("")
  // Deliberately starts blank rather than defaulting to 9:00 AM - a
  // default meant every job left untouched here silently landed at 9:00,
  // which is exactly the "every job shows 9am" issue Shail reported.
  // Blank forces an explicit choice, same as the date field beside it.
  const [time, setTime] = React.useState("")
  const [serviceType, setServiceType] = React.useState<ServiceType>(
    "Weekly Garden Service"
  )
  // How often the visit repeats. Weekly service defaults to every week (the
  // most common setup); anything else defaults to a single visit. Either can
  // be changed with the Repeat chips.
  const [repeatChoice, setRepeatChoice] = React.useState<RecurrenceRule | null>(null)
  const [extraTasks, setExtraTasks] = React.useState<Record<string, boolean>>({})
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!propertyId && properties[0]) setPropertyId(properties[0].id)
  }, [properties, propertyId])

  const recurrence: RecurrenceRule =
    repeatChoice ?? (serviceType === "Weekly Garden Service" ? "weekly" : "none")

  const selectedProperty = properties.find((p) => p.id === propertyId)
  const availableExtraTasks = extraTasksFor(selectedProperty?.hasSpa)

  function toggleExtraTask(taskId: string) {
    setExtraTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user || !selectedProperty) return
    if (!date || !time) {
      setError(t("Pick both a date and a time for this visit."))
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      // This visit's extra tasks only ever apply to this one job - they're
      // not remembered anywhere else, so a recurring job's next auto-
      // scheduled visit always starts fresh from just the base checklist.
      const chosenExtras = availableExtraTasks.filter((t) => extraTasks[t.id])
      await addJob({
        id: "",
        businessId: user.businessId,
        propertyId: selectedProperty.id,
        ownerId: selectedProperty.ownerId,
        technicianId: technicianId || user.id,
        status: "scheduled",
        serviceType,
        scheduledDate: date,
        scheduledTime: formatTime12h(time),
        estMinutes: 45,
        tasks: [
          ...BASE_TASKS.map((t) => ({ ...t, done: false })),
          ...chosenExtras.map((t) => ({ id: t.id, label: t.label, done: false })),
        ],
        recurrence,
        createdAt: new Date().toISOString(),
      })
      navigate("/jobs")
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Couldn't assign the job."))
    } finally {
      setSubmitting(false)
    }
  }

  if (properties.length === 0) {
    return (
      <div className="flex min-h-full flex-col bg-background pb-6">
        <TopBar title={t("Schedule Service")} showBack backTo="/customers" />
        <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
          <p className="text-base text-muted-foreground">
            {t("You don't have any customers yet. Add one first, then come back to schedule their service.")}
          </p>
          <Button asChild size="lg">
            <Link to="/customers">{t("Add a Customer")}</Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-full flex-col bg-background pb-8">
      <TopBar title={t("Schedule Service")} showBack backTo="/customers" />
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 px-4 py-5">
        <Surface className="space-y-2.5">
          <span className="text-sm font-semibold text-muted-foreground">{t("Customer")}</span>
          <select
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            className="h-12 w-full rounded-lg border border-border bg-card px-3 text-base"
          >
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.customerName} — {p.address}
              </option>
            ))}
          </select>

          {selectedProperty && (
            <div className="flex flex-col gap-1 rounded-lg bg-background p-3 text-base">
              <p className="font-display font-semibold">{selectedProperty.customerName}</p>
              <p className="text-sm text-muted-foreground">
                {selectedProperty.address}
              </p>
              {selectedProperty.gateCode && (
                <p className="text-sm text-muted-foreground">
                  {t("Gate code:")} {selectedProperty.gateCode}
                </p>
              )}
              {!selectedProperty.claimed && (
                <p className="text-sm text-warning">
                  {t("This customer hasn't created their account yet.")}
                </p>
              )}
            </div>
          )}
        </Surface>

        {team.length > 1 && (
          <Surface className="space-y-2.5">
            <span className="text-sm font-semibold text-muted-foreground">{t("Assign To")}</span>
            <select
              value={technicianId}
              onChange={(e) => setTechnicianId(e.target.value)}
              className="h-12 w-full rounded-lg border border-border bg-card px-3 text-base"
            >
              {team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.id === user?.id ? " " + t("(you)") : ""}
                </option>
              ))}
            </select>
          </Surface>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Surface className="space-y-2.5">
            <span className="text-sm font-semibold text-muted-foreground">{t("Date")}</span>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="h-12 text-base"
            />
          </Surface>
          <Surface className="space-y-2.5">
            <span className="text-sm font-semibold text-muted-foreground">{t("Time")}</span>
            <Input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              required
              className="h-12 text-base"
            />
          </Surface>
        </div>

        <Surface className="space-y-2.5">
          <span className="text-sm font-semibold text-muted-foreground">{t("Service Type")}</span>
          <div className="flex flex-wrap gap-2">
            {SERVICE_TYPES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={serviceType === s}
                onClick={() => {
                  setServiceType(s)
                  setRepeatChoice(null)
                }}
                className={cn(
                  "min-h-10 rounded-full px-4 text-[13px] font-medium transition-colors",
                  serviceType === s
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground"
                )}
              >
                {tr(s)}
              </button>
            ))}
          </div>
        </Surface>

        <Surface className="space-y-2.5">
          <span className="text-sm font-semibold text-muted-foreground">{t("Repeat")}</span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["weekly", "Every week"],
                ["biweekly", "Every 2 weeks"],
                ["monthly", "Every month"],
                ["none", "Just once"],
              ] as [RecurrenceRule, string][]
            ).map(([rule, label]) => (
              <button
                key={rule}
                type="button"
                aria-pressed={recurrence === rule}
                onClick={() => setRepeatChoice(rule)}
                className={cn(
                  "min-h-10 rounded-full px-4 text-[13px] font-medium transition-colors",
                  recurrence === rule
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground"
                )}
              >
                {t(label)}
              </button>
            ))}
          </div>
          {recurrence !== "none" && (
            <p className="flex items-center gap-2 text-sm text-primary">
              <Icon name="autorenew" className="text-[18px]" />
              {t("The next visit is scheduled automatically as soon as this one is marked complete.")}
            </p>
          )}
        </Surface>

        <Surface className="space-y-2.5">
          <span className="text-sm font-semibold text-muted-foreground">{t("Anything else needed this visit? (optional)")}</span>
          <div className="flex flex-wrap gap-2">
            {availableExtraTasks.map((x) => (
              <button
                key={x.id}
                type="button"
                aria-pressed={!!extraTasks[x.id]}
                onClick={() => toggleExtraTask(x.id)}
                className={cn(
                  "flex min-h-10 items-center gap-1 rounded-full px-3 text-[13px] font-semibold transition-colors",
                  extraTasks[x.id]
                    ? "bg-secondary text-primary"
                    : "border border-border bg-card text-muted-foreground"
                )}
              >
                <Icon name={extraTasks[x.id] ? "check" : "add"} className="text-[16px]" /> {tr(x.label)}
              </button>
            ))}
          </div>
        </Surface>

        {error && <p className="text-base text-destructive">{error}</p>}

        <Button
          type="submit"
          size="lg"
          className="h-14 w-full text-base"
          disabled={submitting}
        >
          {submitting ? t("Scheduling...") : t("Schedule Service")}
        </Button>
      </form>
    </div>
  )
}
