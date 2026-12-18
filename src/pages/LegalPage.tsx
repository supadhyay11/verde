import { BackButton } from "@/components/BackButton"
import { Link } from "react-router-dom"
import { VerdeMark } from "@/components/VerdeMark"

// Public pages (no login) required for the App Store / Google Play listings:
// Privacy Policy, Terms of Service and Support. Plain English, English only
// for now. Have counsel review before launch.
type Kind = "privacy" | "terms" | "support"

const UPDATED = "December 17, 2026"
const EMAIL = "support@dayolabs.com"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Privacy() {
  return (
    <>
      <p>
        Olivio is a service app for landscaping and gardening businesses and their customers, made by DayoLabs
        (&ldquo;we&rdquo;). This policy explains what we collect, why, and your choices.
      </p>
      <Section title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>Account details: name, email address and/or phone number, and your role (business admin, technician or customer).</li>
          <li>Business details: business name, address, phone, logo, hours, and the Venmo and Zelle details you choose to show on invoices.</li>
          <li>Customer and job details the business enters: customer names, service addresses, contact details, visit notes, schedules, report photos, invoices and messages.</li>
          <li>Device details needed to send push notifications, and basic technical logs used to keep the service running and secure.</li>
        </ul>
      </Section>
      <Section title="How we use it">
        <p>
          To run the app: sign you in, schedule visits, send service reports, invoices and messages, show routes, translate
          messages between English and Spanish, send notifications, provide support, and protect against abuse. We do not sell
          your personal information and we do not use it for advertising.
        </p>
      </Section>
      <Section title="Who we share it with">
        <p>
          Within a business, people see only what their role allows (technicians see their assigned jobs). We use service
          providers to operate Olivio, such as Google Cloud and Firebase (hosting, database, sign-in, file storage),
          email and text-message delivery, maps, translation and payment providers (Apple, Google and Stripe for
          subscriptions). They process data only to provide their service to us. We may disclose information if the law requires it.
        </p>
      </Section>
      <Section title="Customer payments">
        <p>
          Olivio does not process payments between a business and its customers. Invoices show the business&rsquo;s Venmo or
          Zelle details so customers can pay the business directly, and the business marks invoices paid.
        </p>
      </Section>
      <Section title="Retention and deletion">
        <p>
          We keep data while your account is active. You can delete your account from Profile &rarr; Delete Account. If you are
          the only admin of a business, this also deletes that business&rsquo;s customers, jobs and messages. You can also email {EMAIL} to
          ask us to delete or export your data.
        </p>
      </Section>
      <Section title="Security">
        <p>Data is encrypted in transit and stored with Google Cloud. No system is perfectly secure, so please use a strong password.</p>
      </Section>
      <Section title="Children">
        <p>Olivio is not directed to children under 13 and we do not knowingly collect their information.</p>
      </Section>
      <Section title="Changes and contact">
        <p>We will post changes here and update the date above. Questions: {EMAIL}.</p>
      </Section>
    </>
  )
}

function Terms() {
  return (
    <>
      <p>By using Olivio you agree to these terms. If you use it for a business, you confirm you can bind that business.</p>
      <Section title="The service">
        <p>
          Olivio helps landscaping and gardening businesses schedule work, send reports and invoices and message customers.
          We may improve or change features over time.
        </p>
      </Section>
      <Section title="Your account">
        <p>
          Keep your sign-in details private and give us accurate information. You are responsible for activity on your
          account and for the technicians you add. You are responsible for the customer information you enter and for having
          the right to use it.
        </p>
      </Section>
      <Section title="Free trial and plans">
        <p>
          New businesses get a 30-day free trial. After the trial, an account without an active plan becomes read-only: you
          can still view your data, but cannot add or change customers, jobs, invoices or messages until you subscribe. Pro
          includes up to 3 technicians and Premium up to 10. Subscriptions bought in the App Store or Google Play are billed
          and managed by Apple or Google and renew until cancelled in your store settings. Card subscriptions bought on the
          web are billed by Stripe. Prices are shown in the app and may change with notice before your next renewal.
        </p>
      </Section>
      <Section title="Invoices and payments">
        <p>
          Olivio only displays invoices and payment details. Customers pay the business directly (for example through Venmo or
          Zelle). We are not a party to those payments and are not responsible for them.
        </p>
      </Section>
      <Section title="Acceptable use">
        <p>Do not misuse the service, attempt to access other businesses&rsquo; data, send unlawful or abusive content, or interfere with its operation.</p>
      </Section>
      <Section title="Disclaimer and liability">
        <p>
          Olivio is provided &ldquo;as is&rdquo; without warranties. To the extent the law allows, DayoLabs is not liable for indirect or
          consequential losses, and our total liability is limited to the amount you paid us in the 12 months before the claim.
        </p>
      </Section>
      <Section title="Ending your account">
        <p>You may delete your account at any time in the app. We may suspend accounts that break these terms.</p>
      </Section>
      <Section title="Contact">
        <p>{EMAIL}</p>
      </Section>
    </>
  )
}

function Support() {
  return (
    <>
      <p>We&rsquo;re happy to help. Email us at <a className="font-semibold text-primary underline" href={`mailto:${EMAIL}`}>{EMAIL}</a> and we&rsquo;ll reply as soon as we can.</p>
      <Section title="Quick answers">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Adding a technician:</strong> Profile &rarr; Team &rarr; add their name and phone number. They sign in
            with a text-message code.
          </li>
          <li>
            <strong>Changing or cancelling a plan:</strong> Profile &rarr; Plan &amp; Subscription. App Store and Google Play
            subscriptions are cancelled in your store settings.
          </li>
          <li>
            <strong>Getting paid:</strong> add your Venmo and Zelle details in Profile &rarr; Payments. They appear on your invoices.
          </li>
          <li>
            <strong>Deleting your account or data:</strong> Profile &rarr; Delete Account, or email us.
          </li>
        </ul>
      </Section>
    </>
  )
}

export function LegalPage({ kind }: { kind: Kind }) {
  const title = kind === "privacy" ? "Privacy Policy" : kind === "terms" ? "Terms of Service" : "Support"
  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-5 py-8 text-[15px] leading-relaxed">
        <BackButton backTo="/login" className="-mb-2" />
        <Link to="/login" className="flex items-center gap-2 text-primary">
          <VerdeMark className="size-8" />
          <span className="font-display text-xl font-semibold">Olivio</span>
        </Link>
        <div>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          {kind !== "support" && <p className="text-sm text-muted-foreground">Last updated {UPDATED}</p>}
        </div>
        {kind === "privacy" ? <Privacy /> : kind === "terms" ? <Terms /> : <Support />}
        <nav className="flex gap-4 border-t border-border pt-4 text-sm font-semibold text-primary">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/support-info">Support</Link>
        </nav>
      </div>
    </div>
  )
}
