import { formatPhone } from "@/lib/display"
import { BackButton } from "@/components/BackButton"
import { reportPhotos } from "@/lib/photos"
import { BilingualNote, pickText } from "@/lib/i18n/text"
import { LanguageToggle, useI18n, useT, tr, locale } from "@/lib/i18n"
import { VerdeMark } from "@/components/VerdeMark"
import * as React from "react"
import { useParams } from "react-router-dom"
import { doc, getDoc } from "firebase/firestore"
import { httpsCallable } from "firebase/functions"
import { Icon } from "@/components/olivio/Icon"
import { Pill, Surface } from "@/components/olivio/ui"
import { db, functions } from "@/lib/firebase"
import { inviteLink } from "@/lib/invite"
import type { ServiceJob } from "@/types"

// Public, unauthenticated page: anyone with the link (sent via the
// provider's Email/Text buttons) can view it. It only ever reads the job
// document itself - never the property or business docs, which hold
// things like gate codes - relying on the reportXxx snapshot fields that
// get written onto the job when it's marked completed. Firestore rules
// only allow `get` (never `list`) on completed jobs, so this can't be
// used to browse a business's jobs, only to open one you already have
// the (unguessable) link to.
export function JobReportPage() {
  const t = useT()
  const { setLang } = useI18n()
  const { jobId } = useParams()
  const [job, setJob] = React.useState<ServiceJob | null | undefined>(undefined)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!jobId) return
    let cancelled = false
    getDoc(doc(db, "jobs", jobId))
      .then((snap) => {
        if (cancelled) return
        if (!snap.exists()) {
          setJob(null)
          return
        }
        const loadedJob = { id: snap.id, ...snap.data() } as ServiceJob
        setJob(loadedJob)
        // Open in the customer's language unless this visitor already chose one.
        try {
          if (!localStorage.getItem("verde-lang") && loadedJob.reportLanguage) {
            setLang(loadedJob.reportLanguage)
          }
        } catch {
          // ignore
        }
        if (loadedJob.status === "completed") {
          // Fire-and-forget: lets the provider see whether/when this
          // report was actually opened (see functions/report-view.js).
          // Never blocks rendering and never surfaces an error to the
          // customer if it fails - viewing the report itself always
          // works regardless of whether this tracking call succeeds.
          httpsCallable(
            functions,
            "markReportViewed"
          )({ jobId }).catch(() => {})
        }
      })
      .catch(() => {
        if (!cancelled) setError(t("This report link isn't available right now."))
      })
    return () => {
      cancelled = true
    }
  }, [jobId])

  if (job === undefined && !error) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <span className="flex size-14 animate-pulse items-center justify-center rounded-full bg-primary text-primary-foreground">
          <VerdeMark className="size-7" />
        </span>
      </div>
    )
  }

  if (error || !job || job.status !== "completed") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-6 text-center">
        <VerdeMark className="size-8 text-primary" />
        <p className="font-semibold">{t("Report not available")}</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          {error ?? t("This link may be expired, or the service hasn't been marked complete yet.")}
        </p>
      </div>
    )
  }

  return <JobReportView job={job} />
}

/** The customer-facing report. Used by the public /report/:id page and, with
 * preview=true, by the gardener's "how your customer sees this" preview. */
export function JobReportView({ job, preview = false }: { job: ServiceJob; preview?: boolean }) {
  const t = useT()
  const { lang } = useI18n()
  // job.scheduledDate is a plain "YYYY-MM-DD" string. `new Date(str)`
  // parses that as UTC midnight, which in any timezone behind UTC
  // (all of the US) displays as the previous evening - a service done
  // "today" was showing as the day before. Appending a local midnight
  // time makes the browser parse it in local time instead.
  const dateStr = new Date(`${job.scheduledDate}T00:00:00`).toLocaleDateString(lang === "es" ? "es-US" : undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  })

  const isReady = job.report?.waterStatus === "ready"

  const photos = reportPhotos(job)
  const beforeAfter = photos.filter((p) => p.tag === "before" || p.tag === "after")
  const issues = photos.filter((p) => p.tag === "issue")
  const others = photos.filter((p) => !p.tag)
  const doneTasks = job.tasks.filter((x) => x.done)

  return (
    <div className={(preview ? "" : "min-h-dvh ") + "bg-background pb-10"}>
      {!preview && (
        <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-20">
          <BackButton backTo="/jobs" onlyWithHistory className="shadow-sm" />
        </div>
      )}
      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-deep-forest text-white">
              <VerdeMark className="size-6" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{t("Garden Service Report")}</p>
              <p className="font-display truncate text-[15px] font-semibold">
                {job.reportBusinessName || t("Your Garden Service Provider")}
              </p>
            </div>
          </div>
          {!preview && <LanguageToggle />}
        </div>

        <Surface className="flex flex-col gap-4 p-5">
          <div className="flex items-start gap-3">
            {job.report && (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                <Icon name="check_circle" filled className="text-[26px]" />
              </span>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-[22px] leading-7 font-bold">
                {job.report ? t("All Done & Looking Great") : t("Service Complete")}
              </h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {job.reportCustomerName || t("Customer")}
                {job.reportAddress ? ` \u00b7 ${job.reportAddress}` : ""}
              </p>
            </div>
          </div>

          {job.report && !isReady && (
            <p className="flex items-center gap-2 rounded-lg bg-warning-container px-3 py-2 text-sm font-medium text-[#8A5413]">
              <Icon name="schedule" className="text-[18px]" />
              {t("Wait")} {job.report.waitHours || "a few"} {t("hours before using the area.")}
            </p>
          )}

          {others.length > 0 && (
            <div className={others.length === 1 ? "" : "grid grid-cols-2 gap-2"}>
              {others.map((p) => (
                <figure key={p.url} className="flex flex-col gap-1">
                  <a href={p.url} target="_blank" rel="noreferrer">
                    <img
                      src={p.url}
                      alt={p.caption || t("Garden photo")}
                      className={
                        others.length === 1
                          ? "aspect-video w-full rounded-xl object-cover"
                          : "aspect-square w-full rounded-xl object-cover"
                      }
                    />
                  </a>
                  {p.caption && <figcaption className="text-xs text-muted-foreground">{p.caption}</figcaption>}
                </figure>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Icon name="schedule" className="text-[18px]" />
              {dateStr}
              {job.completedAt &&
                ` \u00b7 ${new Date(job.completedAt).toLocaleTimeString(locale(), {
                  hour: "numeric",
                  minute: "2-digit",
                })}`}
            </span>
            {job.reportTechnicianName && (
              <span className="shrink-0 font-medium text-foreground">{job.reportTechnicianName}</span>
            )}
          </div>
        </Surface>

        {beforeAfter.length > 0 && (
          <Surface className="flex flex-col gap-3">
            <h3 className="font-display text-lg font-semibold">{t("Before & After")}</h3>
            <div className="grid grid-cols-2 gap-2">
              {beforeAfter.map((p) => (
                <figure key={p.url} className="flex flex-col gap-1">
                  <a href={p.url} target="_blank" rel="noreferrer">
                    <img src={p.url} alt={p.caption || ""} className="aspect-[4/5] w-full rounded-xl object-cover" />
                  </a>
                  <figcaption className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{p.tag === "before" ? t("Before") : t("After")}</span>
                    {p.caption ? ` \u00b7 ${p.caption}` : ""}
                  </figcaption>
                </figure>
              ))}
            </div>
          </Surface>
        )}

        {issues.length > 0 && (
          <Surface className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold">{t("Recommendation")}</h3>
              <Pill tone="warning">{t("Needs attention")}</Pill>
            </div>
            {issues.map((p) => (
              <div key={p.url} className="flex gap-3">
                <a href={p.url} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={p.url} alt={p.caption || ""} className="size-20 rounded-xl object-cover" />
                </a>
                <p className="text-sm text-muted-foreground">{p.caption || t("We noticed something worth a look on this visit.")}</p>
              </div>
            ))}
          </Surface>
        )}

        {job.report && (
          <Surface className="flex flex-col gap-4">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold">{t("Services Performed")}</h3>
                {job.tasks.length > 0 && (
                  <span className="text-sm font-medium text-primary tabular">
                    {doneTasks.length} {t("of")} {job.tasks.length} {t("done")}
                  </span>
                )}
              </div>
              {doneTasks.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {doneTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-background px-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Icon name="check" className="text-[16px]" />
                        </span>
                        <span className="text-[15px] font-medium">{tr(task.label)}</span>
                      </div>
                      <span className="text-xs font-medium whitespace-nowrap text-primary">{t("Done")}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">—</p>
              )}
            </div>
            <div>
              <h3 className="font-display mb-3 text-lg font-semibold">{t("Tools & Equipment")}</h3>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-background p-3">
                <span className="text-[15px] font-medium">
                  {job.report.equipmentStatus === "running"
                    ? t("Mower, tools & equipment")
                    : job.report.attentionNotes
                      ? pickText(job.report.attentionNotes, job.attentionNotesI18n, lang).shown
                      : t("See technician for details")}
                </span>
                <Pill tone={job.report.equipmentStatus === "running" ? "sage" : "warning"}>
                  {job.report.equipmentStatus === "running" ? t("Running Smoothly") : t("Needs Attention")}
                </Pill>
              </div>
            </div>
          </Surface>
        )}

        {job.notes && (
          <Surface className="flex flex-col gap-2">
            <h3 className="font-display text-lg font-semibold">{t("Comments")}</h3>
            <BilingualNote text={job.notes} tr={job.notesI18n} className="text-[15px] text-muted-foreground" />
          </Surface>
        )}

        <Surface>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">{t("Service Type")}</p>
              <p className="font-medium">{tr(job.serviceType)}</p>
            </div>
            {job.invoiceRef && (
              <div>
                <p className="text-xs text-muted-foreground">{t("Invoice")}</p>
                <p className="font-mono font-medium">{job.invoiceRef}</p>
              </div>
            )}
          </div>
        </Surface>

        {!job.ownerId && job.reportInviteCode && (
          <Surface className="flex flex-col items-center gap-2 bg-secondary p-5 text-center">
            <h3 className="font-display text-lg font-semibold">{t("Want to see reports like this anytime?")}</h3>
            <p className="text-sm text-muted-foreground">
              {t("Create a free Olivio account to view your service history, photos, and upcoming visits from")}{" "}
              {job.reportBusinessName ? job.reportBusinessName : "your provider"} {t("whenever you want.")}
            </p>
            <a
              href={inviteLink(job.reportInviteCode, lang)}
              className="mt-1 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground"
            >
              {t("Join Olivio - it's free")}
            </a>
            <p className="text-xs text-muted-foreground">
              {t("Your invite code:")} <span className="font-mono font-semibold">{job.reportInviteCode}</span>
            </p>
          </Surface>
        )}

        <div className="flex flex-col items-center gap-1.5 px-2 pt-1 text-center">
          <p className="text-xs text-muted-foreground">
            {job.reportBusinessName ? t("Sent by {name}", { name: job.reportBusinessName }) : t("Thanks for your business!")}
            {job.reportBusinessPhone ? ` \u00b7 ${formatPhone(job.reportBusinessPhone)}` : ""}
          </p>
          <a
            href="https://verde-gardener-app.web.app"
            className="flex items-center gap-1 text-xs font-semibold text-primary"
          >
            <VerdeMark className="size-3" />
            {t("Powered by Olivio")}
          </a>
        </div>
      </div>
    </div>
  )
}
