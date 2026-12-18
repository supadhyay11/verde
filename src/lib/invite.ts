/** Shared helpers for inviting a property's customer to create their own
 * Olivio owner account - used both from the Customers list (CustomersPage)
 * and from the job report send flow (JobDetailPage / JobReportPage), so the
 * link format and message copy stay identical everywhere they're built. */

/** Public sign-up link for a specific invite code - scanning the QR or
 * following a "Send Invite" link drops the customer straight onto the
 * owner sign-up tab with the code pre-filled. */
export function inviteLink(code: string, lang: "en" | "es" = "en"): string {
  return `https://verde-gardener-app.web.app/signup?code=${encodeURIComponent(code)}&lang=${lang}`
}

export function inviteMessage(
  businessName: string | undefined,
  code: string,
  lang: "en" | "es" = "en"
): string {
  if (lang === "es") {
    const quien = businessName ? `${businessName} en ` : ""
    return `¡Hola! ${quien}Olivio le tiene registrado para seguir su servicio de jardinería en línea. Cree su cuenta aquí: ${inviteLink(code, "es")} (código de invitación: ${code}). Consejo: en iPhone, toque Compartir y luego "Añadir a pantalla de inicio".`
  }
  const who = businessName ? `${businessName} on ` : ""
  // The "Add to Home Screen" tip is deliberately short here - this same
  // message goes out over SMS too, where every extra character counts
  // toward the segment limit. The auto-sent invite email (see
  // functions/send-invite-email.js) has room for the fuller version with
  // step-by-step instructions.
  return `Hi! ${who}Olivio has you set up to track your garden service online. Create your account here: ${inviteLink(code, "en")} (invite code: ${code}). Tip: on iPhone, tap Share then "Add to Home Screen" for the best experience.`
}

const IS_IOS = typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent)

/** Builds an `sms:` link that actually pre-fills both the recipient and the
 * message body. iOS and Android disagree on how the body param is
 * separated from the phone number - iOS wants `sms:PHONE&body=...` (no
 * `?`), Android wants `sms:PHONE?body=...`. Getting this wrong doesn't
 * error, it just silently drops the phone number and opens a blank
 * compose screen with the text still filled in, which looks like "it
 * didn't pick up the number" rather than an obvious bug. */
export function smsLink(phone: string, body: string): string {
  const separator = IS_IOS ? "&" : "?"
  return `sms:${phone}${separator}body=${encodeURIComponent(body)}`
}

/** The text message that goes with an invoice link. */
export function invoiceTextMessage(
  lang: "en" | "es",
  customer: string,
  business: string,
  amount: string,
  link: string
): string {
  return lang === "es"
    ? `Hola ${customer}, su factura de ${business} por ${amount} está lista: ${link}`
    : `Hi ${customer}, your invoice from ${business} for ${amount} is ready: ${link}`
}

/** Heads-up text sent from the admin's own phone when they add a technician. */
export function technicianWelcomeMessage(lang: "en" | "es", name: string): string {
  const link = "https://verde-gardener-app.web.app/login"
  return lang === "es"
    ? `Hola ${name}, lo agregué al equipo en Olivio. Abra ${link}, toque "Técnico (teléfono)" e ingrese este número. Le llegará un código de 6 dígitos para entrar.`
    : `Hi ${name}, I added you to the team on Olivio. Open ${link}, tap "Technician (phone)" and enter this number. You'll get a 6-digit code by text to sign in.`
}
