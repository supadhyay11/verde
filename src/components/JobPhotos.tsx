import * as React from "react"
import { Loader2 } from "lucide-react"
import { Icon } from "@/components/olivio/Icon"
import { FilterChips } from "@/components/olivio/ui"
import { useT } from "@/lib/i18n"
import { MAX_JOB_PHOTOS, photoDetails, type PhotoDetail, type PhotoTag } from "@/lib/photos"
import type { ServiceJob } from "@/types"

type Filter = "all" | "beforeafter" | "issues"

const TAGS: { id: PhotoTag; label: string }[] = [
  { id: "before", label: "Before" },
  { id: "after", label: "After" },
  { id: "issue", label: "Issue" },
]

/** Photo capture + per-photo details for a visit: take or pick several photos,
 * tag each Before / After / Issue, add a caption, and choose which ones go on
 * the customer's report. */
export function JobPhotos({
  job,
  uploading,
  onPick,
  onRemove,
  onChange,
}: {
  job: ServiceJob
  uploading: boolean
  onPick: (files: File[]) => void
  onRemove: (url: string) => void
  onChange: (notes: NonNullable<ServiceJob["photoNotes"]>) => void
}) {
  const t = useT()
  const [filter, setFilter] = React.useState<Filter>("all")
  const cameraRef = React.useRef<HTMLInputElement>(null)
  const galleryRef = React.useRef<HTMLInputElement>(null)
  const all = photoDetails(job)
  const room = MAX_JOB_PHOTOS - all.length
  const shown = all.filter((p) =>
    filter === "all" ? true : filter === "issues" ? p.tag === "issue" : p.tag === "before" || p.tag === "after"
  )

  function update(url: string, patch: Partial<PhotoDetail>) {
    const rest = (job.photoNotes ?? []).filter((n) => n.url !== url)
    const cur = all.find((p) => p.url === url) ?? { url }
    const next = { ...cur, ...patch }
    // Drop keys that are empty so the saved list stays small.
    const clean: PhotoDetail = { url }
    if (next.tag) clean.tag = next.tag
    if (next.caption?.trim()) clean.caption = next.caption.trim()
    if (next.hidden) clean.hidden = true
    onChange(clean.tag || clean.caption || clean.hidden ? [...rest, clean] : rest)
  }

  function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, Math.max(room, 0))
    if (files.length) onPick(files)
    e.target.value = ""
  }

  return (
    <div className="flex flex-col gap-3">
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFiles} />
      <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} />

      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-xl font-semibold">{t("Job Photos")}</h3>
          <p className="text-sm text-muted-foreground tabular">
            {all.length} / {MAX_JOB_PHOTOS} {t("photos")}
          </p>
        </div>
        {room > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => galleryRef.current?.click()}
              aria-label={t("Choose from gallery")}
              className="flex min-h-10 items-center gap-1 rounded-full border border-border bg-card px-3 text-[13px] font-semibold text-primary disabled:opacity-60"
            >
              <Icon name="image" className="text-[18px]" /> {t("Gallery")}
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={() => cameraRef.current?.click()}
              className="flex min-h-10 items-center gap-1 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-60"
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <Icon name="add_a_photo" className="text-[18px]" />}
              {t("Capture")}
            </button>
          </div>
        )}
      </div>

      {all.length > 0 && (
        <FilterChips
          label={t("Photo filter")}
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: `${t("All")} (${all.length})` },
            { id: "beforeafter", label: t("Before / After") },
            { id: "issues", label: `${t("Issues")} (${all.filter((p) => p.tag === "issue").length})` },
          ]}
        />
      )}

      {all.length === 0 && (
        <button
          type="button"
          onClick={() => cameraRef.current?.click()}
          className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-card p-8 text-primary"
        >
          <Icon name="add_a_photo" className="text-[32px]" />
          <span className="text-sm font-semibold">{t("Take photos of the work")}</span>
          <span className="text-xs text-muted-foreground">{t("Add as many as you need - before, after, and any issues.")}</span>
        </button>
      )}

      {shown.map((p) => (
        <div key={p.url} className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="relative">
            <img src={p.url} alt="" className="aspect-[16/10] w-full object-cover" />
            {p.tag && (
              <span
                className={
                  "absolute top-3 left-3 rounded-full px-3 py-1 text-xs font-semibold " +
                  (p.tag === "issue" ? "bg-warning-container text-on-warning-container" : "bg-card/95 text-foreground")
                }
              >
                {t(TAGS.find((x) => x.id === p.tag)!.label)}
              </span>
            )}
            <button
              type="button"
              aria-label={t("Remove")}
              onClick={() => onRemove(p.url)}
              className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full bg-card/95 text-foreground"
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          </div>
          <div className="flex flex-col gap-3 p-3">
            <input
              defaultValue={p.caption ?? ""}
              onBlur={(e) => {
                if ((e.target.value.trim() || "") !== (p.caption ?? "")) update(p.url, { caption: e.target.value })
              }}
              placeholder={t("Add a caption (the customer sees this)")}
              className="min-h-10 w-full rounded-lg border border-border bg-background px-3 text-[15px] outline-none focus:border-primary"
            />
            <div className="flex flex-wrap gap-2">
              {TAGS.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  aria-pressed={p.tag === tag.id}
                  onClick={() => update(p.url, { tag: p.tag === tag.id ? undefined : tag.id })}
                  className={
                    "min-h-9 rounded-full px-4 text-[13px] font-medium transition-colors " +
                    (p.tag === tag.id ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground")
                  }
                >
                  {t(tag.label)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => update(p.url, { hidden: !p.hidden })}
              className="flex items-center justify-between gap-3 border-t border-border pt-3 text-left"
            >
              <span className="text-sm text-muted-foreground">{t("Include in customer service report")}</span>
              <Icon
                name={p.hidden ? "visibility_off" : "check_circle"}
                filled={!p.hidden}
                className={"text-[24px] " + (p.hidden ? "text-muted-foreground" : "text-primary")}
              />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
