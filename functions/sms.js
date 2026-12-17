const { onDocumentCreated } = require("firebase-functions/v2/firestore")
const { getFirestore } = require("firebase-admin/firestore")

// Automatic text message with the invoice link, sent right after the invoice
// email (ported from Tadpool, which uses the same Quo - formerly OpenPhone -
// business number). It does nothing (just logs) until these two settings
// exist on the functions, so it is safe to deploy before texting is set up:
//   QUO_API_KEY      - the Quo API key
//   QUO_FROM_NUMBER  - the registered Quo number in E.164 form, "+15551234567"
// The gardener's own "Text invoice" button (opens their Messages app) works
// without any of this.
const PUBLIC_APP_URL = "https://verde-gardener-app.web.app"

function invoiceLink(invoiceId) {
  return `${PUBLIC_APP_URL}/invoice/${invoiceId}`
}

function todayIsoPacific() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" })
}

async function sendSms({ apiKey, from, to, content }) {
  const res = await fetch("https://api.quo.com/v1/messages", {
    method: "POST",
    headers: { Authorization: apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ content, from, to: [to] }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new Error(`Quo API error ${res.status}: ${body}`)
  }
}

/** US/Canada phone as typed ("555-123-4567", "(555) 123-4567") -> E.164, or null. */
function toE164(phone) {
  if (!phone) return null
  const digits = phone.replace(/\D/g, "")
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  if (phone.trim().startsWith("+")) return phone.trim()
  return null
}

function credentials() {
  return {
    apiKey: (process.env.QUO_API_KEY || "").trim(),
    from: (process.env.QUO_FROM_NUMBER || "").trim(),
  }
}

/** Sends the "you have an invoice" text once, then stamps smsSentAt so it can never repeat. */
async function sendInvoiceText({ invoice, invoiceId }) {
  if (!invoice.snapCustomerPhone || invoice.smsSentAt) return false
  const { apiKey, from } = credentials()
  if (!apiKey || !from) {
    console.warn("QUO_API_KEY/QUO_FROM_NUMBER not set - skipping invoice text.")
    return false
  }
  const to = toE164(invoice.snapCustomerPhone)
  if (!to) {
    console.warn(`Couldn't read the phone number on invoice ${invoiceId} - skipping text.`)
    return false
  }
  const amountStr = Number(invoice.amount || 0).toLocaleString("en-US", { style: "currency", currency: "USD" })
  const businessName = invoice.snapBusinessName || "Your garden service"
  const es = invoice.snapLanguage === "es"
  const content = es
    ? `Hola ${invoice.snapCustomerName || ""}, ${businessName} le envió una factura por ${amountStr} (${invoice.period}). Véala aquí: ${invoiceLink(invoiceId)} Responda STOP para cancelar.`
    : `Hi ${invoice.snapCustomerName || "there"}, ${businessName} sent you an invoice for ${amountStr} (${invoice.period}). View it: ${invoiceLink(invoiceId)} Reply STOP to opt out.`
  await sendSms({ apiKey, from, to, content })
  await getFirestore()
    .collection("invoices")
    .doc(invoiceId)
    .update({ smsSentAt: new Date().toISOString() })
    .catch((err) => console.error(`Failed to mark invoice ${invoiceId} texted`, err))
  return true
}

/**
 * Texts the customer when an invoice is created, alongside the email. A
 * future-dated invoice is flagged instead and texted by the daily
 * sendScheduledInvoices job on its send day.
 */
exports.onInvoiceCreatedSendSms = onDocumentCreated("invoices/{invoiceId}", async (event) => {
  const invoice = event.data?.data()
  if (!invoice || !invoice.snapCustomerPhone) return
  if (invoice.scheduledSendAt && invoice.scheduledSendAt > todayIsoPacific()) {
    await event.data.ref
      .update({ smsOnScheduledDay: true })
      .catch((err) => console.error(`Failed to flag invoice ${event.params.invoiceId} for scheduled text`, err))
    return
  }
  try {
    await sendInvoiceText({ invoice, invoiceId: event.params.invoiceId })
  } catch (err) {
    console.error("Failed to send invoice-created SMS", err)
  }
})

exports.sendInvoiceText = sendInvoiceText
exports.toE164 = toE164
