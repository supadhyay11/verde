import { BackButton } from "@/components/BackButton"
import { Link } from "react-router-dom"
import { VerdeMark } from "@/components/VerdeMark"
import { LanguageToggle, useI18n } from "@/lib/i18n"

// Public pages (no login) required for the App Store / Google Play listings:
// Privacy Policy, Terms of Service and Support, in English and Spanish (the
// language follows the app's language switch). The Spanish text matches the
// Spanish pages on olivio.dayolabs.com (/privacidad, /terminos, /soporte),
// written with "usted" like the rest of the app. The English version is the
// one that governs. Have counsel review before launch.
type Kind = "privacy" | "terms" | "support"

const UPDATED = "December 17, 2026"
const UPDATED_ES = "17 de diciembre de 2026"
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
          <li>Account details: name, email address and/or phone number, and your role (business admin, crew member or customer).</li>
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
          Within a business, people see only what their role allows (crew members see their assigned jobs). We use service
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
          account and for the crew members you add. You are responsible for the customer information you enter and for having
          the right to use it.
        </p>
      </Section>
      <Section title="Free trial and plans">
        <p>
          New businesses get a 30-day free trial. After the trial, an account without an active plan becomes read-only: you
          can still view your data, but cannot add or change customers, jobs, invoices or messages until you subscribe. Pro
          includes up to 3 crew members and Premium up to 10. Subscriptions bought in the App Store or Google Play are billed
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
            <strong>Adding a crew member:</strong> Profile &rarr; Team &rarr; add their name and phone number. They sign in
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

function PrivacyEs() {
  return (
    <>
      <p>
        Olivio es una aplicación de servicio para negocios de jardinería y paisajismo y sus clientes, creada por DayoLabs
        (&ldquo;nosotros&rdquo;). Esta política explica qué datos recopilamos, para qué los usamos y qué opciones tiene usted.
      </p>
      <Section title="Qué datos recopilamos">
        <ul className="list-disc space-y-1 pl-5">
          <li>Datos de la cuenta: nombre, correo electrónico y/o número de teléfono, y su función (administrador del negocio, miembro del equipo o cliente).</li>
          <li>Datos del negocio: nombre, dirección, teléfono, logotipo, horario y los datos de Venmo y Zelle que decida mostrar en las facturas.</li>
          <li>Datos de clientes y trabajos que ingresa el negocio: nombres de clientes, direcciones de servicio, datos de contacto, notas de visitas, horarios, fotos de los informes, facturas y mensajes.</li>
          <li>Datos del dispositivo necesarios para enviar notificaciones, y registros técnicos básicos que usamos para que el servicio funcione de forma estable y segura.</li>
        </ul>
      </Section>
      <Section title="Cómo los usamos">
        <p>
          Para que la aplicación funcione: iniciar su sesión, programar visitas, enviar informes de servicio, facturas y
          mensajes, mostrar rutas, traducir mensajes entre inglés y español, enviar notificaciones, dar soporte y proteger el
          servicio contra abusos. No vendemos su información personal ni la usamos para publicidad.
        </p>
      </Section>
      <Section title="Con quién la compartimos">
        <p>
          Dentro de un negocio, cada persona ve solo lo que su función permite (los miembros del equipo ven los trabajos que
          tienen asignados). Usamos proveedores de servicios para operar Olivio, como Google Cloud y Firebase (alojamiento,
          base de datos, inicio de sesión y almacenamiento de archivos), envío de correos y mensajes de texto, mapas,
          traducción y proveedores de pago (Apple, Google y Stripe para las suscripciones). Ellos procesan los datos solo para
          prestarnos su servicio. Podemos revelar información si la ley lo exige.
        </p>
      </Section>
      <Section title="Pagos de clientes">
        <p>
          Olivio no procesa pagos entre un negocio y sus clientes. Las facturas muestran los datos de Venmo o Zelle del negocio
          para que los clientes le paguen directamente, y el negocio marca las facturas como pagadas.
        </p>
      </Section>
      <Section title="Conservación y eliminación">
        <p>
          Conservamos los datos mientras su cuenta esté activa. Puede eliminar su cuenta en Perfil &rarr; Eliminar cuenta. Si es
          el único administrador de un negocio, esto también elimina los clientes, trabajos y mensajes de ese negocio. También
          puede escribir a {EMAIL} para pedirnos que eliminemos o exportemos sus datos.
        </p>
      </Section>
      <Section title="Seguridad">
        <p>Los datos se cifran en tránsito y se almacenan en Google Cloud. Ningún sistema es perfectamente seguro, así que le recomendamos usar una contraseña segura.</p>
      </Section>
      <Section title="Menores">
        <p>Olivio no está dirigido a menores de 13 años y no recopilamos su información a sabiendas.</p>
      </Section>
      <Section title="Cambios y contacto">
        <p>Publicaremos los cambios en esta página y actualizaremos la fecha de arriba. Preguntas: {EMAIL}.</p>
      </Section>
    </>
  )
}

function TermsEs() {
  return (
    <>
      <p>Al usar Olivio usted acepta estos términos. Si lo usa para un negocio, confirma que puede obligar a ese negocio.</p>
      <Section title="El servicio">
        <p>
          Olivio ayuda a los negocios de jardinería y paisajismo a programar trabajos, enviar informes y facturas, y
          comunicarse con sus clientes. Podemos mejorar o cambiar funciones con el tiempo.
        </p>
      </Section>
      <Section title="Su cuenta">
        <p>
          Mantenga privados sus datos de inicio de sesión y denos información correcta. Usted es responsable de la actividad en
          su cuenta y de los miembros del equipo que agregue. Es responsable de la información de clientes que ingrese y de
          tener derecho a usarla.
        </p>
      </Section>
      <Section title="Prueba gratuita y planes">
        <p>
          Los negocios nuevos reciben una prueba gratuita de 30 días. Al terminar la prueba, una cuenta sin un plan activo pasa
          a modo de solo lectura: puede seguir viendo sus datos, pero no puede agregar ni cambiar clientes, trabajos, facturas
          ni mensajes hasta que se suscriba. Pro incluye hasta 3 miembros del equipo y Premium hasta 10. Las suscripciones
          compradas en la App Store o en Google Play las cobra y administra Apple o Google, y se renuevan hasta que las cancele
          en la configuración de su tienda. Las suscripciones con tarjeta compradas en la web las cobra Stripe. Los precios se
          muestran en la aplicación y pueden cambiar con aviso previo antes de su siguiente renovación.
        </p>
      </Section>
      <Section title="Facturas y pagos">
        <p>
          Olivio solo muestra facturas y datos de pago. Los clientes le pagan directamente al negocio (por ejemplo, por Venmo o
          Zelle). No somos parte de esos pagos y no somos responsables de ellos.
        </p>
      </Section>
      <Section title="Uso aceptable">
        <p>No haga un mal uso del servicio, no intente acceder a los datos de otros negocios, no envíe contenido ilegal u ofensivo y no interfiera con su funcionamiento.</p>
      </Section>
      <Section title="Exención de garantías y responsabilidad">
        <p>
          Olivio se ofrece &ldquo;tal cual&rdquo;, sin garantías. En la medida en que la ley lo permita, DayoLabs no es
          responsable de pérdidas indirectas o consecuentes, y nuestra responsabilidad total se limita al importe que nos haya
          pagado en los 12 meses anteriores al reclamo.
        </p>
      </Section>
      <Section title="Cierre de su cuenta">
        <p>Puede eliminar su cuenta en cualquier momento desde la aplicación. Podemos suspender las cuentas que incumplan estos términos.</p>
      </Section>
      <Section title="Contacto">
        <p>{EMAIL}</p>
      </Section>
    </>
  )
}

function SupportEs() {
  return (
    <>
      <p>Con gusto le ayudamos. Escríbanos en español o en inglés a <a className="font-semibold text-primary underline" href={`mailto:${EMAIL}`}>{EMAIL}</a> y le responderemos lo antes posible.</p>
      <Section title="Respuestas rápidas">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Agregar un miembro del equipo:</strong> Perfil &rarr; Equipo &rarr; agregue su nombre y número de teléfono.
            Inicia sesión con un código que recibe por mensaje de texto.
          </li>
          <li>
            <strong>Cambiar o cancelar un plan:</strong> Perfil &rarr; Plan y suscripción. Las suscripciones de la App Store y
            de Google Play se cancelan en la configuración de su tienda.
          </li>
          <li>
            <strong>Recibir pagos:</strong> agregue sus datos de Venmo y Zelle en Perfil &rarr; Pagos. Aparecen en sus facturas.
          </li>
          <li>
            <strong>Eliminar su cuenta o sus datos:</strong> Perfil &rarr; Eliminar cuenta, o escríbanos.
          </li>
        </ul>
      </Section>
    </>
  )
}

export function LegalPage({ kind }: { kind: Kind }) {
  const { lang } = useI18n()
  const es = lang === "es"
  const title = es
    ? kind === "privacy" ? "Política de privacidad" : kind === "terms" ? "Términos del servicio" : "Soporte"
    : kind === "privacy" ? "Privacy Policy" : kind === "terms" ? "Terms of Service" : "Support"
  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-5 py-8 text-[15px] leading-relaxed">
        <div className="-mb-2 flex items-center justify-between gap-3">
          <BackButton backTo="/login" />
          <LanguageToggle />
        </div>
        <Link to="/login" className="flex items-center gap-2 text-primary">
          <VerdeMark className="size-8" />
          <span className="font-display text-xl font-semibold">Olivio</span>
        </Link>
        <div>
          <h1 className="font-display text-3xl font-bold">{title}</h1>
          {kind !== "support" && (
            <p className="text-sm text-muted-foreground">{es ? `Última actualización: ${UPDATED_ES}` : `Last updated ${UPDATED}`}</p>
          )}
        </div>
        {kind === "privacy"
          ? es ? <PrivacyEs /> : <Privacy />
          : kind === "terms"
            ? es ? <TermsEs /> : <Terms />
            : es ? <SupportEs /> : <Support />}
        {es && kind !== "support" && (
          <p className="text-sm text-muted-foreground">
            Esta es una traducción de {kind === "privacy" ? "nuestra política de privacidad" : "nuestros términos del servicio"} en inglés.
          </p>
        )}
        <nav className="flex gap-4 border-t border-border pt-4 text-sm font-semibold text-primary">
          <Link to="/privacy">{es ? "Privacidad" : "Privacy"}</Link>
          <Link to="/terms">{es ? "Términos" : "Terms"}</Link>
          <Link to="/support-info">{es ? "Soporte" : "Support"}</Link>
        </nav>
      </div>
    </div>
  )
}
