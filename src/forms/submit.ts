import { randomBytes } from 'node:crypto'

import { hmac } from '@/auth/crypto'
import { tx } from '@/auth/db'
import { countEvents, enforce, recordEvent } from '@/auth/rateLimit'
import type { ReqInfo } from '@/auth/request'
import { getBrand } from '@/lib/brand'
import { NON_PRODUCTION_HOST } from '@/lib/env'

import { buildAcknowledgement, buildNotification, formatWhen, type MergeInput, senderFor } from './emails'
import { removeStoredFile, storeFile } from './files'
import { enqueue } from './jobs'
import { type FormDoc, loadEmailSettings, loadForm, toPublicForm } from './load'
import { subscribe } from './newsletter'
import { MIN_FILL_MS, renderAge, verifyCaptcha } from './spam'
import { isInternalPath } from './types'
import { validateSubmission } from './validate'

export type SubmitResult =
  | { status: 200; body: { ok: true; ref?: string; message: string; redirect?: string | null; duplicate?: boolean } }
  | { status: 400 | 403 | 404 | 409 | 422 | 429; body: { ok: false; message: string; errors?: Record<string, string>; code?: string } }

export type Submitted = { result: SubmitResult; jobIds: number[] }

const SUBMITS_PER_IP_PER_10_MIN = 20

const newRef = (when: Date) => {
  const d = when.toISOString().slice(2, 10).replace(/-/g, '')
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const r = [...randomBytes(5)].map((b) => alphabet[b % alphabet.length]).join('')
  return `F${d}-${r}`
}

const okBody = (def: ReturnType<typeof toPublicForm>, ref?: string, duplicate = false): SubmitResult => ({
  status: 200,
  body: {
    ok: true,
    ref,
    message: def.messages.success,
    redirect: def.afterSubmit.mode === 'redirect' && isInternalPath(def.afterSubmit.redirectPath) ? def.afterSubmit.redirectPath : null,
    ...(duplicate ? { duplicate } : {}),
  },
})

/**
 * Public submission pipeline:
 *  status check → rate limit → honeypot/timing/CAPTCHA → validation against the published version
 *  → files to private storage → ONE transaction (entry + files + email jobs + counters) → response.
 * Emails are only queued here; they are sent after commit.
 */
/** Entries from local/staging hosts or sent through a local mail catcher (Mailpit) are test entries: excluded from reports. */
const IS_TEST_ENV = NON_PRODUCTION_HOST || ['127.0.0.1', 'localhost', '::1'].includes(String(process.env.SMTP_HOST ?? '').trim())

export async function handleSubmission(form: FormData, info: ReqInfo): Promise<Submitted> {
  const none = (result: SubmitResult): Submitted => ({ result, jobIds: [] })
  const doc = await loadForm({ id: String(form.get('_form') ?? '') })
  if (!doc || doc.status === 'draft' || doc.status === 'archived') {
    return none({ status: 404, body: { ok: false, message: 'This form is not available.', code: 'not_found' } })
  }
  const def = toPublicForm(doc)
  if (doc.status === 'paused') return none({ status: 403, body: { ok: false, message: def.messages.unavailable, code: 'paused' } })

  try {
    await enforce('form_submit_ip', info.ip, SUBMITS_PER_IP_PER_10_MIN, 600_000, 'Too many submissions from your network. Please wait a few minutes.')
  } catch {
    return none({ status: 429, body: { ok: false, message: 'Too many submissions from your network. Please wait a few minutes and try again.', code: 'rate_limited' } })
  }
  await recordEvent('form_submit_ip', info.ip)

  // Spam signals: a filled honeypot or a form "filled in" faster than a person can.
  const honeypot = String(form.get('_hp') ?? '')
  const age = renderAge(String(form.get('_t') ?? ''))
  const spamReason = honeypot ? 'honeypot' : age === null ? 'missing render token' : age < MIN_FILL_MS ? 'submitted too fast' : null

  if (def.captchaSiteKey && !spamReason) {
    const ok = await verifyCaptcha(String(form.get('cf-turnstile-response') ?? ''), info.ip)
    if (!ok) return none({ status: 400, body: { ok: false, message: 'Please complete the CAPTCHA and try again.', code: 'captcha' } })
  }

  const sourcePath = isInternalPath(form.get('_source')) ? String(form.get('_source')) : '/'
  const query: Record<string, string> = {}
  try {
    new URLSearchParams(String(form.get('_query') ?? '').slice(0, 1000)).forEach((v, k) => (query[k] = v))
  } catch {
    /* ignore */
  }
  const staticValues = Object.fromEntries((doc.fields ?? []).filter((f) => f.type === 'hidden' && f.hiddenSource === 'static').map((f) => [f.key || '', f.defaultValue || '']))
  const v = await validateSubmission(def, form, { sourcePath, pageTitle: String(form.get('_title') ?? '').slice(0, 200), query, staticValues })
  if (Object.keys(v.errors).length) {
    return none({ status: 422, body: { ok: false, message: def.messages.error, errors: v.errors, code: 'invalid' } })
  }

  const rawIdem = String(form.get('_idem') ?? '')
  const idem = /^[A-Za-z0-9-]{16,64}$/.test(rawIdem) ? rawIdem : randomBytes(16).toString('hex')
  const ipHash = hmac('form-ip', info.ip).slice(0, 32)

  // Honeypot / timing hits: answer like a success, keep the entry flagged as spam, send nothing.
  const isSpam = Boolean(spamReason)

  if (def.formType === 'newsletter') {
    if (isSpam) return none(okBody(def))
    const emailEntry = v.entries.find((e) => e.type === 'email' && e.display)
    const consent = v.entries.find((e) => e.type === 'consent' && e.display)
    if (!emailEntry || !consent) return none({ status: 422, body: { ok: false, message: def.messages.error, errors: {}, code: 'invalid' } })
    const firstName = String(v.values.first_name ?? v.entries.find((e) => /first.?name|^name$/.test(e.key))?.display ?? '')
    const jobIds = await tx(async (db) => {
      const { jobIds } = await subscribe(db, {
        form: doc,
        email: emailEntry.display,
        firstName,
        consentText: consent.consentText || consent.label,
        sourcePath,
        idem,
        ipHash,
      })
      if (jobIds.length) await db.query(`UPDATE forms SET submission_count = coalesce(submission_count, 0) + 1, last_submission_at = now() WHERE id = $1`, [doc.id])
      return jobIds
    })
    return { result: okBody(def), jobIds }
  }

  // Attachments go to private storage first; removed again if the transaction does not commit.
  const stored: { key: string; name: string; size: number; kind: string; storage: string }[] = []
  try {
    for (const f of v.files) stored.push({ key: f.key, name: f.name, size: f.size, kind: f.kind, storage: await storeFile(f.buf) })
  } catch (error) {
    for (const s of stored) await removeStoredFile(s.storage).catch(() => undefined)
    throw error
  }

  const now = new Date()
  const ref = newRef(now)
  const settings = await loadEmailSettings()
  const sender = await senderFor(settings)
  const brand = await getBrand()
  const mergeInput: MergeInput = { form: doc, entries: v.entries, ref, when: await formatWhen(now), sourcePath, siteName: brand.name || sender.name }

  const ackCfg = doc.acknowledgement ?? {}
  const visitorEmail =
    v.entries.find((e) => e.key === ackCfg.emailField && e.type === 'email' && e.display)?.display ??
    v.entries.find((e) => e.type === 'email' && e.display)?.display ??
    null
  const ackTo = ackCfg.enabled ? (v.entries.find((e) => e.key === ackCfg.emailField && e.type === 'email' && e.display)?.display ?? null) : null
  const ackLimit = Number(settings.ackPerAddressPerHour || 3)
  const ackThrottled = ackTo ? (await countEvents('form_ack_email', ackTo, 3_600_000)) >= ackLimit : false

  const routeField = doc.notification?.routeField
  const routeValue = routeField ? v.values[routeField] : undefined

  try {
    const outcome = await tx(async (db) => {
      await db.query(
        `INSERT INTO ich_form_versions (form_id, version, definition) VALUES ($1, $2, $3) ON CONFLICT (form_id, version) DO NOTHING`,
        [doc.id, def.version, JSON.stringify(def)],
      )
      const ins = await db.query<{ id: string }>(
        `INSERT INTO ich_form_submissions
           (ref, form_id, form_uid, form_name, form_version, source_path, source_title, idem_key, data, visitor_email, is_spam, spam_reason, ip_hash, user_agent, created_at, is_test)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (form_id, idem_key) DO NOTHING
         RETURNING id`,
        [ref, doc.id, def.uid, doc.name, def.version, sourcePath, String(form.get('_title') ?? '').slice(0, 200), idem, JSON.stringify(v.entries), visitorEmail, isSpam, spamReason, ipHash, info.userAgent.slice(0, 300), now, IS_TEST_ENV],
      )
      if (!ins.rows.length) {
        // Same idempotency key: a double click or a retried request. Return the first entry.
        const prev = await db.query<{ ref: string }>(`SELECT ref FROM ich_form_submissions WHERE form_id = $1 AND idem_key = $2`, [doc.id, idem])
        return { duplicate: true, ref: prev.rows[0]?.ref ?? ref, jobIds: [] as number[] }
      }
      const submissionId = Number(ins.rows[0].id)
      for (const s of stored) {
        await db.query(`INSERT INTO ich_form_files (submission_id, field_key, original_name, mime_kind, size_bytes, storage) VALUES ($1, $2, $3, $4, $5, $6)`, [
          submissionId,
          s.key,
          s.name.slice(0, 200),
          s.kind,
          s.size,
          s.storage,
        ])
      }
      const jobIds: number[] = []
      if (!isSpam) {
        if (doc.notification?.enabled !== false) {
          const n = buildNotification(doc, settings, sender, mergeInput, { replyTo: visitorEmail ?? undefined, routeValue: typeof routeValue === 'string' ? routeValue : undefined, submissionId })
          const id = await enqueue(db, { kind: 'notification', mail: n.mail, submissionId, status: n.mail ? 'pending' : 'skipped', reason: n.skipReason })
          if (n.mail) jobIds.push(id)
        }
        if (ackTo) {
          const a = buildAcknowledgement(doc, sender, mergeInput, ackTo)
          if (a.mail) a.mail.replyTo = settings.defaultRecipient || undefined
          const id = await enqueue(db, {
            kind: 'acknowledgement',
            mail: a.mail,
            submissionId,
            status: ackThrottled ? 'skipped' : 'pending',
            reason: ackThrottled ? `Throttled: more than ${ackLimit} acknowledgements to this address in the last hour` : undefined,
          })
          if (!ackThrottled) jobIds.push(id)
        }
        await db.query(`UPDATE forms SET submission_count = coalesce(submission_count, 0) + 1, last_submission_at = $2 WHERE id = $1`, [doc.id, now])
      }
      return { duplicate: false, ref, jobIds }
    })
    if (outcome.duplicate) for (const s of stored) await removeStoredFile(s.storage).catch(() => undefined)
    if (!outcome.duplicate && ackTo && !ackThrottled && !isSpam) await recordEvent('form_ack_email', ackTo)
    return { result: okBody(def, isSpam ? undefined : outcome.ref, outcome.duplicate), jobIds: outcome.jobIds }
  } catch (error) {
    for (const s of stored) await removeStoredFile(s.storage).catch(() => undefined)
    throw error
  }
}

export type { FormDoc }
