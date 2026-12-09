/**
 * Worker-only part of the Performance Centre: runs queued tests. Imported by the background worker
 * (src/scripts/forms-worker.ts), never by the web app, so Lighthouse stays out of the server bundle.
 */
import { keyApi } from '@/analytics/google'
import { q } from '@/auth/db'
import { SERVER_URL } from '@/lib/env'

import { enqueuePerfRun, LOCAL_BASE, psiBlockedReason, type Device, type Source } from './jobs'
import { extractArtifacts, normalizeLhr, type PerfReport } from './normalize'

/** Refuse a PSI URL that redirects to another host (e.g. a parked or hijacked domain). */
async function checkRedirects(url: string) {
  let current = url
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(10_000) })
    if (res.status < 300 || res.status >= 400) return
    const next = new URL(res.headers.get('location') ?? '', current)
    if (next.host !== new URL(SERVER_URL).host) throw new Error(`The page redirects to another site (${next.host}); not sent to PageSpeed Insights.`)
    current = next.toString()
  }
  throw new Error('Too many redirects.')
}

async function runOne(run: { id: string; url: string; path: string; device: Device; source: Source }): Promise<{ report: PerfReport; artifacts: unknown }> {
  if (run.source === 'local-lighthouse') {
    // The worker's own PERF_LOCAL_BASE decides where local tests run (e.g. a production build on :3100).
    const url = `${LOCAL_BASE}${run.path}`
    if (url !== run.url) await q(`UPDATE ich_perf_runs SET url = $2 WHERE id = $1`, [run.id, url])
    const { runLighthouse } = await import('./lighthouse')
    const lhr = await runLighthouse(url, { device: run.device })
    return { report: normalizeLhr(lhr, { source: 'local-lighthouse', device: run.device, requestedUrl: url }), artifacts: extractArtifacts(lhr) }
  }
  const why = psiBlockedReason()
  if (why) throw new Error(why)
  if (!run.url.startsWith(`${SERVER_URL}/`) && run.url !== SERVER_URL) throw new Error('Only the verified public origin is sent to PageSpeed Insights.')
  await checkRedirects(run.url)
  const u = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed')
  u.searchParams.set('url', run.url)
  u.searchParams.set('strategy', run.device === 'mobile' ? 'MOBILE' : 'DESKTOP')
  for (const c of ['PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES', 'SEO']) u.searchParams.append('category', c)
  const r = await keyApi<{ lighthouseResult?: unknown }>(u.toString())
  if (!r.lighthouseResult) throw new Error('PageSpeed Insights returned no Lighthouse result.')
  return { report: normalizeLhr(r.lighthouseResult, { source: 'pagespeed-insights', device: run.device, requestedUrl: run.url }), artifacts: extractArtifacts(r.lighthouseResult) }
}

/** Claim and run queued tests (one at a time: Lighthouse needs the CPU to itself for stable numbers). */
export async function processPerfRuns(limit = 1): Promise<number> {
  // Runs stuck in "running" for 10 minutes (worker crashed) are marked failed so the page can be retested.
  await q(`UPDATE ich_perf_runs SET status = 'failed', error = 'The test stopped unexpectedly (worker restarted).', finished_at = now() WHERE status = 'running' AND started_at < now() - interval '10 minutes'`)
  let done = 0
  for (let i = 0; i < limit; i++) {
    const claimed = await q<{ id: string; url: string; device: Device; source: Source; path: string; requested_by: number | null }>(
      `UPDATE ich_perf_runs SET status = 'running', started_at = now() WHERE id = (
         SELECT id FROM ich_perf_runs WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED
       ) RETURNING id, url, device, source, path, requested_by`,
    )
    const run = claimed.rows[0]
    if (!run) break
    try {
      const { report, artifacts } = await runOne(run)
      await q(`UPDATE ich_perf_runs SET status = 'done', report = $2, artifacts = $3, finished_at = now(), error = NULL WHERE id = $1`, [run.id, JSON.stringify(report), JSON.stringify(artifacts)])
    } catch (e) {
      await q(`UPDATE ich_perf_runs SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`, [run.id, String((e as Error).message).replace(/key=[\w-]+/g, 'key=[redacted]').slice(0, 500)])
    }
    const { audit } = await import('@/auth/audit')
    await audit({ event: 'perf.test_run', outcome: 'info', actorId: run.requested_by, details: { path: run.path, device: run.device, source: run.source } })
    done++
  }
  return done
}

/** Weekly scheduled baselines, only when switched on in Analytics settings. */
export async function scheduleIfDue(routes: string[]) {
  const { getPayloadClient } = await import('@/lib/payload')
  const payload = await getPayloadClient()
  const s = (await payload.findGlobal({ slug: 'analytics-settings', depth: 0, overrideAccess: true })) as { perf?: { schedule?: string | null } }
  if (s.perf?.schedule !== 'weekly') return 0
  const last = await q<{ at: Date | null }>(`SELECT max(created_at) at FROM ich_perf_runs WHERE trigger = 'scheduled'`)
  if (last.rows[0]?.at && Date.now() - new Date(last.rows[0].at).getTime() < 7 * 86_400_000) return 0
  let n = 0
  for (const path of routes) {
    await enqueuePerfRun({ path, device: 'mobile', source: 'local-lighthouse', trigger: 'scheduled', note: 'Weekly scheduled baseline' })
    n++
  }
  return n
}

