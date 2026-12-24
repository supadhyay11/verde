// Remembers which ad or link a visitor came from, so that when they sign up
// we can save it on their business and see sign-ups per campaign (same idea
// as Tadpool's src/lib/attribution.ts). Only ad-tag values from the link
// (utm_*, fbclid, gclid), the site that referred them, the page they landed
// on and the app they signed up from are kept; nothing about the person.
//
// The Olivio website (olivio.dayolabs.com) passes its own utm_* / fbclid
// tags into every sign-up link, so a visitor who came from an ad and then
// pressed "Start" still arrives here with the tags on the URL.

const KEY = "olivio_attribution"
const PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
] as const

// Our own hosts: a referrer from one of these says nothing about where the
// visitor really came from (the app moving between its own pages).
const OWN_APP_HOSTS = ["app.olivio.dayolabs.com", "verde-gardener-app.web.app", "verde-gardener-app.firebaseapp.com", "localhost"]

export interface Attribution {
  utm_source?: string
  utm_medium?: string
  utm_campaign?: string
  utm_content?: string
  utm_term?: string
  fbclid?: string
  gclid?: string
  /** Host of the outside page that sent them, e.g. olivio.dayolabs.com. */
  referrer?: string
  /** First app page they landed on, e.g. /signup. */
  landingPath?: string
  landedAt: string
}

export interface SignupSource extends Partial<Attribution> {
  /** Where the account was made: web, ios or android. */
  platform: "web" | "ios" | "android"
}

function isOwnHost(host: string) {
  return OWN_APP_HOSTS.some((h) => host === h || host.endsWith("." + h))
}

/** Call once when the app opens. */
export function captureAttribution() {
  try {
    const params = new URLSearchParams(window.location.search)
    const found: Partial<Attribution> = {}
    for (const key of PARAMS) {
      const value = params.get(key)
      if (value) found[key] = value.slice(0, 200)
    }
    const hasTags = Object.keys(found).length > 0
    const existing = window.localStorage.getItem(KEY)
    // Ad tags always win. Otherwise keep what we already have (the first
    // visit), and only note an outside referrer when we have nothing yet.
    if (!hasTags && existing) return
    const ref = document.referrer
    if (ref) {
      const host = new URL(ref).hostname
      if (!isOwnHost(host)) found.referrer = host.slice(0, 200)
    }
    if (!hasTags && !found.referrer) return
    found.landingPath = window.location.pathname.slice(0, 100)
    window.localStorage.setItem(KEY, JSON.stringify({ ...found, landedAt: new Date().toISOString() }))
  } catch {
    // Storage blocked or odd URL: tracking is best-effort.
  }
}

function platform(): SignupSource["platform"] {
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string }
  }).Capacitor
  if (!cap?.isNativePlatform?.()) return "web"
  return cap.getPlatform?.() === "android" ? "android" : "ios"
}

/** What to save on a new business: the remembered ad tags (if any) plus the
 * app it was made from. Never throws. */
export function getSignupSource(): SignupSource {
  let saved: Partial<Attribution> = {}
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw) saved = JSON.parse(raw) as Partial<Attribution>
  } catch {
    // ignore
  }
  try {
    return { ...saved, platform: platform() }
  } catch {
    return { ...saved, platform: "web" }
  }
}
