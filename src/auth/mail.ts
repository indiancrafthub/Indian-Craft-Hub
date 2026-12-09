import nodemailer, { type Transporter } from 'nodemailer'

let transporter: Transporter | null = null

/** SMTP from .env: Mailpit locally (127.0.0.1:1025), any provider in production. */
export function getTransport(): Transporter {
  if (transporter) return transporter
  const port = Number(process.env.SMTP_PORT || 1025)
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || '127.0.0.1',
    port,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  })
  return transporter
}

export const MAIL_FROM = process.env.MAIL_FROM || 'no-reply@localhost'
const MAIL_ADDRESS = MAIL_FROM.replace(/^.*<|>$/g, '').trim()

/**
 * "{brand} " is the business name followed by a space, or nothing when no name is set yet;
 * a bare "{brand}" falls back to "our site".
 */
export function withBrand(text: string, name: string) {
  return name ? text.replaceAll('{brand}', name) : text.replaceAll('{brand} ', '').replaceAll('{brand}', 'our site')
}

export type MailResult = { ok: true } | { ok: false }

/** Send one email. Returns ok:false on failure instead of throwing; never logs message bodies (they may hold codes). */
export async function sendMail(to: string, subjectTemplate: string, textTemplate: string): Promise<MailResult> {
  try {
    const { mailBrand } = await import('@/lib/brand')
    const { name, replyTo } = await mailBrand()
    const subject = withBrand(subjectTemplate, name)
    const text = withBrand(textTemplate, name)
    await getTransport().sendMail({
      from: name ? { name, address: MAIL_ADDRESS } : MAIL_FROM,
      replyTo: replyTo || undefined,
      to,
      subject,
      text,
      html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#292524">${text
        .split('\n\n')
        .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
        .join('')}</div>`,
    })
    return { ok: true }
  } catch (error) {
    console.error(`[mail] delivery failed to ${maskEmail(to)}: ${(error as Error).message}`)
    return { ok: false }
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export const maskEmail = (email: string) => email.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.min(b.length, 6))}${c}`)
