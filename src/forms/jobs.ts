import { getTransport, maskEmail } from '@/auth/mail'
import { q, type Queryable } from '@/auth/db'

import { removeStoredFile } from './files'
import { loadEmailSettings } from './load'

/**
 * Durable email jobs (table ich_form_jobs). Rows are written in the same transaction as the entry,
 * then sent by the mail worker (pnpm forms:worker) or straight after the response by the web
 * process. Both claim rows with FOR UPDATE SKIP LOCKED, so a job is never sent twice at once.
 *
 * Status words are deliberately precise: "accepted" means the SMTP server took the message; it is
 * not proof that it reached the inbox.
 */
export type JobKind = 'notification' | 'acknowledgement' | 'newsletter_confirm' | 'newsletter_welcome' | 'test'
export type JobStatus = 'pending' | 'sending' | 'accepted' | 'failed' | 'skipped'

export type Mail = {
  from: { name: string; address: string }
  to: string[]
  cc?: string[]
  bcc?: string[]
  replyTo?: string
  subject: string
  text: string
  html: string
  headers?: Record<string, string>
}

export const STATUS_LABELS: Record<JobStatus, string> = {
  pending: 'Queued',
  sending: 'Sending',
  accepted: 'Accepted by mail server',
  failed: 'Failed',
  skipped: 'Not sent',
}

/** Seconds to wait after the n-th failed attempt. */
const BACKOFF = [60, 300, 900, 3600, 3 * 3600, 6 * 3600]
export const MAX_ATTEMPTS = 6

export async function enqueue(
  db: Queryable,
  job: {
    kind: JobKind
    mail: Mail | null
    submissionId?: number | null
    subscriptionId?: string | null
    status?: 'pending' | 'skipped'
    reason?: string
    clearOnSend?: boolean
  },
): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO ich_form_jobs (kind, status, submission_id, subscription_id, mail, last_error, clear_on_send, max_attempts)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [
      job.kind,
      job.status ?? 'pending',
      job.submissionId ?? null,
      job.subscriptionId ?? null,
      job.mail ? JSON.stringify(job.mail) : null,
      job.reason ?? null,
      Boolean(job.clearOnSend),
      MAX_ATTEMPTS,
    ],
  )
  return Number(rows[0].id)
}

type Claimed = { id: string; kind: JobKind; attempts: number; max_attempts: number; mail: Mail | null; clear_on_send: boolean }

/** Claim due jobs (optionally only some ids) and send them. Returns how many were attempted. */
export async function processDueJobs(opts: { ids?: number[]; limit?: number } = {}): Promise<number> {
  const { rows } = await q<Claimed>(
    `UPDATE ich_form_jobs j SET status = 'sending', attempts = j.attempts + 1, locked_until = now() + interval '2 minutes', updated_at = now()
      WHERE j.id IN (
        SELECT id FROM ich_form_jobs
         WHERE ((status = 'pending' AND next_attempt_at <= now()) OR (status = 'sending' AND locked_until < now()))
           AND ($1::bigint[] IS NULL OR id = ANY($1::bigint[]))
         ORDER BY next_attempt_at
         LIMIT $2
         FOR UPDATE SKIP LOCKED)
      RETURNING j.id, j.kind, j.attempts, j.max_attempts, j.mail, j.clear_on_send`,
    [opts.ids?.length ? opts.ids : null, opts.limit ?? 20],
  )
  for (const job of rows) await sendJob(job)
  return rows.length
}

async function sendJob(job: Claimed) {
  if (!job.mail) {
    await q(`UPDATE ich_form_jobs SET status = 'skipped', last_error = coalesce(last_error, 'Nothing to send'), updated_at = now() WHERE id = $1`, [job.id])
    return
  }
  const m = job.mail
  try {
    const info = await getTransport().sendMail({
      from: m.from,
      to: m.to,
      cc: m.cc?.length ? m.cc : undefined,
      bcc: m.bcc?.length ? m.bcc : undefined,
      replyTo: m.replyTo || undefined,
      subject: m.subject,
      text: m.text,
      html: m.html,
      headers: m.headers,
    })
    const accepted = (info.accepted ?? []).length
    if (!accepted) throw Object.assign(new Error('The mail server accepted no recipients'), { responseCode: 550 })
    await q(
      `UPDATE ich_form_jobs SET status = 'accepted', accepted_at = now(), locked_until = NULL, last_error = NULL,
              provider_response = $2, provider_message_id = $3, updated_at = now(),
              mail = CASE WHEN clear_on_send THEN NULL ELSE mail END
        WHERE id = $1`,
      [job.id, String(info.response ?? '').slice(0, 300), String(info.messageId ?? '').slice(0, 300)],
    )
  } catch (error) {
    const e = error as Error & { code?: string; responseCode?: number }
    const permanent = typeof e.responseCode === 'number' && e.responseCode >= 500 && e.responseCode !== 554
    const giveUp = permanent || job.attempts >= job.max_attempts
    const wait = BACKOFF[Math.min(job.attempts - 1, BACKOFF.length - 1)]
    // Error text only: never the message body, which may hold visitor data or confirmation links.
    const reason = [e.code, e.responseCode, e.message].filter(Boolean).join(' ').slice(0, 300)
    await q(
      `UPDATE ich_form_jobs SET status = $2, last_error = $3, locked_until = NULL,
              next_attempt_at = now() + ($4::int * interval '1 second'), updated_at = now()
        WHERE id = $1`,
      [job.id, giveUp ? 'failed' : 'pending', reason, wait],
    )
    console.error(`[forms] ${job.kind} job ${job.id} to ${m.to.map(maskEmail).join(', ')} ${giveUp ? 'failed' : 'will retry'}: ${e.code ?? ''} ${e.responseCode ?? ''}`)
  }
}

/** Staff "Retry": put a failed (or skipped-with-mail) job back in the queue with fresh attempts. */
export async function retryJob(id: number): Promise<boolean> {
  const { rowCount } = await q(
    `UPDATE ich_form_jobs SET status = 'pending', next_attempt_at = now(), max_attempts = attempts + 3, last_error = NULL, updated_at = now()
      WHERE id = $1 AND status IN ('failed', 'skipped') AND mail IS NOT NULL`,
    [id],
  )
  return Boolean(rowCount)
}

/** Delete entries past their retention period (per form, else the global default), with their files. */
export async function applyRetention(): Promise<number> {
  const settings = await loadEmailSettings()
  const globalDays = Number(settings.retentionDays ?? 365)
  const { rows } = await q<{ id: string }>(
    `SELECT s.id FROM ich_form_submissions s LEFT JOIN forms f ON f.id = s.form_id
      WHERE coalesce(f.retention_days, $1::numeric) > 0
        AND s.created_at < now() - (coalesce(f.retention_days, $1::numeric) * interval '1 day')
      LIMIT 500`,
    [globalDays],
  )
  if (!rows.length) return 0
  await deleteSubmissions(rows.map((r) => Number(r.id)))
  return rows.length
}

export async function deleteSubmissions(ids: number[]): Promise<number> {
  if (!ids.length) return 0
  const files = await q<{ storage: string }>(`SELECT storage FROM ich_form_files WHERE submission_id = ANY($1::bigint[])`, [ids])
  const { rowCount } = await q(`DELETE FROM ich_form_submissions WHERE id = ANY($1::bigint[])`, [ids])
  for (const f of files.rows) await removeStoredFile(f.storage).catch(() => undefined)
  return rowCount ?? 0
}
