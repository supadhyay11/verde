import { tr } from "@/lib/i18n"
import type { JobStatus } from "@/types"
import { Pill } from "@/components/olivio/ui"

const STATUS_CONFIG: Record<
  JobStatus,
  { label: string; tone: "sage" | "info" | "warning" | "neutral" }
> = {
  pending: { label: "Pending", tone: "warning" },
  "in-progress": { label: "In Progress", tone: "info" },
  completed: { label: "Completed", tone: "sage" },
  scheduled: { label: "Scheduled", tone: "neutral" },
}

export function StatusBadge({
  status,
  overdue = false,
  className,
}: {
  status: JobStatus
  /** Provider screens only: the time slot passed and nobody started the job. */
  overdue?: boolean
  className?: string
}) {
  const config = overdue ? { label: "Overdue", tone: "error" as const } : STATUS_CONFIG[status]
  return (
    <Pill tone={config.tone} className={className}>
      {tr(config.label)}
    </Pill>
  )
}
