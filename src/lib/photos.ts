import type { ServiceJob } from "@/types"

/** A visit can carry up to this many photos. */
export const MAX_JOB_PHOTOS = 10

/** All photos on a visit, newest-format first. Older visits only have the
 * single `photoUrl`, or the retired before/after pair - those still show. */
export function jobPhotos(
  job: Pick<ServiceJob, "photoUrls" | "photoUrl" | "beforePhotoUrl" | "afterPhotoUrl">
): string[] {
  if (job.photoUrls?.length) return job.photoUrls
  if (job.photoUrl) return [job.photoUrl]
  return [job.beforePhotoUrl, job.afterPhotoUrl].filter((u): u is string => !!u)
}

export type PhotoTag = "before" | "after" | "issue"
export interface PhotoDetail {
  url: string
  tag?: PhotoTag
  caption?: string
  hidden?: boolean
}

/** Every photo on the visit with its tag / caption / hidden flag filled in. */
export function photoDetails(job: Pick<ServiceJob, "photoUrls" | "photoUrl" | "beforePhotoUrl" | "afterPhotoUrl" | "photoNotes">): PhotoDetail[] {
  const notes = job.photoNotes ?? []
  return jobPhotos(job).map((url) => ({ url, ...(notes.find((n) => n.url === url) ?? {}) }))
}

/** The photos the customer sees: everything not switched off. */
export function reportPhotos(job: Parameters<typeof photoDetails>[0]): PhotoDetail[] {
  return photoDetails(job).filter((p) => !p.hidden)
}

/** Shrink a phone photo before upload (max 1800px, JPEG). Phone photos can be
 * huge and the upload limit is 10 MB; falls back to the original if the
 * browser can't decode it. */
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale)
    const h = Math.round(bmp.height * scale)
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85))
    if (!blob) return file
    return new File([blob], "photo.jpg", { type: "image/jpeg" })
  } catch {
    return file
  }
}
