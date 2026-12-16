import { VerdeMark } from "@/components/VerdeMark"
import { Icon } from "@/components/olivio/Icon"
import { useNavigate } from "react-router-dom"

export function TopBar({
  title = "Verde",
  showLogo = true,
  showBack = false,
  backTo = "/jobs",
  initials,
}: {
  title?: string
  showLogo?: boolean
  showBack?: boolean
  /** Where to go if there's no in-app history to go back to - see
   * handleBack below. Defaults to the Jobs tab, which every signed-in
   * user has. */
  backTo?: string
  initials?: string
}) {
  const navigate = useNavigate()

  function handleBack() {
    // Installed as a home-screen app (standalone display mode), there's
    // no Safari back button or edge-swipe gesture at all - this button
    // is the ONLY way back, and it has to work every time. navigate(-1)
    // alone isn't reliable here: iOS can reload the app's whole webview
    // in the background, or someone can open it fresh from the home
    // screen icon straight onto a detail route (no intermediate list
    // screen in this session's history yet) - either way there's
    // nothing for "-1" to go back to, and it silently does nothing,
    // which looks exactly like "this screen has no working back button".
    // React Router's history keeps a running `idx` in window.history.state;
    // idx of 0 (or missing) means this is the first entry in the current
    // session, so there's nowhere to actually go back to - fall back to
    // a known parent screen instead of a dead button.
    const idx = (window.history.state as { idx?: number } | null)?.idx
    if (typeof idx === "number" && idx > 0) {
      navigate(-1)
    } else {
      navigate(backTo)
    }
  }

  return (
    <header className="sticky top-0 z-10 flex items-center justify-between bg-background/95 px-4 py-3 backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        {showBack && (
          <button
            onClick={handleBack}
            className="-ml-1 flex size-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-accent"
          >
            <Icon name="chevron_left" className="text-[22px]" />
          </button>
        )}
        {showLogo && !showBack && (
          <span className="flex size-8 items-center justify-center rounded-full bg-deep-forest text-white">
            <VerdeMark className="size-4" />
          </span>
        )}
        <h1 className="font-display text-[17px] leading-[22px] font-semibold tracking-tight text-foreground">
          {title}
        </h1>
      </div>
      <div className="flex items-center gap-3">
        {initials ? (
          <span
            role="img"
            aria-label={initials}
            className="flex size-10 items-center justify-center rounded-full bg-deep-forest text-[15px] font-semibold text-white"
          >
            {initials}
          </span>
        ) : (
          <button
            type="button"
            aria-label="Notifications"
            className="flex size-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-accent"
          >
            <Icon name="notifications" className="text-[22px]" />
          </button>
        )}
      </div>
    </header>
  )
}
