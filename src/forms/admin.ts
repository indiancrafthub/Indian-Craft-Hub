import { q } from '@/auth/db'

import type { JobStatus } from './jobs'
import type { StoredEntry } from './validate'

/** Server-only queries behind Forms → Submissions. Callers check permissions first. */

export type Filters = {
  form?: string
  from?: string
  to?: string
  read?: 'read' | 'unread' | ''
  spam?: 'clean' | 'spam' | 'all' | ''
  delivery?: JobStatus | ''
  handled?: 'open' | 'handled' | ''
  q?: string
  page?: number
}

export type SubmissionRow = {
  id: number
  ref: string
  form_id: number | null
  form_name: string
  form_version: number
  source_path: string
  source_title: string | null
  data: StoredEntry[]
  visitor_email: string | null
  is_read: boolean
  is_spam: boolean
  spam_reason: string | null
  handled_at: string | null
  handled_by_name: string | null
  note: string | null
  created_at: string
  notification_status: JobStatus | null
  ack_status: JobStatus | null
  file_count: number
}

export const PAGE_SIZE = 50
const DATE = /^\d{4}-\d{2}-\d{2}$/

export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => {
    const v = sp[k]
    return (Array.isArray(v) ? v[0] : v)?.slice(0, 100) ?? ''
  }
  const pick = <T extends string>(k: string, allowed: readonly T[]) => (allowed.includes(one(k) as T) ? (one(k) as T) : ('' as T))
  return {
    form: /^\d+$/.test(one('form')) ? one('form') : '',
    from: DATE.test(one('from')) ? one('from') : '',
    to: DATE.test(one('to')) ? one('to') : '',
    read: pick('read', ['read', 'unread'] as const),
    spam: pick('spam', ['clean', 'spam', 'all'] as const),
    delivery: pick('delivery', ['pending', 'sending', 'accepted', 'failed', 'skipped'] as const),
    handled: pick('handled', ['open', 'handled'] as const),
    q: one('q').trim(),
    page: Math.max(1, Number(one('page')) || 1),
  }
}

function where(f: Filters): { sql: string; params: unknown[] } {
  const parts: string[] = []
  const params: unknown[] = []
  const p = (v: unknown) => {
    params.push(v)
    return `$${params.length}`
  }
  if (f.form) parts.push(`s.form_id = ${p(Number(f.form))}`)
  if (f.from) parts.push(`s.created_at >= ${p(f.from)}::date`)
  if (f.to) parts.push(`s.created_at < (${p(f.to)}::date + 1)`)
  if (f.read === 'read') parts.push('s.is_read')
  if (f.read === 'unread') parts.push('NOT s.is_read')
  if (f.spam !== 'all') parts.push(f.spam === 'spam' ? 's.is_spam' : 'NOT s.is_spam')
  if (f.handled === 'open') parts.push('s.handled_at IS NULL')
  if (f.handled === 'handled') parts.push('s.handled_at IS NOT NULL')
  if (f.delivery) parts.push(`EXISTS (SELECT 1 FROM ich_form_jobs j WHERE j.submission_id = s.id AND j.status = ${p(f.delivery)})`)
  if (f.q) {
    const like = p(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    parts.push(`(s.ref ILIKE ${like} OR s.visitor_email ILIKE ${like} OR s.data::text ILIKE ${like})`)
  }
  return { sql: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params }
}

const SELECT = `
  SELECT s.id::int, s.ref, s.form_id, s.form_name, s.form_version, s.source_path, s.source_title, s.data, s.visitor_email,
         s.is_read, s.is_spam, s.spam_reason, s.handled_at, u.name AS handled_by_name, s.note, s.created_at,
         n.status AS notification_status, a.status AS ack_status,
         (SELECT count(*)::int FROM ich_form_files f WHERE f.submission_id = s.id) AS file_count
    FROM ich_form_submissions s
    LEFT JOIN users u ON u.id = s.handled_by
    LEFT JOIN LATERAL (SELECT status FROM ich_form_jobs WHERE submission_id = s.id AND kind = 'notification' ORDER BY id DESC LIMIT 1) n ON true
    LEFT JOIN LATERAL (SELECT status FROM ich_form_jobs WHERE submission_id = s.id AND kind = 'acknowledgement' ORDER BY id DESC LIMIT 1) a ON true`

export async function listSubmissions(f: Filters, limit = PAGE_SIZE): Promise<{ rows: SubmissionRow[]; total: number }> {
  const w = where(f)
  const offset = ((f.page || 1) - 1) * limit
  const [rows, count] = await Promise.all([
    q<SubmissionRow>(`${SELECT} ${w.sql} ORDER BY s.created_at DESC LIMIT ${Number(limit)} OFFSET ${Number(offset)}`, w.params),
    q<{ n: number }>(`SELECT count(*)::int AS n FROM ich_form_submissions s ${w.sql}`, w.params),
  ])
  return { rows: rows.rows, total: count.rows[0]?.n ?? 0 }
}

export async function getSubmission(id: number) {
  const { rows } = await q<SubmissionRow>(`${SELECT} WHERE s.id = $1`, [id])
  if (!rows[0]) return null
  const [jobs, files] = await Promise.all([
    q<{ id: number; kind: string; status: JobStatus; attempts: number; last_error: string | null; provider_response: string | null; accepted_at: string | null; next_attempt_at: string; has_mail: boolean; to: string | null }>(
      `SELECT id::int, kind, status, attempts, last_error, provider_response, accepted_at, next_attempt_at, mail IS NOT NULL AS has_mail,
              (SELECT string_agg(x, ', ') FROM jsonb_array_elements_text(mail->'to') x) AS "to"
         FROM ich_form_jobs WHERE submission_id = $1 ORDER BY id`,
      [id],
    ),
    q<{ id: string; field_key: string; original_name: string; size_bytes: number; mime_kind: string }>(
      `SELECT id, field_key, original_name, size_bytes, mime_kind FROM ich_form_files WHERE submission_id = $1 ORDER BY created_at`,
      [id],
    ),
  ])
  return { ...rows[0], jobs: jobs.rows, files: files.rows }
}

export async function formOptions() {
  const { rows } = await q<{ id: number; name: string; status: string }>(`SELECT id, name, status FROM forms ORDER BY name`)
  return rows
}

export async function listSubscribers(page = 1) {
  const { rows } = await q<{
    id: string
    email: string
    list: string
    status: string
    first_name: string | null
    consent_version: string | null
    consented_at: string | null
    confirmed_at: string | null
    unsubscribed_at: string | null
    source_form_name: string | null
    source_path: string | null
    created_at: string
  }>(
    `SELECT id, email, list, status, first_name, consent_version, consented_at, confirmed_at, unsubscribed_at, source_form_name, source_path, created_at
       FROM ich_newsletter_subscriptions WHERE status <> 'new' ORDER BY created_at DESC LIMIT 100 OFFSET $1`,
    [(Math.max(1, page) - 1) * 100],
  )
  return rows
}

/** CSV with formula-injection protection: cells starting with = + - @ tab or CR are prefixed with '. */
export function toCsv(rows: SubmissionRow[]): string {
  const keys: { key: string; label: string }[] = []
  const seen = new Set<string>()
  for (const r of rows)
    for (const e of r.data ?? [])
      if (!seen.has(e.key)) {
        seen.add(e.key)
        keys.push({ key: e.key, label: e.label })
      }
  const head = ['Reference', 'Submitted at (UTC)', 'Form', 'Form version', 'Page', 'Read', 'Handled', 'Spam', 'Team notification', 'Acknowledgement', 'Note', ...keys.map((k) => `${k.label} [${k.key}]`)]
  const lines = [head]
  for (const r of rows) {
    const byKey = new Map((r.data ?? []).map((e) => [e.key, e.display]))
    lines.push([
      r.ref,
      new Date(r.created_at).toISOString(),
      r.form_name,
      String(r.form_version),
      r.source_path,
      r.is_read ? 'yes' : 'no',
      r.handled_at ? 'yes' : 'no',
      r.is_spam ? 'yes' : 'no',
      r.notification_status ?? '',
      r.ack_status ?? '',
      r.note ?? '',
      ...keys.map((k) => byKey.get(k.key) ?? ''),
    ])
  }
  return '﻿' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function csvCell(value: string): string {
  let v = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`
  return /[",\r\n]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v
}
