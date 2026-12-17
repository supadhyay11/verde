import * as React from "react"
import { cn } from "@/lib/utils"
import { Icon } from "@/components/olivio/Icon"

type Tone = "sage" | "info" | "warning" | "error" | "neutral"

const PILL_TONES: Record<Tone, string> = {
  sage: "bg-secondary text-secondary-foreground",
  info: "bg-info-container text-on-info-container",
  warning: "bg-warning-container text-on-warning-container",
  error: "bg-error-container text-on-error-container",
  neutral: "bg-background border border-border text-muted-foreground",
}

/** Small rounded status label ("On the way", "Paid", "Overdue"...). */
export function Pill({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-1 text-xs leading-4 font-semibold",
        PILL_TONES[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

/** Horizontally scrolling row of filter chips (All / Overdue / Paid...). */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  label: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-4 flex items-center gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"
    >
      {options.map((o) => {
        const active = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.id)}
            className={cn(
              "min-h-9 shrink-0 rounded-full px-3 text-[13px] leading-[18px] font-medium whitespace-nowrap transition-colors",
              active
                ? "bg-secondary text-secondary-foreground"
                : "border border-border bg-card text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** Pill-shaped segmented control (Jobs | Routes). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
  label: string
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="grid gap-1 rounded-full border border-border bg-card p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const active = o.id === value
        return (
          <button
            key={o.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.id)}
            className={cn(
              "min-h-10 rounded-full text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** White bordered card, the basic Olivio surface. */
export function Surface({
  className,
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)} {...rest}>
      {children}
    </div>
  )
}

/** Pill-shaped primary action ("+ New Job"). */
export function PillButton({
  icon,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: string }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex min-h-10 items-center gap-1 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-colors hover:bg-deep-forest",
        className
      )}
      {...rest}
    >
      {icon && <Icon name={icon} className="text-[18px]" />}
      {children}
    </button>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
}) {
  return (
    <div className="relative flex items-center">
      <Icon name="search" className="pointer-events-none absolute left-3.5 text-[20px] text-muted-foreground" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-h-11 w-full rounded-lg border border-border bg-card pr-3 pl-10 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
      />
    </div>
  )
}
