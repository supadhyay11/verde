import { useNavigate } from "react-router-dom"
import { Icon } from "@/components/olivio/Icon"
import { useT } from "@/lib/i18n"

/** True when this session has an earlier in-app screen to go back to. */
export function hasInAppHistory() {
  const idx = (window.history.state as { idx?: number } | null)?.idx
  return typeof idx === "number" && idx > 0
}

/**
 * Back that always works. Installed as a home-screen app there is no browser
 * back button or edge swipe, and the app can be opened straight onto a detail
 * screen, so `navigate(-1)` alone can silently do nothing. When there is no
 * earlier screen, fall back to a known parent (`backTo`).
 */
export function useGoBack(backTo: string) {
  const navigate = useNavigate()
  return () => {
    if (hasInAppHistory()) navigate(-1)
    else navigate(backTo, { replace: true })
  }
}

export function BackButton({
  backTo,
  className = "",
  onlyWithHistory = false,
}: {
  backTo: string
  className?: string
  /** Hide when there is nowhere in-app to go back to (public pages). */
  onlyWithHistory?: boolean
}) {
  const t = useT()
  const goBack = useGoBack(backTo)
  if (onlyWithHistory && !hasInAppHistory()) return null
  return (
    <button
      type="button"
      onClick={goBack}
      aria-label={t("Back")}
      className={`flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-accent ${className}`}
    >
      <Icon name="chevron_left" className="text-[22px]" />
    </button>
  )
}
