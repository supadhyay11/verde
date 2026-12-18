import { VerdeMark } from "@/components/VerdeMark"
import { BackButton } from "@/components/BackButton"

export function TopBar({
  title = "Olivio",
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
  return (
    <header className="sticky top-0 z-10 flex items-center justify-between bg-background/95 px-4 py-3 backdrop-blur-md">
      <div className="flex items-center gap-2.5">
        {showBack && (
          <BackButton backTo={backTo} className="-ml-1" />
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
        ) : null}
      </div>
    </header>
  )
}
