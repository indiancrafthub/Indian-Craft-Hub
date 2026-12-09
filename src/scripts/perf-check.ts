/**
 * Repeatable local mobile performance check (local lab data, not field data).
 *
 *   pnpm perf:check                       run against http://localhost:3100 (a `next start` build)
 *   pnpm perf:check -- --baseline         save the results as the new baseline (perf/baseline.json)
 *   pnpm perf:check -- --base=http://localhost:3200 --runs=3
 *
 * Reports Performance score, LCP, TBT, CLS, FCP, Speed Index, transferred image bytes and public
 * JavaScript bytes per representative route, and fails when a budget in perf/budgets.json is exceeded.
 * Budgets are derived from the saved baseline. Uses the median of N runs per route.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

import { runLighthouse } from '@/perf/lighthouse'
import { normalizeLhr, type PerfReport } from '@/perf/normalize'

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1]
const BASE = (arg('base') || process.env.PERF_BASE || 'http://localhost:3100').replace(/\/$/, '')
const RUNS = Number(arg('runs') || 3)
const saveBaseline = process.argv.includes('--baseline')
const ROUTES: { name: string; path: string }[] = JSON.parse(readFileSync('perf/routes.json', 'utf-8'))

type Row = { route: string; path: string; performance: number | null; LCP: number | null; TBT: number | null; CLS: number | null; FCP: number | null; SI: number | null; imageBytes: number | null; scriptBytes: number | null; totalBytes: number | null }
const median = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null).sort((a, b) => a - b)
  return v.length ? v[Math.floor(v.length / 2)] : null
}
const m = (r: PerfReport, id: string) => r.metrics.find((x) => x.id === id)?.value ?? null

const rows: Row[] = []
for (const r of ROUTES) {
  const reports: PerfReport[] = []
  for (let i = 0; i < RUNS; i++) reports.push(normalizeLhr(await runLighthouse(`${BASE}${r.path}`, { device: 'mobile' }), { source: 'local-lighthouse', device: 'mobile' }))
  const row: Row = {
    route: r.name,
    path: r.path,
    performance: median(reports.map((x) => (x.categories.find((c) => c.id === 'performance')?.score ?? null) as number | null)),
    LCP: median(reports.map((x) => m(x, 'LCP'))),
    TBT: median(reports.map((x) => m(x, 'TBT'))),
    CLS: median(reports.map((x) => m(x, 'CLS'))),
    FCP: median(reports.map((x) => m(x, 'FCP'))),
    SI: median(reports.map((x) => m(x, 'SI'))),
    imageBytes: median(reports.map((x) => x.bytes.image)),
    scriptBytes: median(reports.map((x) => x.bytes.script)),
    totalBytes: median(reports.map((x) => x.bytes.total)),
  }
  rows.push(row)
  console.log(`${r.name.padEnd(14)} perf ${row.performance === null ? '—' : Math.round(row.performance * 100)}  LCP ${Math.round(row.LCP ?? 0)}ms  TBT ${Math.round(row.TBT ?? 0)}ms  CLS ${(row.CLS ?? 0).toFixed(3)}  FCP ${Math.round(row.FCP ?? 0)}ms  SI ${Math.round(row.SI ?? 0)}ms  img ${((row.imageBytes ?? 0) / 1024).toFixed(0)}KiB  js ${((row.scriptBytes ?? 0) / 1024).toFixed(0)}KiB`)
}

const meta = { base: BASE, runs: RUNS, device: 'mobile', throttling: 'Lighthouse simulated (mobile defaults)', label: 'Local lab test', at: new Date().toISOString() }
writeFileSync('perf/last-run.json', JSON.stringify({ meta, rows }, null, 2))
if (saveBaseline) {
  writeFileSync('perf/baseline.json', JSON.stringify({ meta, rows }, null, 2))
  console.log('Saved perf/baseline.json')
}

// Budgets: per-route limits (derived from the baseline with headroom); fail when exceeded.
if (existsSync('perf/budgets.json')) {
  const budgets: Record<string, Partial<Record<keyof Row, number>>> = JSON.parse(readFileSync('perf/budgets.json', 'utf-8'))
  const over: string[] = []
  for (const row of rows) {
    const b = budgets[row.route] ?? budgets['*'] ?? {}
    for (const [k, limit] of Object.entries(b)) {
      const v = row[k as keyof Row] as number | null
      if (v === null || limit === undefined) continue
      if (k === 'performance' ? v < limit : v > limit) over.push(`${row.route}: ${k} ${v} vs budget ${limit}`)
    }
  }
  if (over.length) {
    console.log(`\nBUDGET EXCEEDED\n${over.join('\n')}`)
    process.exit(1)
  }
  console.log('\nAll budgets met.')
}
process.exit(0)
