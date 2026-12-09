/**
 * Performance Centre queue. Tests are queued (one active test per page/device/source), run one at a
 * time by the worker (see ./runner, never imported by the web app), and stored with full run details. Nothing runs on the public request path.
 *
 * Sources:
 * - local-lighthouse: headless Chromium on this server against PERF_LOCAL_BASE (default: this site).
 *   Labelled "Local lab test". Works on localhost; never contacts Google.
 * - pagespeed-insights: Google's PSI API, only for the verified public origin (never localhost,
 *   staging, preview or admin URLs), after checking the URL does not redirect off-site.
 */
import { q } from '@/auth/db'
import { NON_PRODUCTION_HOST, SERVER_URL } from '@/lib/env'

import type { PerfReport } from './normalize'

export type Source = 'local-lighthouse' | 'pagespeed-insights'
export type Device = 'mobile' | 'desktop'
export const LOCAL_BASE = (process.env.PERF_LOCAL_BASE || SERVER_URL).replace(/\/$/, '')
const PRIVATE_PATHS = /^\/(admin|studio|preview|forms\/preview|auth|api|page-api|form-api|analytics-api)(\/|$)/

export function testablePath(path: string): string | null {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return 'Choose a page on this site.'
  if (PRIVATE_PATHS.test(path)) return 'Admin, editor, preview and API URLs are never tested.'
  return null
}

export function psiBlockedReason(): string | null {
  if (NON_PRODUCTION_HOST) return 'PageSpeed Insights is only used for the public site. On local and staging hosts use the local lab test (URLs are never sent to Google).'
  if (!process.env.GOOGLE_API_KEY) return 'GOOGLE_API_KEY is not set on the server.'
  return null
}

export async function enqueuePerfRun(i: { path: string; device: Device; source: Source; requestedBy?: number | null; trigger?: 'manual' | 'scheduled' | 'cli'; note?: string }) {
  const bad = testablePath(i.path)
  if (bad) throw new Error(bad)
  if (i.source === 'pagespeed-insights') {
    const why = psiBlockedReason()
    if (why) throw new Error(why)
  }
  const url = `${i.source === 'local-lighthouse' ? LOCAL_BASE : SERVER_URL}${i.path}`
  const r = await q<{ id: string }>(
    `INSERT INTO ich_perf_runs (path, url, device, source, trigger, note, requested_by) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (path, device, source) WHERE status IN ('queued', 'running') DO NOTHING RETURNING id`,
    [i.path, url, i.device, i.source, i.trigger ?? 'manual', i.note?.slice(0, 200) ?? null, i.requestedBy ?? null],
  )
  if (r.rows[0]) return { id: Number(r.rows[0].id), deduplicated: false }
  const existing = await q<{ id: string }>(`SELECT id FROM ich_perf_runs WHERE path = $1 AND device = $2 AND source = $3 AND status IN ('queued', 'running') LIMIT 1`, [i.path, i.device, i.source])
  return { id: Number(existing.rows[0]?.id), deduplicated: true }
}

export type RunRow = { id: number; path: string; url: string; device: Device; source: Source; status: string; trigger: string; note: string | null; error: string | null; created_at: string; started_at: string | null; finished_at: string | null; report: PerfReport | null }

export async function listRuns(path: string | null, limit = 20): Promise<RunRow[]> {
  const r = await q<RunRow>(
    `SELECT id, path, url, device, source, status, trigger, note, error, created_at, started_at, finished_at, report FROM ich_perf_runs ${path ? 'WHERE path = $1' : ''} ORDER BY created_at DESC LIMIT ${Math.min(limit, 100)}`,
    path ? [path] : [],
  )
  return r.rows.map((x) => ({ ...x, id: Number(x.id) }))
}

export async function runArtifacts(id: number) {
  const r = await q<{ artifacts: unknown }>(`SELECT artifacts FROM ich_perf_runs WHERE id = $1`, [id])
  return r.rows[0]?.artifacts ?? null
}
