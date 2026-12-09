/**
 * Staff API for Analytics & Tracking. Reports: Owner, Admin, Editor and SEO Helper (read-only).
 * Connect / disconnect / test / choose property: Owner, or an Admin the Owner authorised.
 * Secrets never leave the server; every POST needs the double-submit CSRF token and our Origin.
 */
import { NextResponse } from 'next/server'
import type { Payload } from 'payload'

import { audit } from '@/auth/audit'
import { COOKIES, CSRF_HEADER, SITE_ORIGIN } from '@/auth/config'
import { q } from '@/auth/db'
import { readCookie } from '@/auth/request'
import type { StaffUser } from '@/auth/roles'
import { getPublicAnalytics } from '@/analytics/config'
import { apiKeyConfigured, disconnect, exchangeCode, getConnection, googleApi, oauthConfigured, oauthStart, ProviderError, setConnectionTargets, verifyState } from '@/analytics/google'
import { cruxField, FIXTURES, ga4Report, gscQuery, gscSites, inspectUrl, type Report, sitemapsStatus } from '@/analytics/reports'
import { compare, dateRange, declining, landingTable, nearFirstPage, pageState, pathOf, type RangePreset } from '@/analytics/transform'
import { NON_PRODUCTION_HOST } from '@/lib/env'
import { getPayloadClient, SERVER_URL } from '@/lib/payload'
import { enqueuePerfRun, listRuns, LOCAL_BASE, psiBlockedReason, runArtifacts } from '@/perf/jobs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ error, ...extra }, status)
const READERS = ['owner', 'admin', 'editor', 'seo_helper']
const NONCE_COOKIE = 'ich_gauth'

async function staff(request: Request): Promise<{ user: StaffUser; payload: Payload } | null> {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: request.headers })
  const u = user as unknown as StaffUser | null
  return u && u.status === 'active' ? { user: u, payload } : null
}

async function canManage(payload: Payload, user: StaffUser) {
  if (user.role === 'owner') return true
  if (user.role !== 'admin') return false
  const g = (await payload.findGlobal({ slug: 'analytics-settings', depth: 0, overrideAccess: true })) as { authorisedAdmins?: (number | { id: number })[] | null }
  return (g.authorisedAdmins ?? []).some((a) => (typeof a === 'object' ? a.id : a) === user.id)
}

const providerFail = (e: unknown) => {
  if (e instanceof ProviderError) return fail(e.message, e.kind === 'disconnected' || e.kind === 'not_configured' ? 409 : e.kind === 'permission' ? 403 : 502, { kind: e.kind })
  return fail((e as Error).message || 'Something went wrong.', 500, { kind: 'error' })
}

function rangeFrom(body: Record<string, unknown>) {
  return dateRange((['7d', '28d', '90d', 'custom'].includes(String(body.range)) ? body.range : '28d') as RangePreset, { start: body.start as string, end: body.end as string })
}

export async function GET(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const ctx = await staff(request)
  if (!ctx) return action === 'oauth-callback' ? NextResponse.redirect(new URL('/admin/login', SITE_ORIGIN)) : fail('Sign in first.', 401)
  const { user, payload } = ctx

  if (action === 'oauth-start') {
    if (!(await canManage(payload, user))) return fail('Only the Owner, or an Admin the Owner authorised, can connect Google.', 403)
    if (!oauthConfigured()) return NextResponse.redirect(new URL('/admin/analytics?tab=connections&error=not_configured', SITE_ORIGIN))
    const { url, nonce } = oauthStart(user.id)
    const res = NextResponse.redirect(url)
    res.cookies.set(NONCE_COOKIE, nonce, { httpOnly: true, sameSite: 'lax', secure: SITE_ORIGIN.startsWith('https'), path: '/analytics-api', maxAge: 600 })
    return res
  }

  if (action === 'oauth-callback') {
    const u = new URL(request.url)
    const back = (qs: string) => {
      const res = NextResponse.redirect(new URL(`/admin/analytics?tab=connections&${qs}`, SITE_ORIGIN))
      res.cookies.set(NONCE_COOKIE, '', { path: '/analytics-api', maxAge: 0 })
      return res
    }
    if (u.searchParams.get('error')) return back(`error=${encodeURIComponent(u.searchParams.get('error')!)}`)
    const uid = verifyState(u.searchParams.get('state') ?? '', readCookie(request.headers, NONCE_COOKIE))
    if (!uid || uid !== user.id || !(await canManage(payload, user))) return back('error=state')
    try {
      const r = await exchangeCode(u.searchParams.get('code') ?? '', user.id)
      await audit({ event: 'analytics.connected', outcome: 'success', actorId: user.id, details: { provider: 'google', account: r.email ?? '', scopes: r.scopes.filter((s) => s.includes('googleapis')).join(' ') } })
      return back('connected=1')
    } catch (e) {
      await audit({ event: 'analytics.connected', outcome: 'failure', actorId: user.id, details: { provider: 'google', reason: (e as Error).message } })
      return back(`error=${encodeURIComponent((e as Error).message.slice(0, 160))}`)
    }
  }
  return fail('Unknown action.', 404)
}

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const csrfCookie = readCookie(request.headers, COOKIES.csrf)
  if (request.headers.get('origin') !== SITE_ORIGIN || !csrfCookie || request.headers.get(CSRF_HEADER) !== csrfCookie) return fail('Security check failed. Reload the page and try again.', 403, { code: 'csrf' })
  const ctx = await staff(request)
  if (!ctx) return fail('Your session has ended. Sign in again.', 401, { code: 'auth' })
  const { user, payload } = ctx
  if (!READERS.includes(user.role)) return fail('Your role cannot see analytics.', 403)
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const manager = await canManage(payload, user)
  const needManage = ['disconnect', 'test', 'targets', 'sites'].includes(action)
  if (needManage && !manager) return fail('Only the Owner, or an Admin the Owner authorised, can change connections. Reports stay read-only for you.', 403)

  try {
    switch (action) {
      case 'status': {
        const [conn, settings, pub] = await Promise.all([getConnection(), payload.findGlobal({ slug: 'analytics-settings', depth: 0, overrideAccess: true }), getPublicAnalytics()])
        return json({
          canManage: manager,
          fixtures: FIXTURES,
          oauthConfigured: oauthConfigured(),
          apiKeyConfigured: apiKeyConfigured(),
          nonProduction: NON_PRODUCTION_HOST,
          tracking: { mode: pub.mode, reason: pub.reason },
          connection: conn ? { email: conn.account_email, scopes: conn.scopes.split(' ').filter((s) => s.includes('googleapis')), gscSite: conn.gsc_site, ga4Property: conn.ga4_property, connectedAt: conn.connected_at, lastSync: conn.last_sync_at, lastError: conn.last_error } : null,
          settings: {
            ga4: { mode: settings.ga4?.mode ?? 'off', measurementId: settings.ga4?.measurementId ?? null, propertyId: settings.ga4?.propertyId ?? null, status: settings.ga4?.status ?? {} },
            gtm: { containerId: settings.gtm?.containerId ?? null, status: settings.gtm?.status ?? {} },
            meta: { mode: settings.meta?.mode ?? 'off', pixelId: settings.meta?.pixelId ?? null, status: settings.meta?.status ?? {} },
          },
        })
      }

      case 'disconnect': {
        await disconnect()
        await audit({ event: 'analytics.disconnected', outcome: 'success', actorId: user.id, details: { provider: 'google' } })
        return json({ ok: true })
      }

      case 'sites': {
        const [sites, props] = await Promise.all([
          gscSites(),
          FIXTURES
            ? Promise.resolve([{ property: 'properties/412345678', displayName: 'Fixture property' }])
            : googleApi<{ accountSummaries?: { propertySummaries?: { property: string; displayName: string }[] }[] }>('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200').then((r) => (r.accountSummaries ?? []).flatMap((a) => a.propertySummaries ?? [])),
        ])
        return json({ sites, properties: props.map((p) => ({ id: p.property.replace('properties/', ''), name: p.displayName })) })
      }

      case 'targets': {
        const gscSite = typeof body.gscSite === 'string' && /^(sc-domain:[\w.-]+|https?:\/\/\S+)$/.test(body.gscSite) ? body.gscSite : null
        const ga4Property = typeof body.ga4Property === 'string' && /^\d{6,12}$/.test(body.ga4Property) ? body.ga4Property : null
        await setConnectionTargets({ gscSite, ga4Property })
        return json({ ok: true })
      }

      case 'test': {
        // Three separate facts: ID saved · tag configured on the live page · report access.
        const settings = await payload.findGlobal({ slug: 'analytics-settings', depth: 0, overrideAccess: true })
        const now = new Date().toISOString()
        const result: Record<string, { saved: boolean; tag: string; report: string }> = {}
        let marker: Record<string, unknown> | null = null
        let tagNote = ''
        try {
          const res = await fetch(`${SERVER_URL}/`, { cache: 'no-store', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'IndianCraftHub-ConnectionTest' } })
          const html = await res.text()
          const m = html.match(/<script type="application\/json" id="ich-analytics">([^<]*)<\/script>/)
          marker = m ? JSON.parse(m[1]) : null
          if (!marker) tagNote = NON_PRODUCTION_HOST ? 'Not served: tracking is always off on local/staging hosts. Run this test on the live site.' : 'Not found on the Home page: check the mode and save.'
        } catch (e) {
          tagNote = `Could not load the Home page: ${(e as Error).message}`
        }
        const tagFor = (id: string | null | undefined, key: string) => (!id ? 'no ID saved' : marker ? (marker[key] === id ? 'configured on the live page (loads after visitor consent)' : 'not on the live page: mode is off or managed in GTM') : tagNote)
        const conn = await getConnection()
        let gscAccess = 'not connected'
        let ga4Access = 'not connected'
        if (conn) {
          try {
            const sites = await gscSites()
            gscAccess = conn.gsc_site ? (sites.some((s) => s.siteUrl === conn.gsc_site) ? 'verified' : 'the chosen property is not available to this Google account') : 'connected; choose a Search Console property'
          } catch (e) {
            gscAccess = (e as Error).message
          }
          const prop = conn.ga4_property || settings.ga4?.propertyId
          if (prop) {
            try {
              await googleApi(`https://analyticsdata.googleapis.com/v1beta/properties/${prop}:runReport`, { method: 'POST', body: { dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }], metrics: [{ name: 'sessions' }], limit: '1' } })
              ga4Access = 'verified'
            } catch (e) {
              ga4Access = (e as Error).message
            }
          } else ga4Access = 'connected; choose a GA4 property'
        }
        result.ga4 = { saved: Boolean(settings.ga4?.measurementId), tag: settings.ga4?.mode === 'gtm' ? 'managed in GTM (check GTM Preview)' : tagFor(settings.ga4?.measurementId, 'ga4'), report: ga4Access }
        result.gtm = { saved: Boolean(settings.gtm?.containerId), tag: tagFor(settings.gtm?.containerId, 'gtm'), report: 'not applicable' }
        result.meta = { saved: Boolean(settings.meta?.pixelId), tag: settings.meta?.mode === 'gtm' ? 'managed in GTM' : tagFor(settings.meta?.pixelId, 'meta'), report: 'not available here (use Meta Events Manager)' }
        result.searchConsole = { saved: Boolean(conn?.gsc_site), tag: 'not applicable', report: gscAccess }
        const st = (r: { tag: string; report: string }, prev?: { tagDetectedAt?: string | null; reportAccessAt?: string | null }) => ({
          tagDetectedAt: r.tag.startsWith('configured') ? now : (prev?.tagDetectedAt ?? null),
          reportAccessAt: r.report === 'verified' ? now : (prev?.reportAccessAt ?? null),
          lastTestAt: now,
          lastError: [r.tag, r.report].find((x) => !/^(configured|verified|not applicable|managed|no ID|not available)/.test(x)) ?? null,
        })
        await payload.updateGlobal({
          slug: 'analytics-settings',
          overrideAccess: true,
          data: { ga4: { ...settings.ga4, status: st(result.ga4, settings.ga4?.status ?? undefined) }, gtm: { ...settings.gtm, status: st(result.gtm, settings.gtm?.status ?? undefined) }, meta: { ...settings.meta, status: st(result.meta, settings.meta?.status ?? undefined) } } as never,
        })
        return json({ result, testedAt: now })
      }

      case 'search': {
        const r = rangeFrom(body)
        const dim = body.view === 'pages' ? 'page' : 'query'
        const filters: NonNullable<Parameters<typeof gscQuery>[0]['filters']> = []
        for (const k of ['page', 'query', 'country', 'device'] as const) {
          const v = body[`filter_${k}`]
          if (typeof v === 'string' && v.trim()) filters.push({ dimension: k, operator: k === 'page' || k === 'query' ? 'contains' : 'equals', expression: v.trim().slice(0, 200) })
        }
        const dims: ('query' | 'page')[] = body.drill ? ['query', 'page'] : [dim]
        const [cur, prev] = await Promise.all([gscQuery({ start: r.start, end: r.end, dimensions: dims, filters, rowLimit: 1000 }, { force: body.refresh === true }), gscQuery({ start: r.prevStart, end: r.prevEnd, dimensions: dims, filters, rowLimit: 5000 })])
        const [tot, totPrev] = await Promise.all([gscQuery({ start: r.start, end: r.end, dimensions: [], filters }), gscQuery({ start: r.prevStart, end: r.prevEnd, dimensions: [], filters })])
        const rows = compare(cur.data, prev.data)
        return json({ range: r, rows, near: nearFirstPage(rows).slice(0, 50), declining: declining(rows).slice(0, 50), totals: { current: tot.data[0] ?? null, previous: totPrev.data[0] ?? null }, meta: cur.meta })
      }

      case 'traffic': {
        const r = rangeFrom(body)
        const metrics = ['activeUsers', 'sessions', 'engagedSessions']
        const [landing, source, campaign] = await Promise.all([
          ga4Report({ start: r.start, end: r.end, dimensions: ['landingPage'], metrics, limit: 100 }, { force: body.refresh === true }),
          ga4Report({ start: r.start, end: r.end, dimensions: ['sessionSourceMedium'], metrics, limit: 50 }),
          ga4Report({ start: r.start, end: r.end, dimensions: ['sessionCampaignName'], metrics, limit: 50 }),
        ])
        return json({ range: r, landing: landing.data, source: source.data, campaign: campaign.data, meta: landing.meta })
      }

      case 'landing': {
        const r = rangeFrom(body)
        const settle = async <T,>(p: Promise<Report<T>>) => p.then((x) => ({ ok: x, err: null as string | null })).catch((e) => ({ ok: null as Report<T> | null, err: (e as Error).message }))
        const [gsc, ga4] = await Promise.all([settle(gscQuery({ start: r.start, end: r.end, dimensions: ['page'], rowLimit: 1000 })), settle(ga4Report({ start: r.start, end: r.end, dimensions: ['landingPage'], metrics: ['sessions'], limit: 500 }))])
        const enq = await q<{ path: string; count: string }>(
          `SELECT source_path AS path, count(*) AS count FROM ich_form_submissions WHERE NOT is_spam AND NOT is_test AND created_at >= $1::date AND created_at < ($2::date + 1) GROUP BY source_path`,
          [r.start, r.end],
        )
        const rows = landingTable(
          gsc.ok ? gsc.ok.data.map((x) => ({ path: pathOf(x.keys[0]), clicks: x.clicks })) : null,
          ga4.ok ? ga4.ok.data.rows.map((x) => ({ path: pathOf(String(x[0]), SERVER_URL), sessions: Number(x[1]) })) : null,
          enq.rows.map((x) => ({ path: pathOf(x.path || '/', SERVER_URL), count: Number(x.count) })),
        )
        return json({ range: r, rows, sources: { gsc: gsc.ok?.meta ?? { error: gsc.err }, ga4: ga4.ok?.meta ?? { error: ga4.err }, forms: { source: 'Forms module: accepted, non-spam, non-test enquiries by source page' } } })
      }

      case 'page': {
        // Per-page panel in the editor: explicit states, never a silent zero.
        const path = String(body.path ?? '')
        const published = body.published === true
        const conn = FIXTURES ? true : Boolean(await getConnection())
        const r = rangeFrom({ range: '28d' })
        if (!published || !conn) return json({ state: pageState({ published, connected: conn, rows: null, impressions: null }) })
        try {
          const url = `${SERVER_URL}${path}`
          const [cur, prev] = await Promise.all([gscQuery({ start: r.start, end: r.end, dimensions: ['query'], filters: [{ dimension: 'page', operator: 'equals', expression: url }], rowLimit: 25 }), gscQuery({ start: r.prevStart, end: r.prevEnd, dimensions: ['query'], filters: [{ dimension: 'page', operator: 'equals', expression: url }], rowLimit: 250 })])
          const rows = compare(cur.data, prev.data)
          const impressions = rows.reduce((s, x) => s + x.impressions, 0)
          return json({ state: pageState({ published, connected: true, rows: rows.length, impressions }), range: r, rows, totals: { clicks: rows.reduce((s, x) => s + x.clicks, 0), impressions }, meta: cur.meta })
        } catch (e) {
          const kind = e instanceof ProviderError ? e.kind : 'error'
          return json({ state: pageState({ published, connected: kind !== 'disconnected', error: { kind }, rows: null, impressions: null }), error: (e as Error).message })
        }
      }

      case 'inspect': {
        const url = String(body.url ?? '')
        if (!url.startsWith(SERVER_URL)) return fail('Only URLs on this site can be inspected.')
        return json(await inspectUrl(url, { force: body.refresh === true }))
      }

      case 'sitemaps':
        return json(await sitemapsStatus({ force: body.refresh === true }))

      case 'crux': {
        const path = String(body.path ?? '/')
        if (NON_PRODUCTION_HOST && !FIXTURES) return fail('Field data exists only for the public site. Local and staging URLs are never sent to Google.', 409, { kind: 'non_public' })
        const formFactor = body.device === 'desktop' ? 'DESKTOP' : 'PHONE'
        const [url, origin] = await Promise.all([cruxField(`${SERVER_URL}${path}`, 'url', formFactor), cruxField(SERVER_URL, 'origin', formFactor)])
        return json({ url, origin })
      }

      case 'perf-run': {
        // Anyone who can see reports may run a lab test; tests are queued and de-duplicated.
        const path = String(body.path ?? '')
        const device = body.device === 'desktop' ? 'desktop' : 'mobile'
        const source = body.source === 'pagespeed-insights' ? 'pagespeed-insights' : 'local-lighthouse'
        try {
          const r = await enqueuePerfRun({ path, device, source, requestedBy: user.id, note: typeof body.note === 'string' ? body.note : undefined })
          return json({ ...r, psiBlocked: psiBlockedReason() })
        } catch (e) {
          return fail((e as Error).message, 400)
        }
      }

      case 'perf-list': {
        const path = typeof body.path === 'string' && body.path ? body.path : null
        const [runs, worker] = await Promise.all([listRuns(path, Number(body.limit) || 20), q<{ n: string }>(`SELECT count(*) n FROM ich_perf_runs WHERE status = 'queued' AND created_at < now() - interval '2 minutes'`)])
        return json({ runs, psiBlocked: psiBlockedReason(), localBase: LOCAL_BASE, workerStalled: Number(worker.rows[0]?.n ?? 0) > 0 })
      }

      case 'perf-artifacts':
        return json({ artifacts: await runArtifacts(Number(body.id)) })

      default:
        return fail('Unknown action.', 404)
    }
  } catch (e) {
    return providerFail(e)
  }
}
