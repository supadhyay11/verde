import { cn } from "@/lib/utils"
import { ICON_CODEPOINTS } from "@/lib/icon-codepoints"

/** Material Symbols icon from the bundled subset font (see index.css `.ms`).
 * Pass the Material Symbols name, e.g. <Icon name="autorenew" />. */
export function Icon({
  name,
  filled = false,
  className,
}: {
  name: string
  filled?: boolean
  className?: string
}) {
  const cp = ICON_CODEPOINTS[name]
  return (
    <span aria-hidden="true" className={cn("ms text-[20px]", filled && "ms-filled", className)}>
      {cp ? String.fromCodePoint(cp) : ""}
    </span>
  )
}
