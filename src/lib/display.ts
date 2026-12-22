/** Two-letter avatar initials from a customer or business name. Skips "&",
 * "and" and a leading "The", so "Robert & Linda Chen" gives "RL" (not "R&"). */
export function nameInitials(name: string | undefined): string {
  const words = (name ?? "").split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w))
  const main = words.filter((w) => !/^(the|and|y)$/i.test(w))
  return (main.length > 0 ? main : words)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase()
}

/** Shows a US number as (650) 555-0142. Anything else is left as typed. */
export function formatPhone(phone: string): string {
  const m = /^(?:\+?1)?(\d{3})(\d{3})(\d{4})$/.exec(phone.replace(/[\s().-]/g, ""))
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : phone
}
