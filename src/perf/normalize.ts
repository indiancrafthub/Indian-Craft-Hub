/**
 * Turns a raw Lighthouse result (local run or PageSpeed Insights `lighthouseResult`) into the
 * stored report shape. Pure: shared by the worker, the admin views and the tests. Nothing here is
 * invented: missing values stay null ("unavailable"), never zero.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Source = 'local-lighthouse' | 'pagespeed-insights'
export type MetricId = 'FCP' | 'LCP' | 'TBT' | 'CLS' | 'SI'
export const METRIC_AUDITS: Record<MetricId, string> = {
  FCP: 'first-contentful-paint',
  LCP: 'largest-contentful-paint',
  TBT: 'total-blocking-time',
  CLS: 'cumulative-layout-shift',
  SI: 'speed-index',
}
export const METRIC_LABELS: Record<MetricId, string> = { FCP: 'First Contentful Paint', LCP: 'Largest Contentful Paint', TBT: 'Total Blocking Time', CLS: 'Cumulative Layout Shift', SI: 'Speed Index' }

export type Metric = { id: MetricId; label: string; value: number | null; unit: string | null; display: string | null; score: number | null; weight: number | null }
export type Category = {
  id: string
  title: string
  /** 0–1, or null when the runner gave no score. */
  score: number | null
  /** "fraction" categories are shown as passed/total, never as a percentage. */
  displayMode: 'numeric' | 'fraction'
  fraction: { passed: number; total: number } | null
  description: string | null
}
export type AuditBucket = 'failed' | 'insights' | 'diagnostics' | 'manual' | 'passed' | 'notApplicable' | 'errors'
export type AuditItem = {
  id: string
  title: string
  bucket: AuditBucket
  category: string[]
  score: number | null
  scoreDisplayMode: string
  displayValue: string | null
  description: string
  metrics: MetricId[]
  savings: { ms: number | null; bytes: number | null; metric: Record<string, number> | null }
  /** Small, safe summary of the first rows (URLs, selectors, snippets). */
  rows: { label: string; url?: string; selector?: string; snippet?: string; blockId?: string | null; value?: string }[]
  warnings: string[]
  error: string | null
}
export type Finding = { auditId: string; what: string; element: string | null; asset: string | null; blockId: string | null; action: string; saving: string | null; savingIsEstimate: true }
export type PerfReport = {
  schema: 1
  source: Source
  requestedUrl: string
  finalUrl: string
  device: 'mobile' | 'desktop'
  fetchedAt: string
  run: {
    lighthouseVersion: string | null
    userAgent: string | null
    formFactor: string | null
    navigationMode: string | null
    throttlingMethod: string | null
    throttling: Record<string, number> | null
    screenEmulation: { width?: number; height?: number; deviceScaleFactor?: number; mobile?: boolean } | null
    benchmarkIndex: number | null
    runWarnings: string[]
    runtimeError: string | null
  }
  categories: Category[]
  metrics: Metric[]
  audits: AuditItem[]
  findings: Finding[]
  bytes: { total: number | null; image: number | null; script: number | null; font: number | null; stylesheet: number | null; thirdParty: number | null; requests: number | null }
  artifacts: { screenshot: boolean; filmstrip: boolean; treemap: boolean }
}

const BLOCK_RE = /data-block="([^"]+)"/
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const short = (s: unknown, n = 160) => (typeof s === 'string' ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : undefined)

/** Strip query strings and fragments from asset URLs (they may carry tokens). */
export function safeUrl(u: unknown): string | undefined {
  if (typeof u !== 'string') return undefined
  try {
    const x = new URL(u)
    return `${x.origin}${x.pathname}`
  } catch {
    return short(u, 120)
  }
}

function metricMap(audit: any): MetricId[] {
  const out = new Set<MetricId>()
  for (const k of Object.keys(audit?.metricSavings ?? {})) if (['FCP', 'LCP', 'TBT', 'CLS', 'INP'].includes(k) && k !== 'INP') out.add(k as MetricId)
  for (const [m, id] of Object.entries(METRIC_AUDITS)) if (audit?.id === id) out.add(m as MetricId)
  return [...out]
}

function rowsOf(details: any): AuditItem['rows'] {
  const rows: AuditItem['rows'] = []
  const visit = (d: any) => {
    if (!d || rows.length >= 6) return
    if (d.type === 'list' && Array.isArray(d.items)) return d.items.forEach(visit)
    if (d.type === 'node') {
      rows.push({ label: short(d.nodeLabel, 80) ?? 'Element', selector: short(d.selector, 160), snippet: short(d.snippet, 200), blockId: d.snippet?.match?.(BLOCK_RE)?.[1] ?? null })
      return
    }
    if (!Array.isArray(d.items)) return
    for (const it of d.items) {
      if (rows.length >= 6) break
      const node = it.node ?? (it.type === 'node' ? it : null)
      const url = safeUrl(it.url ?? it.source?.url ?? it.entity?.url)
      const value = it.wastedBytes ? `${Math.round(it.wastedBytes / 1024)} KiB` : it.wastedMs ? `${Math.round(it.wastedMs)} ms` : it.duration ? `${Math.round(it.duration)} ms` : it.transferSize ? `${Math.round(it.transferSize / 1024)} KiB` : undefined
      const label = short(it.label ?? it.entity ?? it.groupLabel ?? it.subpart ?? node?.nodeLabel ?? url ?? it.description, 100) ?? ''
      rows.push({ label: typeof label === 'string' ? label : String(label), url, selector: short(node?.selector, 160), snippet: short(node?.snippet, 200), blockId: node?.snippet?.match?.(BLOCK_RE)?.[1] ?? null, value })
    }
  }
  visit(details)
  return rows
}

function bucketOf(a: any, inInsights: boolean, inDiagnostics: boolean): AuditBucket {
  const mode = a.scoreDisplayMode
  if (mode === 'error') return 'errors'
  if (mode === 'notApplicable') return 'notApplicable'
  if (mode === 'manual') return 'manual'
  if (inInsights) return a.score !== null && a.score >= 0.9 ? 'passed' : 'insights'
  if (mode === 'informative') return inDiagnostics ? 'diagnostics' : 'passed'
  if (a.score === null) return 'diagnostics'
  return a.score >= 0.9 ? 'passed' : 'failed'
}

const ACTIONS: Record<string, string> = {
  'image-delivery-insight': 'Serve the image at the size it is displayed (responsive sizes) in WebP/AVIF. In the builder: Image or Hero block → choose a smaller width, or replace the upload with a smaller original.',
  'lcp-discovery-insight': 'Make the LCP image discoverable in the HTML and load it with high priority; never lazy-load it.',
  'lcp-breakdown-insight': 'Look at the largest LCP sub-part: server response, resource load delay or render delay, and fix that part first.',
  'render-blocking-insight': 'Inline or defer the render-blocking stylesheet/script, or reduce its size.',
  'legacy-javascript-insight': 'Remove polyfills for features every supported browser already has.',
  'duplicated-javascript-insight': 'Bundle the shared module once.',
  'third-parties-insight': 'Load third-party scripts only after consent and after the page is interactive; remove unused ones.',
  'cls-culprits-insight': 'Reserve space (width/height or aspect-ratio) for the shifting element so content does not move.',
  'font-display-insight': 'Use font-display: swap or the system font stack.',
  'unused-javascript': 'Split the bundle so this page only loads the JavaScript it uses.',
  'unused-css-rules': 'Remove or split CSS that this page does not use.',
  'mainthread-work-breakdown': 'Reduce JavaScript executed during load (hydrate fewer components).',
  'bootup-time': 'Reduce JavaScript executed during load (hydrate fewer components).',
  'long-tasks': 'Break up long tasks; defer non-essential work until after load.',
  'dom-size-insight': 'Render fewer DOM elements (paginate or collapse long lists).',
  'document-latency-insight': 'Speed up the HTML response: cache the page or reduce server work.',
  'cache-insight': 'Serve static assets with a long cache lifetime.',
  'network-dependency-tree-insight': 'Shorten chains of critical requests (preload what is discovered late).',
  'non-composited-animations': 'Animate only transform and opacity.',
  'forced-reflow-insight': 'Avoid reading layout right after changing styles in scripts.',
}

/** The three most actionable findings: largest estimated savings first, each tied to an asset or element. */
function topFindings(audits: AuditItem[], raw: Record<string, any>): Finding[] {
  const candidates = audits
    .filter((a) => a.bucket === 'failed' || a.bucket === 'insights')
    .filter((a) => a.category.includes('performance'))
    .map((a) => {
      const ms = a.savings.ms ?? Math.max(0, ...Object.entries(a.savings.metric ?? {}).filter(([k]) => k !== 'CLS').map(([, v]) => v))
      const cls = a.savings.metric?.CLS ?? 0
      const weight = (ms || 0) + cls * 5000 + (a.savings.bytes ?? 0) / 1000
      return { a, weight }
    })
    .filter((x) => x.weight > 0)
    .sort((x, y) => y.weight - x.weight)
    .slice(0, 3)
  return candidates.map(({ a }) => {
    const first = a.rows.find((r) => r.selector || r.url) ?? a.rows[0]
    const savingParts = [a.savings.ms ? `~${Math.round(a.savings.ms)} ms` : null, a.savings.bytes ? `~${Math.round(a.savings.bytes / 1024)} KiB` : null, ...Object.entries(a.savings.metric ?? {}).filter(([, v]) => v > 0).map(([k, v]) => (k === 'CLS' ? `CLS −${v.toFixed(3)}` : `${k} ~${Math.round(v)} ms`))].filter(Boolean)
    return {
      auditId: a.id,
      what: `${a.title}${a.displayValue ? ` (${a.displayValue})` : ''}`,
      element: first?.selector ?? (first?.snippet ? first.snippet : null) ?? null,
      asset: first?.url ?? null,
      blockId: a.rows.find((r) => r.blockId)?.blockId ?? null,
      action: ACTIONS[a.id] ?? (raw[a.id]?.description ? String(raw[a.id].description).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').split('. ')[0] + '.' : 'See the audit details.'),
      saving: savingParts.length ? [...new Set(savingParts)].join(', ') : null,
      savingIsEstimate: true,
    }
  })
}

export function normalizeLhr(lhr: any, opts: { source: Source; device: 'mobile' | 'desktop'; requestedUrl?: string }): PerfReport {
  const audits = lhr.audits ?? {}
  const insightIds = new Set<string>()
  const diagIds = new Set<string>()
  const catOf = new Map<string, string[]>()
  for (const [cid, c] of Object.entries<any>(lhr.categories ?? {})) {
    for (const ref of c.auditRefs ?? []) {
      catOf.set(ref.id, [...(catOf.get(ref.id) ?? []), cid])
      if (ref.group === 'insights') insightIds.add(ref.id)
      if (ref.group === 'diagnostics') diagIds.add(ref.id)
    }
  }
  const categories: Category[] = Object.entries<any>(lhr.categories ?? {}).map(([id, c]) => {
    const scored = (c.auditRefs ?? []).filter((r: any) => r.weight > 0 && audits[r.id] && !['notApplicable', 'manual', 'informative', 'error'].includes(audits[r.id].scoreDisplayMode))
    const passed = scored.filter((r: any) => (audits[r.id].score ?? 0) >= 0.9).length
    const fractionMode = c.categoryScoreDisplayMode === 'fraction'
    return { id, title: c.title ?? id, score: num(c.score), displayMode: fractionMode ? 'fraction' : 'numeric', fraction: fractionMode ? { passed, total: scored.length } : null, description: c.description ?? null }
  })
  const perfRefs = new Map<string, number>((lhr.categories?.performance?.auditRefs ?? []).map((r: any) => [r.id, r.weight]))
  const metrics: Metric[] = (Object.keys(METRIC_AUDITS) as MetricId[]).map((m) => {
    const a = audits[METRIC_AUDITS[m]]
    return { id: m, label: METRIC_LABELS[m], value: num(a?.numericValue), unit: a?.numericUnit ?? null, display: a?.displayValue ?? null, score: num(a?.score), weight: perfRefs.get(METRIC_AUDITS[m]) ?? null }
  })
  const items: AuditItem[] = Object.values<any>(audits)
    .filter((a) => a.id !== 'final-screenshot' && a.id !== 'screenshot-thumbnails' && a.id !== 'script-treemap-data' && a.id !== 'main-thread-tasks' && a.id !== 'network-requests' && a.id !== 'resource-summary')
    .filter((a) => catOf.has(a.id))
    .map((a) => ({
      id: a.id,
      title: a.title,
      bucket: bucketOf(a, insightIds.has(a.id), diagIds.has(a.id)),
      category: catOf.get(a.id) ?? [],
      score: num(a.score),
      scoreDisplayMode: a.scoreDisplayMode,
      displayValue: a.displayValue ?? null,
      description: String(a.description ?? '').slice(0, 600),
      metrics: metricMap(a),
      savings: { ms: num(a.details?.overallSavingsMs) ?? num(a.numericUnit === 'millisecond' && a.details?.type === 'opportunity' ? a.numericValue : null), bytes: num(a.details?.overallSavingsBytes), metric: a.metricSavings ?? null },
      rows: rowsOf(a.details),
      warnings: (a.warnings ?? []).map((w: unknown) => String(w).slice(0, 200)),
      error: a.errorMessage ? String(a.errorMessage).slice(0, 300) : null,
    }))
  const rs = audits['resource-summary']?.details?.items ?? []
  const size = (t: string) => num(rs.find((r: any) => r.resourceType === t)?.transferSize)
  const req = num(rs.find((r: any) => r.resourceType === 'total')?.requestCount)
  const s = lhr.configSettings ?? {}
  return {
    schema: 1,
    source: opts.source,
    requestedUrl: opts.requestedUrl ?? lhr.requestedUrl ?? lhr.finalDisplayedUrl,
    finalUrl: lhr.finalDisplayedUrl ?? lhr.finalUrl ?? lhr.requestedUrl,
    device: opts.device,
    fetchedAt: lhr.fetchTime ?? new Date().toISOString(),
    run: {
      lighthouseVersion: lhr.lighthouseVersion ?? null,
      userAgent: lhr.environment?.networkUserAgent ?? lhr.userAgent ?? null,
      formFactor: s.formFactor ?? null,
      navigationMode: lhr.gatherMode ?? null,
      throttlingMethod: s.throttlingMethod ?? null,
      throttling: s.throttling ?? null,
      screenEmulation: s.screenEmulation ?? null,
      benchmarkIndex: num(lhr.environment?.benchmarkIndex),
      runWarnings: (lhr.runWarnings ?? []).map((w: unknown) => String(w).slice(0, 300)),
      runtimeError: lhr.runtimeError?.message ?? null,
    },
    categories,
    metrics,
    audits: items,
    findings: topFindings(items, audits),
    bytes: { total: size('total'), image: size('image'), script: size('script'), font: size('font'), stylesheet: size('stylesheet'), thirdParty: size('third-party'), requests: req },
    artifacts: { screenshot: Boolean(audits['final-screenshot']?.details?.data), filmstrip: Boolean(audits['screenshot-thumbnails']?.details?.items?.length), treemap: Boolean(audits['script-treemap-data']?.details) },
  }
}

/** Heavy visual artefacts, stored separately and loaded only when the owner opens the report. */
export function extractArtifacts(lhr: any) {
  const a = lhr.audits ?? {}
  return {
    screenshot: a['final-screenshot']?.details?.data ?? null,
    filmstrip: (a['screenshot-thumbnails']?.details?.items ?? []).map((i: any) => ({ timing: i.timing, data: i.data })),
    treemap: (a['script-treemap-data']?.details?.nodes ?? []).map((n: any) => ({ name: safeUrl(n.name) ?? n.name, resourceBytes: n.resourceBytes, unusedBytes: n.unusedBytes ?? null })),
  }
}
