/** Sender addresses the SMTP account may use: MAIL_FROM plus FORMS_VERIFIED_SENDERS (comma separated). */
export function verifiedSenders(): string[] {
  const from = (process.env.MAIL_FROM || '').replace(/^.*<|>$/g, '').trim().toLowerCase()
  const extra = (process.env.FORMS_VERIFIED_SENDERS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  return [...new Set([from, ...extra].filter(Boolean))]
}
