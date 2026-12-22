import { nameInitials } from "@/lib/display"
import { useT, tr, locale } from "@/lib/i18n"
import { Link } from "react-router-dom"
import { StatusBadge } from "@/components/StatusBadge"
import { TopBar } from "@/components/TopBar"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Surface } from "@/components/olivio/ui"
import { money as fullMoney, isThisMonth } from "@/lib/invoice-view"
import { mapsLink } from "@/lib/maps"
import { isBizAdmin, useAuth } from "@/lib/auth-context"
import { useJobsStore } from "@/lib/jobs-store"
import { isJobOverdue, localDateIso, localTodayIso } from "@/lib/date"


const MS_PER_DAY = 86_400_000
const OVERDUE_INVOICE_AFTER_DAYS = 14

function money(n: number) {
  return n.toLocaleString(locale(), {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
}

function toMillis(value: unknown): number {
  if (!value) return 0
  if (typeof value === "string") {
    const n = new Date(value).getTime()
    return Number.isNaN(n) ? 0 : n
  }
  if (typeof value === "object" && value !== null && "toMillis" in value) {
    try {
      return (value as { toMillis: () => number }).toMillis()
    } catch {
      return 0
    }
  }
  return 0
}

function daysSince(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / MS_PER_DAY)
}

function timeMinutes(t: string) {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?/i.exec(t.trim())
  if (!m) return 0
  let h = Number(m[1]) % 12
  if (m[3]?.toUpperCase() === "PM") h += 12
  return h * 60 + Number(m[2])
}

export function DashboardPage() {
  const t = useT()
  const { user } = useAuth()
  const { jobs, properties, invoices, messages, getProperty, getUser } = useJobsStore()

  const isProvider = user?.role === "provider"
  const firstName = user?.name.split(" ")[0]
  const initials = nameInitials(user?.name)

  const hour = new Date().getHours()
  const greeting = hour < 12 ? t("Good morning,") : hour < 18 ? t("Good afternoon,") : t("Good evening,")
  const todayIso = localTodayIso()
  const dateLabel = new Date(`${todayIso}T00:00:00`).toLocaleDateString(locale(), {
    weekday: "long",
    month: "short",
    day: "numeric",
  })

  const activeJobs = jobs.filter((j) => j.status !== "completed")
  const completedCount = jobs.filter((j) => j.status === "completed").length

  if (!isProvider) {
    const upcoming = activeJobs
      .slice()
      .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))[0]
    return (
      <div className="flex min-h-full flex-col bg-background">
        <TopBar initials={initials} />
        <div className="flex flex-col gap-5 px-4 py-5">
          <div>
            <h1 className="font-display text-[30px] leading-9 font-bold tracking-tight">
              {greeting} {firstName}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{t("Here's the status of your garden.")}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Surface>
              <p className="text-sm text-muted-foreground">{t("Upcoming Visits")}</p>
              <p className="font-display mt-1 text-[28px] leading-8 font-bold">{activeJobs.length}</p>
            </Surface>
            <Surface>
              <p className="text-sm text-muted-foreground">{t("Completed")}</p>
              <p className="font-display mt-1 text-[28px] leading-8 font-bold text-primary">{completedCount}</p>
            </Surface>
          </div>
          {upcoming && (
            <Surface className="flex flex-col gap-1">
              <p className="text-sm text-muted-foreground">{t("Next Visit")}</p>
              <p className="font-display text-lg font-semibold">
                {new Date(`${upcoming.scheduledDate}T00:00:00`).toLocaleDateString(locale(), {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </p>
              <p className="text-sm text-muted-foreground">
                {tr(upcoming.serviceType)} {"\u00b7"} {upcoming.scheduledTime}
              </p>
            </Surface>
          )}
          <Link
            to="/jobs"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground"
          >
            {t("View Service History")}
          </Link>
        </div>
      </div>
    )
  }

  // ---- Provider ----
  const todaysJobs = jobs.filter((j) => j.scheduledDate === todayIso)
  const doneToday = jobs.filter((j) => {
    if (j.status !== "completed") return false
    const d = j.completedAt ? localDateIso(new Date(j.completedAt)) : j.scheduledDate
    return d === todayIso
  })
  const inProgress = todaysJobs.filter((j) => j.status === "in-progress")
  const remaining = todaysJobs.filter((j) => j.status !== "completed" && j.status !== "in-progress")
  const total = doneToday.length + inProgress.length + remaining.length
  const pct = (n: number) => (total === 0 ? 0 : (n / total) * 100)
  const donePct = Math.round(pct(doneToday.length))

  const upNext = todaysJobs
    .filter((j) => j.status !== "completed")
    .sort((a, b) => timeMinutes(a.scheduledTime) - timeMinutes(b.scheduledTime))[0]
  const upNextProp = upNext ? getProperty(upNext.propertyId) : undefined
  const upNextTech = upNext ? getUser(upNext.technicianId) : undefined

  const collected = invoices
    .filter((i) => i.status === "paid" && isThisMonth(i.paidAt))
    .reduce((sum, i) => sum + i.amount, 0)
  const unpaid = invoices.filter((i) => i.status === "unpaid" && !(i.scheduledSendAt && !i.sentAt))
  const outstanding = unpaid.reduce((sum, i) => sum + i.amount, 0)
  // Needs attention: invoices unpaid past the due window, jobs whose day passed
  // without being completed, and customer messages not yet read.
  type AttentionItem = { key: string; to: string; title: string; detail: string; badge: string; tone: "error" | "warning" | "info" }
  const attention: AttentionItem[] = []
  for (const inv of unpaid
    .filter((i) => daysSince(i.createdAt) > OVERDUE_INVOICE_AFTER_DAYS)
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt))) {
    attention.push({
      key: `inv-${inv.id}`,
      to: `/billing/invoices/${inv.id}`,
      title: inv.snapCustomerName || t("Customer"),
      detail: fullMoney(inv.amount),
      badge: t("{n}d unpaid", { n: daysSince(inv.createdAt) }),
      tone: "error",
    })
  }
  if (isBizAdmin(user)) {
    for (const j of jobs
      .filter((j) => j.status !== "completed" && j.scheduledDate < todayIso)
      .sort((x, y) => x.scheduledDate.localeCompare(y.scheduledDate))) {
      attention.push({
        key: `job-${j.id}`,
        to: `/jobs/${j.id}`,
        title: getProperty(j.propertyId)?.customerName ?? t("Customer"),
        detail: `${tr(j.serviceType)} \u00b7 ${new Date(`${j.scheduledDate}T00:00:00`).toLocaleDateString(locale(), { month: "short", day: "numeric" })}`,
        badge: t("Missed job"),
        tone: "warning",
      })
    }
  }
  const lastReadAt = user?.lastReadAt ?? {}
  for (const prop of properties) {
    const readMillis = lastReadAt[prop.id] ? toMillis(lastReadAt[prop.id]) : 0
    const unread = messages.filter(
      (m) => m.propertyId === prop.id && m.senderId !== user?.id && toMillis(m.createdAt) > readMillis
    )
    if (unread.length === 0) continue
    attention.push({
      key: `msg-${prop.id}`,
      to: `/chat/${prop.id}`,
      title: prop.customerName,
      detail: unread.length === 1 ? t("1 unread message") : t("{n} unread messages", { n: unread.length }),
      badge: t("New message"),
      tone: "info",
    })
  }
  const attentionTotal = attention.length
  attention.splice(6)

  return (
    <div className="flex min-h-full flex-col bg-background">
      <TopBar initials={initials} />
      <div className="flex flex-col gap-6 px-4 py-5">
        <div>
          <h1 className="font-display text-[30px] leading-9 font-bold tracking-tight">
            {greeting} {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {dateLabel} {"\u00b7"} {properties.length === 1 ? t("1 customer") : t("{n} customers", { n: properties.length })}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/jobs/new"
              className="inline-flex min-h-10 items-center gap-1 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground"
            >
              <Icon name="add" className="text-[18px]" /> {t("Schedule")}
            </Link>
            <Link
              to="/customers"
              className="inline-flex min-h-10 items-center gap-1 rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-primary"
            >
              <Icon name="person_add" className="text-[18px]" /> {t("Add Customer")}
            </Link>
          </div>
        </div>

        <Surface className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">{t("Today's Route Progress")}</p>
              <p className="font-display mt-1 text-[22px] leading-7 font-semibold">
                {total === 1 ? t("1 job scheduled") : t("{n} jobs scheduled", { n: total })}
              </p>
            </div>
            <Pill tone="sage">{t("{n}% done", { n: donePct })}</Pill>
          </div>
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-background">
            <div className="bg-primary" style={{ width: `${pct(doneToday.length)}%` }} />
            <div className="bg-info" style={{ width: `${pct(inProgress.length)}%` }} />
          </div>
          <p className="text-sm text-muted-foreground">
            {t("{a} completed \u00b7 {b} in progress \u00b7 {c} remaining", {
              a: doneToday.length,
              b: inProgress.length,
              c: remaining.length,
            })}
          </p>
          {isBizAdmin(user) && (
          <div className="mt-1 grid grid-cols-2 gap-4 border-t border-border pt-4">
            <Link to="/billing">
              <p className="text-sm text-muted-foreground">{t("Outstanding")}</p>
              <p className="font-display mt-0.5 text-xl font-semibold">{money(outstanding)}</p>
            </Link>
            <Link to="/billing">
              <p className="text-sm text-muted-foreground">{t("Collected this month")}</p>
              <p className="font-display mt-0.5 text-xl font-semibold text-primary">{money(collected)}</p>
            </Link>
          </div>
          )}
        </Surface>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl font-semibold">{t("Up Next")}</h2>
            <Link to="/jobs" className="text-sm font-medium text-primary">
              {t("All jobs")}
            </Link>
          </div>
          {upNext ? (
            <Surface className="flex flex-col gap-3 p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display truncate text-lg font-semibold">
                    {upNextProp?.customerName}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {upNext.scheduledTime} ({upNext.estMinutes} {t("min")})
                    {upNextTech ? ` \u00b7 ${upNextTech.name}` : ""}
                  </p>
                </div>
                <StatusBadge status={upNext.status} overdue={isJobOverdue(upNext)} />
              </div>
              <p className="text-[15px]">{tr(upNext.serviceType)}</p>
              {upNextProp?.address && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Icon name="directions" className="text-[18px]" /> {upNextProp.address}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                {upNextProp?.address ? (
                  <a
                    href={mapsLink(upNextProp.address)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                  >
                    <Icon name="directions" className="text-[18px]" /> {t("Directions")}
                  </a>
                ) : (
                  <span />
                )}
                <Link
                  to={`/jobs/${upNext.id}`}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-semibold"
                >
                  <Icon name="visibility" className="text-[18px]" /> {t("View Job")}
                </Link>
              </div>
            </Surface>
          ) : (
            <Surface className="text-center text-sm text-muted-foreground">
              {t("Nothing left on the schedule today.")}
            </Surface>
          )}
        </section>

        {attention.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold">{t("Needs attention")}</h2>
              <Pill tone="warning">{attentionTotal === 1 ? t("1 item") : t("{n} items", { n: attentionTotal })}</Pill>
            </div>
            <div className="flex flex-col gap-2">
              {attention.map((item) => (
                <Link
                  key={item.key}
                  to={item.to}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <div className="min-w-0">
                    <p className="font-display truncate text-[15px] font-semibold">{item.title}</p>
                    <p className="text-sm text-muted-foreground">{item.detail}</p>
                  </div>
                  <Pill tone={item.tone}>{item.badge}</Pill>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
