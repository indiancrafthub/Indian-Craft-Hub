import { getBrand } from '@/lib/brand'
import { SERVER_URL } from '@/lib/env'
import type { FormEmailSetting } from '@/payload-types'

import type { Mail } from './jobs'
import type { FormDoc } from './load'
import { type MergeMap, type MergeValue, renderBody, renderLine } from './merge'
import { verifiedSenders } from './senders'
import type { StoredEntry } from './validate'

export type Sender = { name: string; address: string }

/** From = the verified site address (never the visitor). */
export async function senderFor(settings: FormEmailSetting): Promise<Sender> {
  const brand = await getBrand()
  const allowed = verifiedSenders()
  const configured = (settings.senderAddress || '').toLowerCase()
  const address = configured && allowed.includes(configured) ? configured : allowed[0] || 'no-reply@localhost'
  return { name: (settings.senderName || brand.name || 'Website').replace(/[\r\n"<>]/g, ' ').trim(), address }
}

export async function formatWhen(date: Date): Promise<string> {
  const brand = await getBrand()
  try {
    return new Intl.DateTimeFormat(brand.language || 'en-IN', { dateStyle: 'long', timeStyle: 'short', timeZone: brand.timezone || 'Asia/Kolkata' }).format(date)
  } catch {
    return date.toISOString()
  }
}

const allFieldsText = (entries: StoredEntry[]) =>
  entries
    .filter((e) => e.display)
    .map((e) => (e.display.includes('\n') ? `${e.label}:\n${e.display}` : `${e.label}: ${e.display}`))
    .join('\n')

export type MergeInput = {
  form: Pick<FormDoc, 'name'>
  entries: StoredEntry[]
  ref: string
  when: string
  sourcePath: string
  siteName: string
}

/** Merge values for one audience. The acknowledgement never sees sensitive fields or files. */
export function mergeMap(input: MergeInput, audience: 'team' | 'visitor'): MergeMap {
  const entries = audience === 'visitor' ? input.entries.filter((e) => !e.sensitive && e.type !== 'file') : input.entries
  const map: MergeMap = {}
  for (const e of input.entries) map[e.key] = { text: entries.includes(e) ? e.display : '' }
  const sys: Record<string, MergeValue> = {
    form_name: { text: input.form.name },
    submission_ref: { text: input.ref },
    submission_date: { text: input.when },
    page_url: { text: `${SERVER_URL}${input.sourcePath}` },
    site_name: { text: input.siteName },
    all_fields: { text: allFieldsText(entries) },
  }
  return { ...map, ...sys }
}

export type BuiltMail = { mail: Mail | null; skipReason?: string }

export function buildNotification(
  form: FormDoc,
  settings: FormEmailSetting,
  sender: Sender,
  input: MergeInput,
  opts: { replyTo?: string; routeValue?: string; submissionId?: number },
): BuiltMail {
  const n = form.notification ?? {}
  let to = (n.recipients ?? []).filter(Boolean)
  if (n.routeField && opts.routeValue) {
    const route = (n.routes ?? []).find((r) => r.match.trim().toLowerCase() === opts.routeValue!.trim().toLowerCase())
    const inbox = route ? (settings.inboxes ?? []).find((i) => i.key === route.inbox) : undefined
    if (inbox) to = [inbox.email]
  }
  if (!to.length && settings.defaultRecipient) to = [settings.defaultRecipient]
  if (!to.length) return { mail: null, skipReason: 'No recipient: add one to the form or set a default in Email settings' }

  const map = mergeMap(input, 'team')
  const subject = renderLine(n.subject || 'New submission: {{form_name}}', map) || `New submission: ${form.name}`
  const footer = opts.submissionId ? `\n\n—\nView this entry: ${SERVER_URL}/admin/forms/submissions?entry=${opts.submissionId}` : ''
  const body = renderBody(`${n.body || '{{all_fields}}'}${footer}`, map)
  return {
    mail: {
      from: sender,
      to,
      cc: (n.cc ?? []).filter(Boolean),
      bcc: (n.bcc ?? []).filter(Boolean),
      replyTo: opts.replyTo,
      subject,
      text: body.text,
      html: body.html,
    },
  }
}

export function buildAcknowledgement(form: FormDoc, sender: Sender, input: MergeInput, to: string): BuiltMail {
  const a = form.acknowledgement ?? {}
  const map = mergeMap(input, 'visitor')
  const subject = renderLine(a.subject || 'We received your message', map) || 'We received your message'
  const template = [a.body || 'Thank you. We have received your message.', a.signature || ''].filter(Boolean).join('\n\n')
  const body = renderBody(template, map)
  return { mail: { from: sender, to: [to], subject, text: body.text, html: body.html } }
}
