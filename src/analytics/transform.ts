/**
 * Pure report transforms (no I/O). They only reshape provider numbers; nothing is estimated,
 * smoothed or filled in. A row missing from a period is "not present", never zero.
 */
export type RangePreset = '7d' | '28d' | '90d' | 'custom'
export type Range = { start: string; end: string; prevStart: string; prevEnd: string; days: number }

const iso = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000)

/** Inclusive date range ending yesterday (Search Console's latest full-ish day) plus the previous period of equal length. */
export function dateRange(preset: RangePreset, opts: { start?: string; end?: string; today?: Date } = {}): Range {
  const today = opts.today ?? new Date()
  let start: Date
  let end: Date
  if (preset === 'custom') {
    if (!opts.start || !opts.end || !/^\d{4}-\d{2}-\d{2}$/.test(opts.start) || !/^\d{4}-\d{2}-\d{2}$/.test(opts.end)) throw new Error('Choose a start and end date.')
    start = new Date(`${opts.start}T00:00:00Z`)
    end = new Date(`${opts.end}T00:00:00Z`)
    if (end < start) throw new Error('The end date is before the start date.')
    if (end > today) throw new Error('The end date is in the future.')
    if ((end.getTime() - start.getTime()) / 86_400_000 > 486) throw new Error('Search Console keeps 16 months of data: choose a shorter range.')
  } else {
    const days = { '7d': 7, '28d': 28, '90d': 90 }[preset]
    end = addDays(new Date(`${iso(today)}T00:00:00Z`), -1)
    start = addDays(end, -(days - 1))
  }
  const days = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
  const prevEnd = addDays(start, -1)
  const prevStart = addDays(prevEnd, -(days - 1))
  return { start: iso(start), end: iso(end), prevStart: iso(prevStart), prevEnd: iso(prevEnd), days }
}

export type GscRow = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }
export type Compared = {
  key: string
  keys: string[]
  clicks: number
  impressions: number
  ctr: number
  position: number
  prev: { clicks: number; impressions: number; ctr: number; position: number } | null
  /** Positive = improved (moved up), e.g. 12.0 → 8.0 = +4.0. Null when there is no previous row. */
  positionChange: number | null
  clicksChange: number | null
}

const r1 = (n: number) => Math.round(n * 10) / 10

export function compare(current: GscRow[], previous: GscRow[]): Compared[] {
  const prev = new Map(previous.map((r) => [r.keys.join('\u0000'), r]))
  return current.map((r) => {
    const key = r.keys.join('\u0000')
    const p = prev.get(key) ?? null
    return {
      key,
      keys: r.keys,
      clicks: r.clicks,
      impressions: r.impressions,
      ctr: r.ctr,
      position: r1(r.position),
      prev: p ? { clicks: p.clicks, impressions: p.impressions, ctr: p.ctr, position: r1(p.position) } : null,
      positionChange: p ? r1(r1(p.position) - r1(r.position)) : null,
      clicksChange: p ? r.clicks - p.clicks : null,
    }
  })
}

/** Queries/pages averaging positions 11–20: close to page one. Sorted by impressions. */
export const nearFirstPage = (rows: Compared[]) => rows.filter((r) => r.position > 10 && r.position <= 20).sort((a, b) => b.impressions - a.impressions)

/** Pages that lost clicks versus the previous period (only rows present in both periods). */
export const declining = (rows: Compared[]) => rows.filter((r) => r.clicksChange !== null && r.clicksChange < 0).sort((a, b) => (a.clicksChange ?? 0) - (b.clicksChange ?? 0))

export function pathOf(url: string, origin?: string) {
  try {
    const u = new URL(url, origin)
    return u.pathname.replace(/\/+$/, '') || '/'
  } catch {
    return url
  }
}

export type LandingRow = { path: string; gscClicks: number | null; ga4Sessions: number | null; enquiries: number }

/**
 * Landing pages: Search Console clicks, GA4 sessions and accepted Forms enquiries side by side.
 * Different sources, definitions and attribution: they are never added together or reconciled.
 */
export function landingTable(gsc: { path: string; clicks: number }[] | null, ga4: { path: string; sessions: number }[] | null, enquiries: { path: string; count: number }[]): LandingRow[] {
  const map = new Map<string, LandingRow>()
  const get = (p: string) => map.get(p) ?? map.set(p, { path: p, gscClicks: gsc ? 0 : null, ga4Sessions: ga4 ? 0 : null, enquiries: 0 }).get(p)!
  for (const r of gsc ?? []) get(r.path).gscClicks = (get(r.path).gscClicks ?? 0) + r.clicks
  for (const r of ga4 ?? []) get(r.path).ga4Sessions = (get(r.path).ga4Sessions ?? 0) + r.sessions
  for (const r of enquiries) get(r.path).enquiries += r.count
  return [...map.values()].sort((a, b) => (b.gscClicks ?? 0) + (b.ga4Sessions ?? 0) + b.enquiries * 100 - ((a.gscClicks ?? 0) + (a.ga4Sessions ?? 0) + a.enquiries * 100))
}

/** CrUX record → p75 values with rating, or "insufficient field data". INP is never taken from lab data. */
export type FieldMetric = { p75: number | null; rating: 'good' | 'needs-improvement' | 'poor' | null }
export type FieldData = { scope: 'url' | 'origin'; formFactor: string; period: { first: string; last: string } | null; LCP: FieldMetric; INP: FieldMetric; CLS: FieldMetric } | { insufficient: true; scope: 'url' | 'origin' }

const THRESHOLDS = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25] } as const
const rate = (m: keyof typeof THRESHOLDS, v: number | null): FieldMetric['rating'] => (v === null ? null : v <= THRESHOLDS[m][0] ? 'good' : v <= THRESHOLDS[m][1] ? 'needs-improvement' : 'poor')

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function cruxToField(record: any, scope: 'url' | 'origin'): FieldData {
  const metrics = record?.record?.metrics
  if (!metrics) return { insufficient: true, scope }
  const p = (k: string) => {
    const v = metrics[k]?.percentiles?.p75
    return v === undefined || v === null ? null : Number(v)
  }
  const d = (x: { year: number; month: number; day: number } | undefined) => (x ? `${x.year}-${String(x.month).padStart(2, '0')}-${String(x.day).padStart(2, '0')}` : '')
  const cp = record.record.collectionPeriod
  const LCP = p('largest_contentful_paint')
  const INP = p('interaction_to_next_paint')
  const CLS = p('cumulative_layout_shift')
  if (LCP === null && INP === null && CLS === null) return { insufficient: true, scope }
  return {
    scope,
    formFactor: record.record.key?.formFactor ?? 'ALL',
    period: cp ? { first: d(cp.firstDate), last: d(cp.lastDate) } : null,
    LCP: { p75: LCP, rating: rate('LCP', LCP) },
    INP: { p75: INP, rating: rate('INP', INP) },
    CLS: { p75: CLS, rating: rate('CLS', CLS) },
  }
}

/** Per-page analytics state for the editor sidebar: always explicit, never a silent zero. */
export type PageAnalyticsState = 'unpublished' | 'disconnected' | 'permission' | 'insufficient' | 'zero' | 'data' | 'error'
export function pageState(input: { published: boolean; connected: boolean; error?: { kind: string } | null; rows: number | null; impressions: number | null }): PageAnalyticsState {
  if (!input.published) return 'unpublished'
  if (!input.connected) return 'disconnected'
  if (input.error) return input.error.kind === 'permission' ? 'permission' : input.error.kind === 'disconnected' ? 'disconnected' : 'error'
  if (input.rows === null) return 'insufficient'
  if (input.rows === 0 || !input.impressions) return 'zero'
  return 'data'
}

/** UTM link builder: lower-case, safe values; refuses personal data in parameters. */
export const UTM_PRESETS: Record<string, { source: string; medium: string }> = {
  instagram: { source: 'instagram', medium: 'social' },
  pinterest: { source: 'pinterest', medium: 'social' },
  facebook: { source: 'facebook', medium: 'social' },
  whatsapp: { source: 'whatsapp', medium: 'messaging' },
  telegram: { source: 'telegram', medium: 'messaging' },
}
export function buildUtm(base: string, p: { source: string; medium: string; campaign: string; content?: string; term?: string }): { url: string } | { error: string } {
  let u: URL
  try {
    u = new URL(base)
  } catch {
    return { error: 'Enter a full page URL starting with https://' }
  }
  if (!/^https?:$/.test(u.protocol)) return { error: 'Only http(s) links can be tagged.' }
  const clean = (v: string) =>
    v
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 60)
  const vals = { utm_source: clean(p.source), utm_medium: clean(p.medium), utm_campaign: clean(p.campaign), utm_content: clean(p.content ?? ''), utm_term: clean(p.term ?? '') }
  if (!vals.utm_source || !vals.utm_medium || !vals.utm_campaign) return { error: 'Source, medium and campaign are required.' }
  if (Object.values({ ...p }).some((v) => /@|\+?\d{9,}/.test(String(v ?? '')))) return { error: 'UTM values must not contain email addresses or phone numbers.' }
  for (const [k, v] of Object.entries(vals)) if (v) u.searchParams.set(k, v)
  return { url: u.toString() }
}
