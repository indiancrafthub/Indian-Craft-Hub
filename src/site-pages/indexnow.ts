/**
 * Optional IndexNow notifications (off by default). Published, moved and removed page URLs are
 * queued and sent by the background worker, never during the page save. Notifications are only
 * sent from a public production origin: localhost, .test/.local hosts, previews, staging and any
 * site with ROBOTS_NOINDEX=true are skipped. Google does not take part in IndexNow; ordinary
 * Google discovery uses the sitemap and Search Console. The Google Indexing API is never used.
 */
import type { PayloadRequest } from 'payload'

import { q } from '@/auth/db'
import { NOINDEX, SERVER_URL } from '@/lib/env'

export const INDEXNOW_ENDPOINTS = [
  { label: 'IndexNow (shared: Bing, Yandex, Seznam, Naver…)', value: 'https://api.indexnow.org/indexnow' },
  { label: 'Bing', value: 'https://www.bing.com/indexnow' },
  { label: 'Yandex', value: 'https://yandex.com/indexnow' },
]

const BACKOFF = [60, 300, 900, 3600, 10800, 21600]
const MAX_ATTEMPTS = 6

/** Why this installation must not notify search engines, or null when it may. */
export function indexNowBlockedReason(origin = SERVER_URL): string | null {
  if (NOINDEX) return 'This site is set to noindex (ROBOTS_NOINDEX=true).'
  let host = ''
  try {
    const u = new URL(origin)
    host = u.hostname
    if (u.protocol !== 'https:') return 'The site address is not HTTPS.'
  } catch {
    return 'The site address is not a valid URL.'
  }
  if (/^(localhost|127\.|0\.0\.0\.0|\[?::1\]?$)/.test(host) || /\.(localhost|local|test|example|invalid)$/.test(host)) return 'Local development address.'
  if (/(^|[.-])(staging|stage|preview|dev|test|qa|sandbox)([.-]|$)/.test(host)) return 'Staging or preview address.'
  return null
}

export type IndexNowSettings = { enabled: boolean; key: string; endpoint: string }

export async function loadIndexNowSettings(req?: PayloadRequest): Promise<IndexNowSettings> {
  const { getPayloadClient } = await import('@/lib/payload')
  const payload = req?.payload ?? (await getPayloadClient())
  const s = await payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true, req })
  return { enabled: Boolean(s.indexNow?.enabled), key: String(s.indexNow?.key ?? ''), endpoint: String(s.indexNow?.endpoint || INDEXNOW_ENDPOINTS[0].value) }
}

/** Queue URLs (deduplicated: one pending notification per URL). Never throws into the save. */
export async function queueIndexNow(req: PayloadRequest, paths: (string | null | undefined)[], action: 'updated' | 'deleted') {
  try {
    const s = await loadIndexNowSettings(req)
    if (!s.enabled || !s.key) return
    const blocked = indexNowBlockedReason()
    for (const p of paths) {
      if (!p || !p.startsWith('/')) continue
      const url = `${SERVER_URL}${p === '/' ? '/' : p}`
      if (blocked) {
        await q(`INSERT INTO ich_indexnow_queue (url, action, status, last_error, next_at) VALUES ($1, $2, 'skipped', $3, now())`, [url, action, blocked])
        continue
      }
      await q(
        `INSERT INTO ich_indexnow_queue (url, action, status, next_at) VALUES ($1, $2, 'pending', now())
         ON CONFLICT (url) WHERE status = 'pending' DO UPDATE SET action = EXCLUDED.action, next_at = now(), updated_at = now()`,
        [url, action],
      )
    }
  } catch (e) {
    req.payload.logger.warn(`[indexnow] queue failed: ${(e as Error).message}`)
  }
}

/** Send due notifications in one batch per run. Called by the background worker. */
export async function processIndexNow(limit = 500): Promise<{ sent: number; failed: number; retried: number }> {
  const s = await loadIndexNowSettings()
  const out = { sent: 0, failed: 0, retried: 0 }
  if (!s.enabled || !s.key) return out
  const blocked = indexNowBlockedReason()
  const { rows } = await q<{ id: number; url: string; attempts: number }>(
    `UPDATE ich_indexnow_queue SET status = 'sending', updated_at = now()
     WHERE id IN (SELECT id FROM ich_indexnow_queue WHERE status = 'pending' AND next_at <= now() ORDER BY id LIMIT $1 FOR UPDATE SKIP LOCKED)
     RETURNING id, url, attempts`,
    [limit],
  )
  if (!rows.length) return out
  const ids = rows.map((r) => r.id)
  if (blocked) {
    await q(`UPDATE ich_indexnow_queue SET status = 'skipped', last_error = $2, updated_at = now() WHERE id = ANY($1)`, [ids, blocked])
    return out
  }
  const host = new URL(SERVER_URL).host
  let status = 0
  let error = ''
  try {
    const res = await fetch(s.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host, key: s.key, keyLocation: `${SERVER_URL}/${s.key}.txt`, urlList: [...new Set(rows.map((r) => r.url))] }),
      signal: AbortSignal.timeout(15000),
    })
    status = res.status
    if (status >= 400) error = (await res.text().catch(() => '')).slice(0, 300)
  } catch (e) {
    error = (e as Error).message
  }
  if (status === 200 || status === 202) {
    await q(`UPDATE ich_indexnow_queue SET status = 'accepted', last_code = $2, sent_at = now(), attempts = attempts + 1, updated_at = now() WHERE id = ANY($1)`, [ids, status])
    out.sent = ids.length
  } else if (status && status !== 429 && status < 500) {
    // 400 bad request, 403 key not valid, 422 URLs not on this host: retrying will not help.
    await q(`UPDATE ich_indexnow_queue SET status = 'failed', last_code = $2, last_error = $3, attempts = attempts + 1, updated_at = now() WHERE id = ANY($1)`, [ids, status, error || `HTTP ${status}`])
    out.failed = ids.length
  } else {
    for (const r of rows) {
      const attempts = r.attempts + 1
      const done = attempts >= MAX_ATTEMPTS
      await q(
        `UPDATE ich_indexnow_queue SET status = $2, attempts = $3, last_code = $4, last_error = $5, next_at = now() + ($6 || ' seconds')::interval, updated_at = now() WHERE id = $1`,
        [r.id, done ? 'failed' : 'pending', attempts, status || null, error || `HTTP ${status}`, String(BACKOFF[Math.min(attempts - 1, BACKOFF.length - 1)])],
      )
    }
    out.retried = rows.length
  }
  return out
}

export type IndexNowStatus = { status: string; action: string; code: number | null; error: string | null; queuedAt: string; sentAt: string | null } | null

export async function latestIndexNow(url: string): Promise<IndexNowStatus> {
  const { rows } = await q<{ status: string; action: string; last_code: number | null; last_error: string | null; created_at: Date; sent_at: Date | null }>(
    `SELECT status, action, last_code, last_error, created_at, sent_at FROM ich_indexnow_queue WHERE url = $1 ORDER BY id DESC LIMIT 1`,
    [url],
  )
  const r = rows[0]
  return r ? { status: r.status, action: r.action, code: r.last_code, error: r.last_error, queuedAt: r.created_at.toISOString(), sentAt: r.sent_at?.toISOString() ?? null } : null
}
