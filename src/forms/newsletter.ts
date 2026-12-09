import { hmac, randomToken, safeEqualHex, sha256 } from '@/auth/crypto'
import { type Queryable, tx } from '@/auth/db'
import { countEvents, recordEvent } from '@/auth/rateLimit'
import { getBrand } from '@/lib/brand'
import { SERVER_URL } from '@/lib/env'

import { senderFor } from './emails'
import { enqueue, type Mail } from './jobs'
import { type FormDoc, loadEmailSettings, loadForm } from './load'
import { linkValue, type MergeMap, renderBody, renderLine } from './merge'

/**
 * Newsletter subscriptions: double opt-in, kept apart from enquiries and from CMS users
 * (table ich_newsletter_subscriptions). One row per email and list.
 *  pending  → confirmation email with a random, expiring (48 h), single-use link
 *  active   → only after the link is used
 *  unsubscribed → via the link in every email, no login needed
 */
export const CONFIRM_TTL_HOURS = 48
const RESENDS_PER_HOUR = 3

export const unsubscribeSig = (id: string) => hmac('newsletter-unsubscribe', id).slice(0, 40)
export const unsubscribePageUrl = (id: string) => `${SERVER_URL}/newsletter/unsubscribe?s=${id}&t=${unsubscribeSig(id)}`
const unsubscribeApiUrl = (id: string) => `${SERVER_URL}/form-api/unsubscribe?s=${id}&t=${unsubscribeSig(id)}`

async function newsletterMail(
  form: FormDoc,
  kind: 'confirm' | 'welcome',
  sub: { id: string; email: string; first_name: string | null },
  confirmUrl?: string,
): Promise<Mail> {
  const settings = await loadEmailSettings()
  const sender = await senderFor(settings)
  const brand = await getBrand()
  const n = form.newsletter ?? {}
  const map: MergeMap = {
    first_name: { text: sub.first_name || 'there' },
    email: { text: sub.email },
    site_name: { text: brand.name || sender.name },
    form_name: { text: form.name },
    unsubscribe_url: linkValue(unsubscribePageUrl(sub.id), 'Unsubscribe'),
    ...(confirmUrl ? { confirm_url: linkValue(confirmUrl, 'Confirm my subscription') } : {}),
  }
  const subjectT = kind === 'confirm' ? n.confirmSubject || 'Please confirm your subscription' : n.welcomeSubject || 'Welcome!'
  let bodyT = kind === 'confirm' ? n.confirmBody || 'Please confirm your subscription:\n\n{{confirm_url}}' : n.welcomeBody || 'Your subscription is confirmed.'
  if (kind === 'confirm' && !bodyT.includes('confirm_url')) bodyT += '\n\n{{confirm_url}}'
  const body = renderBody(`${bodyT}\n\n—\nDon’t want these emails? {{unsubscribe_url}}`, map)
  return {
    from: sender,
    to: [sub.email],
    replyTo: settings.defaultRecipient || undefined,
    subject: renderLine(subjectT, map),
    text: body.text,
    html: body.html,
    headers: { 'List-Unsubscribe': `<${unsubscribeApiUrl(sub.id)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  }
}

type SubRow = { id: string; email: string; first_name: string | null; status: string; last_idem: string | null }

/** Called inside the submission transaction. Always ends in the same generic response. */
export async function subscribe(
  db: Queryable,
  args: {
    form: FormDoc
    email: string
    firstName: string
    consentText: string
    sourcePath: string
    idem: string
    ipHash: string
  },
): Promise<{ jobIds: number[] }> {
  const email = args.email.trim()
  const norm = email.toLowerCase()
  const list = (args.form.newsletter?.list || 'main').trim().toLowerCase()
  const consentVersion = args.form.newsletter?.consentVersion || 'v1'

  await db.query(
    `INSERT INTO ich_newsletter_subscriptions (email, email_norm, list, status) VALUES ($1, $2, $3, 'new') ON CONFLICT (email_norm, list) DO NOTHING`,
    [email, norm, list],
  )
  const { rows } = await db.query<SubRow>(
    `SELECT id, email, first_name, status, last_idem FROM ich_newsletter_subscriptions WHERE email_norm = $1 AND list = $2 FOR UPDATE`,
    [norm, list],
  )
  const sub = rows[0]
  // Already active, or the same click arriving twice: nothing to do (and nothing revealed).
  if (sub.status === 'active' || sub.last_idem === args.idem) return { jobIds: [] }

  const token = randomToken()
  await db.query(
    `UPDATE ich_newsletter_subscriptions
        SET status = 'pending', email = $2, first_name = coalesce(nullif($3, ''), first_name),
            consent_text = $4, consent_version = $5, consented_at = now(),
            source_form_id = $6, source_form_name = $7, source_path = $8,
            confirm_token_hash = $9, confirm_expires_at = now() + ($10::int * interval '1 hour'),
            unsubscribed_at = NULL, last_idem = $11, ip_hash = $12, updated_at = now()
      WHERE id = $1`,
    [sub.id, email, args.firstName.slice(0, 80), args.consentText, consentVersion, args.form.id, args.form.name, args.sourcePath, sha256(token), CONFIRM_TTL_HOURS, args.idem, args.ipHash],
  )

  const throttled = (await countEvents('newsletter_email', `${norm}|${list}`, 3_600_000)) >= RESENDS_PER_HOUR
  const mail = await newsletterMail(args.form, 'confirm', { id: sub.id, email, first_name: args.firstName || sub.first_name }, `${SERVER_URL}/newsletter/confirm?token=${token}`)
  const id = await enqueue(db, {
    kind: 'newsletter_confirm',
    mail: throttled ? null : mail,
    subscriptionId: sub.id,
    status: throttled ? 'skipped' : 'pending',
    reason: throttled ? 'Throttled: too many confirmation emails to this address in the last hour' : undefined,
    clearOnSend: true,
  })
  if (!throttled) await recordEvent('newsletter_email', `${norm}|${list}`)
  return { jobIds: throttled ? [] : [id] }
}

export type ConfirmResult = 'confirmed' | 'invalid' | 'expired'

export async function confirmSubscription(token: string): Promise<{ result: ConfirmResult; jobIds: number[] }> {
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(token)) return { result: 'invalid', jobIds: [] }
  return tx(async (db) => {
    const { rows } = await db.query<SubRow & { expired: boolean; source_form_id: number | null }>(
      `SELECT id, email, first_name, status, last_idem, source_form_id, confirm_expires_at < now() AS expired
         FROM ich_newsletter_subscriptions WHERE confirm_token_hash = $1 AND status = 'pending' FOR UPDATE`,
      [sha256(token)],
    )
    const sub = rows[0]
    if (!sub) return { result: 'invalid' as const, jobIds: [] }
    if (sub.expired) {
      await db.query(`UPDATE ich_newsletter_subscriptions SET confirm_token_hash = NULL, updated_at = now() WHERE id = $1`, [sub.id])
      return { result: 'expired' as const, jobIds: [] }
    }
    await db.query(
      `UPDATE ich_newsletter_subscriptions SET status = 'active', confirmed_at = now(), confirm_token_hash = NULL, confirm_expires_at = NULL, updated_at = now() WHERE id = $1`,
      [sub.id],
    )
    const jobIds: number[] = []
    const form = sub.source_form_id ? await loadForm({ id: sub.source_form_id }) : null
    if (form?.newsletter?.welcomeEnabled) {
      jobIds.push(await enqueue(db, { kind: 'newsletter_welcome', mail: await newsletterMail(form, 'welcome', sub), subscriptionId: sub.id, clearOnSend: true }))
    }
    return { result: 'confirmed' as const, jobIds }
  })
}

export async function unsubscribe(id: string, sig: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f]{40}$/.test(sig) || !safeEqualHex(sig, unsubscribeSig(id))) return false
  const { q } = await import('@/auth/db')
  await q(
    `UPDATE ich_newsletter_subscriptions SET status = 'unsubscribed', unsubscribed_at = now(), confirm_token_hash = NULL, updated_at = now()
      WHERE id = $1 AND status <> 'unsubscribed'`,
    [id],
  )
  return true
}
