/**
 * Cached provider reports (server only). Responses are stored per site/provider/property/query in
 * ich_analytics_reports with the source, fetch time, reporting timezone and data freshness. A
 * provider failure returns the last good copy (marked stale) with the error, never made-up numbers.
 *
 * ANALYTICS_FIXTURES=true (local/staging hosts only) serves clearly labelled fixture data so the
 * screens and tests can run without Google credentials.
 */
import { createHash } from 'node:crypto'

import { q } from '@/auth/db'
import { NON_PRODUCTION_HOST, SERVER_URL } from '@/lib/env'

import { getConnection, googleApi, keyApi, ProviderError } from './google'
import { cruxToField, type FieldData, type GscRow } from './transform'

export const FIXTURES = process.env.ANALYTICS_FIXTURES === 'true' && NON_PRODUCTION_HOST
export const SITE = SERVER_URL

export type ReportMeta = {
  source: string
  fetchedAt: string
  stale: boolean
  fixture: boolean
  timezone?: string | null
  /** First date whose data may still change (Search Console "fresh" data). */
  firstIncompleteDate?: string | null
  note?: string
  error?: { kind: string; message: string } | null
}
export type Report<T> = { data: T; meta: ReportMeta }

const keyOf = (o: unknown) => createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 32)

async function cached<T>(provider: 'gsc' | 'ga4' | 'crux' | 'inspection' | 'sitemaps', property: string, query: unknown, ttlSec: number, source: string, fetcher: () => Promise<{ data: T; meta?: Partial<ReportMeta> }>, opts: { force?: boolean } = {}): Promise<Report<T>> {
  const qk = keyOf(query)
  const hit = await q<{ data: T; meta: Partial<ReportMeta>; fetched_at: Date; expires_at: Date }>(
    `SELECT data, meta, fetched_at, expires_at FROM ich_analytics_reports WHERE site = $1 AND provider = $2 AND property = $3 AND query_key = $4`,
    [SITE, provider, property, qk],
  )
  const row = hit.rows[0]
  if (row && !opts.force && new Date(row.expires_at) > new Date()) return { data: row.data, meta: { ...(row.meta as ReportMeta), source, fetchedAt: new Date(row.fetched_at).toISOString(), stale: false, fixture: Boolean(row.meta?.fixture) } }
  try {
    const fresh = await fetcher()
    const meta = { ...fresh.meta, source, fixture: FIXTURES }
    await q(
      `INSERT INTO ich_analytics_reports (site, provider, property, query_key, query, data, meta, fetched_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now(), now() + ($8 || ' seconds')::interval)
       ON CONFLICT (site, provider, property, query_key) DO UPDATE SET data = EXCLUDED.data, meta = EXCLUDED.meta, query = EXCLUDED.query, fetched_at = now(), expires_at = EXCLUDED.expires_at`,
      [SITE, provider, property, qk, JSON.stringify(query), JSON.stringify(fresh.data), JSON.stringify(meta), String(ttlSec)],
    )
    return { data: fresh.data, meta: { ...meta, fetchedAt: new Date().toISOString(), stale: false, fixture: FIXTURES } as ReportMeta }
  } catch (e) {
    const err = e instanceof ProviderError ? { kind: e.kind, message: e.message } : { kind: 'provider', message: (e as Error).message }
    if (row) return { data: row.data, meta: { ...(row.meta as ReportMeta), source, fetchedAt: new Date(row.fetched_at).toISOString(), stale: true, fixture: Boolean(row.meta?.fixture), error: err } }
    throw e
  }
}

/* ------------------------------------------------------------------ Search Console */

export type GscQuery = { start: string; end: string; dimensions: ('query' | 'page' | 'country' | 'device' | 'date')[]; filters?: { dimension: 'query' | 'page' | 'country' | 'device'; operator: 'equals' | 'contains'; expression: string }[]; rowLimit?: number }

export async function gscProperty(): Promise<string> {
  if (FIXTURES) return 'sc-domain:fixture.test'
  const c = await getConnection()
  if (!c) throw new ProviderError('Google is not connected.', 'disconnected')
  if (!c.gsc_site) throw new ProviderError('Choose the Search Console property under Connections.', 'invalid')
  return c.gsc_site
}

export async function gscQuery(query: GscQuery, opts: { force?: boolean } = {}): Promise<Report<GscRow[]>> {
  const site = await gscProperty()
  const body = {
    startDate: query.start,
    endDate: query.end,
    dimensions: query.dimensions,
    type: 'web',
    dataState: 'all',
    aggregationType: query.dimensions.includes('page') ? 'byPage' : 'auto',
    rowLimit: Math.min(query.rowLimit ?? 1000, 5000),
    ...(query.filters?.length ? { dimensionFilterGroups: [{ groupType: 'and', filters: query.filters }] } : {}),
  }
  return cached('gsc', site, body, 6 * 3600, 'Google Search Console · Search Analytics API (web search)', async () => {
    if (FIXTURES) return { data: fixtureGsc(query), meta: { firstIncompleteDate: query.end, timezone: 'America/Los_Angeles (Search Console reporting day)' } }
    const r = await googleApi<{ rows?: GscRow[]; responseAggregationType?: string; metadata?: { first_incomplete_date?: string } }>(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { method: 'POST', body })
    return { data: r.rows ?? [], meta: { firstIncompleteDate: r.metadata?.first_incomplete_date ?? null, timezone: 'America/Los_Angeles (Search Console reporting day)', note: `Aggregation: ${r.responseAggregationType ?? 'auto'}` } }
  }, opts)
}

export async function gscSites(): Promise<{ siteUrl: string; permissionLevel: string }[]> {
  if (FIXTURES) return [{ siteUrl: 'sc-domain:fixture.test', permissionLevel: 'siteOwner' }]
  const r = await googleApi<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>('https://www.googleapis.com/webmasters/v3/sites')
  return r.siteEntry ?? []
}

export async function sitemapsStatus(opts: { force?: boolean } = {}) {
  const site = await gscProperty()
  return cached('sitemaps', site, { list: true }, 6 * 3600, 'Google Search Console · Sitemaps API', async () => {
    if (FIXTURES) return { data: [{ path: `${SITE}/sitemap.xml`, lastSubmitted: '2026-12-01T10:00:00Z', lastDownloaded: '2026-12-08T03:00:00Z', isPending: false, warnings: '0', errors: '0', contents: [{ type: 'web', submitted: '17' }] }] }
    const r = await googleApi<{ sitemap?: unknown[] }>(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/sitemaps`)
    return { data: r.sitemap ?? [] }
  }, opts)
}

/** URL Inspection: on demand only, cached 24 h, with a daily budget below Google's 2,000/day per property. */
export const INSPECTION_DAILY_BUDGET = 1500
export async function inspectUrl(url: string, opts: { force?: boolean } = {}) {
  const site = await gscProperty()
  if (opts.force) {
    const used = await q<{ n: string }>(`SELECT count(*) n FROM ich_analytics_reports WHERE provider = 'inspection' AND fetched_at > date_trunc('day', now())`)
    if (Number(used.rows[0]?.n ?? 0) >= INSPECTION_DAILY_BUDGET) throw new ProviderError(`Daily URL Inspection budget (${INSPECTION_DAILY_BUDGET}) used. Cached results are still available; try again tomorrow.`, 'quota')
  }
  return cached('inspection', site, { url }, 24 * 3600, 'Google Search Console · URL Inspection API', async () => {
    if (FIXTURES) return { data: { inspectionResult: { indexStatusResult: { verdict: 'PASS', coverageState: 'Submitted and indexed', robotsTxtState: 'ALLOWED', indexingState: 'INDEXING_ALLOWED', lastCrawlTime: '2026-12-05T08:12:00Z', pageFetchState: 'SUCCESSFUL', googleCanonical: url, userCanonical: url, crawledAs: 'MOBILE' } } } }
    return { data: await googleApi<unknown>('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { method: 'POST', body: { inspectionUrl: url, siteUrl: site } }) }
  }, opts)
}

/* ------------------------------------------------------------------ GA4 Data API */

export type Ga4Query = { start: string; end: string; dimensions: string[]; metrics: string[]; limit?: number; filter?: { dimension: string; value: string } }
export type Ga4Table = { headers: string[]; rows: (string | number)[][]; totals: (string | number)[] | null }

export async function ga4Report(query: Ga4Query, opts: { force?: boolean } = {}): Promise<Report<Ga4Table>> {
  let property = 'fixture'
  if (!FIXTURES) {
    const c = await getConnection()
    if (!c) throw new ProviderError('Google is not connected.', 'disconnected')
    if (!c.ga4_property) throw new ProviderError('Choose the GA4 property under Connections.', 'invalid')
    property = c.ga4_property
  }
  const body = {
    dateRanges: [{ startDate: query.start, endDate: query.end }],
    dimensions: query.dimensions.map((name) => ({ name })),
    metrics: query.metrics.map((name) => ({ name })),
    limit: String(Math.min(query.limit ?? 250, 1000)),
    metricAggregations: ['TOTAL'],
    keepEmptyRows: false,
    ...(query.filter ? { dimensionFilter: { filter: { fieldName: query.filter.dimension, stringFilter: { matchType: 'EXACT', value: query.filter.value } } } } : {}),
  }
  return cached('ga4', property, body, 6 * 3600, 'Google Analytics 4 · Data API (runReport)', async () => {
    if (FIXTURES) return { data: fixtureGa4(query), meta: { timezone: 'Asia/Kolkata (property time zone)', note: 'Attribution: session-scoped (first event of the session)' } }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = await googleApi<any>(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`, { method: 'POST', body })
    const headers = [...(r.dimensionHeaders ?? []).map((h: { name: string }) => h.name), ...(r.metricHeaders ?? []).map((h: { name: string }) => h.name)]
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const toRow = (row: any) => [...(row.dimensionValues ?? []).map((v: { value: string }) => v.value), ...(row.metricValues ?? []).map((v: { value: string }) => Number(v.value))]
    return {
      data: { headers, rows: (r.rows ?? []).map(toRow), totals: r.totals?.[0] ? toRow(r.totals[0]).slice(query.dimensions.length) : null },
      meta: { timezone: r.metadata?.timeZone ?? null, note: `Attribution: session-scoped dimensions${r.metadata?.dataLossFromOtherRow ? ' · some rows grouped into “(other)” by GA4' : ''}${r.metadata?.subjectToThresholding ? ' · thresholding applied by GA4' : ''}` },
    }
  }, opts)
}

/* ------------------------------------------------------------------ CrUX field data */

export async function cruxField(target: string, scope: 'url' | 'origin', formFactor: 'PHONE' | 'DESKTOP' = 'PHONE', opts: { force?: boolean } = {}): Promise<Report<FieldData>> {
  return cached('crux', `${scope}:${target}`, { formFactor }, 24 * 3600, 'Chrome UX Report API (real Chrome users, 28-day rolling window, p75)', async () => {
    if (FIXTURES) return { data: scope === 'url' ? { insufficient: true as const, scope } : cruxToField(FIXTURE_CRUX, scope) }
    try {
      const r = await keyApi<unknown>('https://chromeuxreport.googleapis.com/v1/records:queryRecord', { method: 'POST', body: { [scope]: target, formFactor } })
      return { data: cruxToField(r, scope) }
    } catch (e) {
      if (e instanceof ProviderError && e.kind === 'not_found') return { data: { insufficient: true as const, scope } }
      throw e
    }
  }, opts)
}

/* ------------------------------------------------------------------ fixtures (labelled, test only) */

const FIXTURE_QUERIES = ['blue pottery jaipur', 'banarasi silk saree weaving', 'pashmina shawl kashmir', 'longpi pottery', 'indian handicrafts blog', 'madhubani painting']
function fixtureGsc(query: GscQuery): GscRow[] {
  const seed = query.start.split('-').map(Number).reduce((a, b) => a + b, 0)
  const pages = ['/', '/blog', '/blog/jaipur-blue-pottery', '/blog/banarasi-silk-weaving', '/blog/pashmina-of-kashmir', '/contact']
  const rows: GscRow[] = []
  for (let i = 0; i < FIXTURE_QUERIES.length; i++) {
    const keys = query.dimensions.map((d) => (d === 'query' ? FIXTURE_QUERIES[i] : d === 'page' ? `https://fixture.test${pages[i]}` : d === 'country' ? 'ind' : d === 'device' ? 'MOBILE' : query.end))
    const impressions = 40 + ((seed * (i + 3)) % 400)
    const clicks = Math.floor(impressions / (6 + i))
    rows.push({ keys, impressions, clicks, ctr: clicks / impressions, position: 3 + ((seed + i * 5) % 18) + 0.4 })
  }
  return rows.filter((r) => !query.filters?.some((f) => (f.operator === 'equals' ? !r.keys.includes(f.expression) : !r.keys.some((k) => k.includes(f.expression)))))
}
function fixtureGa4(query: Ga4Query): Ga4Table {
  const dims = ['/', '/blog', '/blog/jaipur-blue-pottery', '/contact']
  const rows = dims.map((p, i) => [...query.dimensions.map((d) => (d.toLowerCase().includes('landing') || d === 'pagePath' ? p : d.includes('ource') ? ['google / organic', 'instagram / social', '(direct) / (none)', 'whatsapp / messaging'][i] : d.includes('ampaign') ? ['(organic)', 'diwali-2026', '(direct)', '(not set)'][i] : 'x')), ...query.metrics.map((_, j) => 120 - i * 25 - j * 7)])
  return { headers: [...query.dimensions, ...query.metrics], rows, totals: query.metrics.map((_, j) => rows.reduce((s, r) => s + Number(r[query.dimensions.length + j]), 0)) }
}
const FIXTURE_CRUX = { record: { key: { formFactor: 'PHONE', origin: 'https://fixture.test' }, metrics: { largest_contentful_paint: { percentiles: { p75: 2310 } }, interaction_to_next_paint: { percentiles: { p75: 168 } }, cumulative_layout_shift: { percentiles: { p75: '0.04' } } }, collectionPeriod: { firstDate: { year: 2026, month: 11, day: 9 }, lastDate: { year: 2026, month: 12, day: 6 } } } }
