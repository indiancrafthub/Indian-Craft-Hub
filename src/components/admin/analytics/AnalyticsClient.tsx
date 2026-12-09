'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import type { EventSpec } from '@/analytics/events'
import { buildUtm, UTM_PRESETS } from '@/analytics/transform'

import { AiAssist } from '../ai/AiAssist'
import { HowToGet } from '../HowToGet'
import { analyticsPost } from './api'
import { PerformancePanel } from './PerformancePanel'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Target = { title: string; path: string }
type Props = { initialTab: string; flash: { connected: boolean; error: string | null }; origin: string; targets: Target[]; events: Record<string, EventSpec> }

const TABS = [
  ['connections', 'Connections'],
  ['search', 'Search (GSC)'],
  ['traffic', 'Traffic (GA4)'],
  ['landing', 'Landing pages'],
  ['indexing', 'Indexing & speed'],
  ['utm', 'UTM builder'],
  ['events', 'Event map'],
] as const

const card: React.CSSProperties = { border: '1px solid var(--theme-elevation-150)', borderRadius: 10, padding: 16, background: 'var(--theme-elevation-0)', margin: '12px 0' }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--theme-elevation-600)', margin: '4px 0 0' }
const th: React.CSSProperties = { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid var(--theme-elevation-150)', fontSize: 12, whiteSpace: 'nowrap' }
const td: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--theme-elevation-100)', fontSize: 13, verticalAlign: 'top' }
const num = (n: number | null | undefined, d = 0) => (n === null || n === undefined ? '—' : n.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }))
const pct = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${(n * 100).toFixed(1)}%`)
const when = (s?: string | null) => (s ? new Date(s).toLocaleString() : '—')

function Btn({ children, primary, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button type="button" className={`btn btn--style-${primary ? 'primary' : 'secondary'} btn--size-small`} style={{ margin: 0 }} {...p}>
      {children}
    </button>
  )
}

function Meta({ meta, range }: { meta?: any; range?: any }) {
  if (!meta) return null
  return (
    <div style={{ ...muted, display: 'flex', flexWrap: 'wrap', gap: 12 }} aria-label="Data source">
      {meta.fixture ? <strong style={{ color: '#9b1c1c' }}>FIXTURE DATA (test mode) — not from Google</strong> : null}
      <span>Source: {meta.source}</span>
      {range ? (
        <span>
          Range: {range.start} → {range.end} (compared with {range.prevStart} → {range.prevEnd})
        </span>
      ) : null}
      {meta.timezone ? <span>Time zone: {meta.timezone}</span> : null}
      {meta.firstIncompleteDate ? <span>Preliminary from {meta.firstIncompleteDate} (may still change)</span> : null}
      <span>Updated: {when(meta.fetchedAt)}</span>
      {meta.note ? <span>{meta.note}</span> : null}
      {meta.stale ? <strong style={{ color: '#8a5a00' }}>Showing the last saved copy: {meta.error?.message}</strong> : null}
    </div>
  )
}

function ErrorBox({ error }: { error: string | null }) {
  return error ? (
    <div role="alert" style={{ ...card, borderColor: '#f0b4b4', background: '#fff5f5', color: '#7f1d1d' }}>
      {error}
    </div>
  ) : null
}

function useLoad<T>(action: string, body: Record<string, unknown>, enabled = true) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const key = JSON.stringify(body)
  const load = useCallback(
    (extra: Record<string, unknown> = {}) => {
      setLoading(true)
      setError(null)
      analyticsPost<T>(action, { ...JSON.parse(key), ...extra })
        .then(setData, (e) => setError((e as Error).message))
        .finally(() => setLoading(false))
    },
    [action, key],
  )
  useEffect(() => {
    if (enabled) load()
  }, [load, enabled])
  return { data, error, loading, reload: load }
}

function RangePicker({ value, onChange }: { value: { range: string; start?: string; end?: string }; onChange: (v: { range: string; start?: string; end?: string }) => void }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} role="group" aria-label="Date range">
      {['7d', '28d', '90d', 'custom'].map((r) => (
        <Btn key={r} primary={value.range === r} aria-pressed={value.range === r} onClick={() => onChange({ ...value, range: r })}>
          {r === 'custom' ? 'Custom' : `Last ${r.replace('d', ' days')}`}
        </Btn>
      ))}
      {value.range === 'custom' ? (
        <>
          <input type="date" aria-label="Start date" value={value.start ?? ''} onChange={(e) => onChange({ ...value, start: e.target.value })} />
          <input type="date" aria-label="End date" value={value.end ?? ''} onChange={(e) => onChange({ ...value, end: e.target.value })} />
        </>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ connections */

function Connections({ flash }: { flash: Props['flash'] }) {
  const status = useLoad<any>('status', {})
  const [test, setTest] = useState<any>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState<string | null>(flash.error ? (flash.error === 'not_configured' ? 'The Google OAuth client is not configured on the server: set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in the environment.' : flash.error === 'state' ? 'The connection attempt expired or did not come from this browser. Try again.' : `Google: ${flash.error}`) : null)
  const [sites, setSites] = useState<any>(null)
  const s = status.data
  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name)
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  if (!s) return <p>{status.error ?? 'Loading…'}</p>
  const c = s.connection
  return (
    <div>
      {flash.connected ? <div style={{ ...card, background: '#e6f4ea' }}>Google connected with read-only access.</div> : null}
      <ErrorBox error={err} />
      {s.fixtures ? <div style={{ ...card, background: '#fff5f5', color: '#9b1c1c' }}>Fixture mode (ANALYTICS_FIXTURES=true on a local host): reports show labelled test data, never real Google data.</div> : null}
      <div style={card}>
        <strong>Website tracking</strong>
        <p style={{ margin: '4px 0' }}>
          {s.tracking.mode === 'live' ? 'On' : s.tracking.mode === 'inspect' ? 'Local inspector only' : 'Off'} — {s.tracking.reason}
        </p>
        <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 8 }}>
          <thead>
            <tr>
              <th style={th}>Provider</th>
              <th style={th}>ID saved</th>
              <th style={th}>Tag detected on the live site</th>
              <th style={th}>Report access verified</th>
              <th style={th}>Last test</th>
              <th style={th}>Where to get it</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['GA4', s.settings.ga4.measurementId ? `${s.settings.ga4.measurementId} · ${s.settings.ga4.mode}` : null, s.settings.ga4.status, test?.result?.ga4, 'ga4Measurement'],
              ['Tag Manager', s.settings.gtm.containerId, s.settings.gtm.status, test?.result?.gtm, 'gtm'],
              ['Meta Pixel', s.settings.meta.pixelId ? `${s.settings.meta.pixelId} · ${s.settings.meta.mode}` : null, s.settings.meta.status, test?.result?.meta, 'metaPixel'],
              ['Search Console', c?.gscSite ?? null, {}, test?.result?.searchConsole, 'searchConsole'],
            ].map(([name, id, st, t, help]: any) => (
              <tr key={name}>
                <td style={td}>{name}</td>
                <td style={td}>{id ?? '—'}</td>
                <td style={td}>{t?.tag ?? (st?.tagDetectedAt ? `yes, ${when(st.tagDetectedAt)}` : 'not confirmed')}</td>
                <td style={td}>{t?.report ?? (st?.reportAccessAt ? `yes, ${when(st.reportAccessAt)}` : 'not confirmed')}</td>
                <td style={td}>{when(test?.testedAt ?? st?.lastTestAt)}</td>
                <td style={td}>
                  <HowToGet topic={help} compact />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <a className="btn btn--style-secondary btn--size-small" style={{ margin: 0 }} href="/admin/globals/analytics-settings">
            Edit IDs &amp; modes
          </a>
          {s.canManage ? (
            <Btn disabled={busy === 'test'} onClick={() => run('test', async () => setTest(await analyticsPost('test')))}>
              {busy === 'test' ? 'Testing…' : 'Test connection'}
            </Btn>
          ) : null}
        </div>
      </div>

      <div style={card}>
        <strong>Google reports connection (read-only)</strong>
        {c ? (
          <>
            <p style={{ margin: '4px 0' }}>
              Connected as {c.email ?? 'a Google account'} on {when(c.connectedAt)}. Scopes: {c.scopes.map((x: string) => x.split('/').pop()).join(', ')}.
            </p>
            <p style={muted}>
              Last sync: {when(c.lastSync)}
              {c.lastError ? ` · Last problem: ${c.lastError}` : ''}
            </p>
            <p style={muted}>
              Search Console property: <strong>{c.gscSite ?? 'not chosen'}</strong> · GA4 property: <strong>{c.ga4Property ?? 'not chosen'}</strong>
            </p>
            {s.canManage ? (
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <Btn disabled={busy === 'sites'} onClick={() => run('sites', async () => setSites(await analyticsPost('sites')))}>
                  Choose properties
                </Btn>
                <Btn
                  disabled={busy === 'disconnect'}
                  onClick={() => {
                    if (window.confirm('Disconnect Google? Access is revoked at Google and cached report data is removed. Tracking tags on the site are not affected.')) run('disconnect', async () => {
                      await analyticsPost('disconnect')
                      status.reload()
                    })
                  }}
                >
                  Disconnect
                </Btn>
              </div>
            ) : (
              <p style={muted}>Read-only: the Owner manages connections.</p>
            )}
            {sites ? (
              <form
                style={{ marginTop: 10, display: 'grid', gap: 8, maxWidth: 520 }}
                onSubmit={(e) => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  run('targets', async () => {
                    await analyticsPost('targets', { gscSite: f.get('gscSite'), ga4Property: f.get('ga4Property') })
                    setSites(null)
                    status.reload()
                  })
                }}
              >
                <label>
                  Search Console property
                  <select name="gscSite" defaultValue={c.gscSite ?? ''} style={{ width: '100%' }}>
                    <option value="">—</option>
                    {sites.sites.map((x: any) => (
                      <option key={x.siteUrl} value={x.siteUrl}>
                        {x.siteUrl} ({x.permissionLevel})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  GA4 property
                  <select name="ga4Property" defaultValue={c.ga4Property ?? ''} style={{ width: '100%' }}>
                    <option value="">—</option>
                    {sites.properties.map((x: any) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({x.id})
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <button type="submit" className="btn btn--style-primary btn--size-small" style={{ margin: 0 }}>
                    Save properties
                  </button>
                </div>
              </form>
            ) : null}
          </>
        ) : (
          <>
            <p style={{ margin: '4px 0' }}>Not connected. Reports stay empty until a Google account with access to Search Console and GA4 is connected. Nothing is shown in the meantime.</p>
            {!s.oauthConfigured ? (
              <>
                <p style={muted}>The server has no Google OAuth client yet (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET).</p>
                <HowToGet topic="googleOAuth" open />
              </>
            ) : null}
            {s.canManage && s.oauthConfigured ? (
              <a className="btn btn--style-primary btn--size-small" style={{ margin: '8px 0 0' }} href="/analytics-api/oauth-start">
                Connect Google (read-only)
              </a>
            ) : null}
          </>
        )}
        <p style={muted}>Field speed data (CrUX) and PageSpeed tests use a server-side API key: {s.apiKeyConfigured ? 'configured' : 'not configured (GOOGLE_API_KEY)'}.</p>
        {!s.apiKeyConfigured ? <HowToGet topic="googleApiKey" /> : null}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ search console */

function Search() {
  const [opts, setOpts] = useState<any>({ range: '28d', view: 'queries', filter_page: '', filter_query: '', filter_country: '', filter_device: '' })
  const [list, setList] = useState<'all' | 'near' | 'declining'>('all')
  const valid = opts.range !== 'custom' || (opts.start && opts.end)
  const r = useLoad<any>('search', opts, valid)
  const rows = r.data ? (list === 'near' ? r.data.near : list === 'declining' ? r.data.declining : r.data.rows) : []
  const label = (x: any) => (opts.view === 'pages' ? x.keys[0] : x.keys[0])
  const drill = (x: any) => (opts.view === 'pages' ? setOpts({ ...opts, view: 'queries', filter_page: x.keys[0], filter_query: '' }) : setOpts({ ...opts, view: 'pages', filter_query: x.keys[0], filter_page: '' }))
  const t = r.data?.totals
  return (
    <div>
      <div style={{ ...card, display: 'grid', gap: 10 }}>
        <RangePicker value={opts} onChange={(v) => setOpts({ ...opts, ...v })} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
          <Btn primary={opts.view === 'queries'} aria-pressed={opts.view === 'queries'} onClick={() => setOpts({ ...opts, view: 'queries' })}>
            Keywords
          </Btn>
          <Btn primary={opts.view === 'pages'} aria-pressed={opts.view === 'pages'} onClick={() => setOpts({ ...opts, view: 'pages' })}>
            Pages
          </Btn>
          {(['page', 'query', 'country', 'device'] as const).map((k) => (
            <label key={k} style={{ fontSize: 12 }}>
              {k === 'page' ? 'Page contains' : k === 'query' ? 'Keyword contains' : k === 'country' ? 'Country (ISO-3, e.g. ind)' : 'Device'}
              {k === 'device' ? (
                <select value={opts.filter_device} onChange={(e) => setOpts({ ...opts, filter_device: e.target.value })} style={{ display: 'block' }}>
                  <option value="">All</option>
                  <option value="MOBILE">Mobile</option>
                  <option value="DESKTOP">Desktop</option>
                  <option value="TABLET">Tablet</option>
                </select>
              ) : (
                <input style={{ display: 'block' }} defaultValue={opts[`filter_${k}`]} onBlur={(e) => setOpts({ ...opts, [`filter_${k}`]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && setOpts({ ...opts, [`filter_${k}`]: (e.target as HTMLInputElement).value })} />
              )}
            </label>
          ))}
          <Btn onClick={() => r.reload({ refresh: true })} disabled={r.loading}>
            {r.loading ? 'Loading…' : 'Refresh from Google'}
          </Btn>
        </div>
        {opts.filter_page || opts.filter_query ? (
          <p style={muted}>
            Drill-down: {opts.filter_query ? `pages ranking for “${opts.filter_query}”` : `keywords for ${opts.filter_page}`}.{' '}
            <a href="#" onClick={(e) => (e.preventDefault(), setOpts({ ...opts, filter_page: '', filter_query: '' }))}>
              Clear
            </a>
          </p>
        ) : null}
      </div>
      <ErrorBox error={r.error} />
      {r.data ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            {[
              ['Clicks', t?.current?.clicks, t?.previous?.clicks, 0],
              ['Impressions', t?.current?.impressions, t?.previous?.impressions, 0],
              ['CTR', t?.current?.ctr, t?.previous?.ctr, -1],
              ['Avg position', t?.current?.position, t?.previous?.position, 1],
            ].map(([l, cur, prev, d]: any) => (
              <div key={l} style={card}>
                <div style={muted}>{l}</div>
                <div style={{ fontSize: 22, fontWeight: 600 }}>{d === -1 ? pct(cur) : num(cur, d)}</div>
                <div style={muted}>previous: {prev === undefined || prev === null ? 'no data' : d === -1 ? pct(prev) : num(prev, d)}</div>
              </div>
            ))}
          </div>
          <Meta meta={r.data.meta} range={r.data.range} />
          <p style={muted}>Average position is the impression-weighted average of the topmost position this site appeared at; lower is better. Change = previous − current, so 12.0 → 8.0 shows +4.0 (improved). A keyword missing in a period means it had no impressions there, not zero.</p>
          <div role="tablist" style={{ display: 'flex', gap: 6, margin: '12px 0' }}>
            {(
              [
                ['all', `All (${r.data.rows.length})`],
                ['near', `Near first page (${r.data.near.length})`],
                ['declining', `Declining (${r.data.declining.length})`],
              ] as const
            ).map(([k, l]) => (
              <Btn key={k} primary={list === k} role="tab" aria-selected={list === k} onClick={() => setList(k)}>
                {l}
              </Btn>
            ))}
          </div>
          {rows.length ? (
            <AiAssist
              key={`${list}-${opts.view}-${opts.range}`}
              feature="analytics_summary"
              label="Explain this table"
              hint="Sends only the rows shown here (no personal data) and returns advice. Numbers it quotes are checked against the table."
              input={{
                range: `${r.data.range.start} → ${r.data.range.end} vs ${r.data.range.prevStart} → ${r.data.range.prevEnd}; view: ${opts.view}; list: ${list}`,
                rows: rows.slice(0, 40).map((x: any) => ({ [opts.view === 'pages' ? 'page' : 'keyword']: x.keys[0], clicks: x.clicks, impressions: x.impressions, ctr: Number((x.ctr * 100).toFixed(1)), position: Number(x.position.toFixed(1)), previousPosition: x.prev ? Number(x.prev.position.toFixed(1)) : null, positionChange: x.positionChange === null ? null : Number(x.positionChange.toFixed(1)) })),
              }}
            />
          ) : null}
          {list === 'near' ? <p style={muted}>Average position 11–20, sorted by impressions: small improvements here can bring them onto page one.</p> : null}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <th style={th}>{opts.view === 'pages' ? 'Landing URL' : 'Keyword'}</th>
                  <th style={th}>Clicks</th>
                  <th style={th}>Impressions</th>
                  <th style={th}>CTR</th>
                  <th style={th}>Avg position</th>
                  <th style={th}>Previous position</th>
                  <th style={th}>Change</th>
                  <th style={th}>Clicks change</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td style={td} colSpan={8}>
                      No rows for this selection in the provider data.
                    </td>
                  </tr>
                ) : null}
                {rows.map((x: any) => (
                  <tr key={x.key}>
                    <td style={{ ...td, maxWidth: 420, wordBreak: 'break-word' }}>
                      <a href="#" onClick={(e) => (e.preventDefault(), drill(x))} title={opts.view === 'pages' ? 'Show keywords for this page' : 'Show pages for this keyword'}>
                        {label(x)}
                      </a>
                    </td>
                    <td style={td}>{num(x.clicks)}</td>
                    <td style={td}>{num(x.impressions)}</td>
                    <td style={td}>{pct(x.ctr)}</td>
                    <td style={td}>{num(x.position, 1)}</td>
                    <td style={td}>{x.prev ? num(x.prev.position, 1) : 'not in previous period'}</td>
                    <td style={{ ...td, color: x.positionChange > 0 ? '#1e6b35' : x.positionChange < 0 ? '#9b1c1c' : undefined }}>{x.positionChange === null ? '—' : `${x.positionChange > 0 ? '+' : ''}${x.positionChange.toFixed(1)}`}</td>
                    <td style={td}>{x.clicksChange === null ? '—' : `${x.clicksChange > 0 ? '+' : ''}${x.clicksChange}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ GA4 */

function Table({ t, title }: { t: any; title: string }) {
  if (!t) return null
  const LABEL: Record<string, string> = { landingPage: 'Landing page', sessionSourceMedium: 'Source / medium', sessionCampaignName: 'Campaign', activeUsers: 'Active users', sessions: 'Sessions', engagedSessions: 'Engaged sessions' }
  return (
    <div style={card}>
      <strong>{title}</strong>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: 6 }}>
          <thead>
            <tr>
              {t.headers.map((h: string) => (
                <th key={h} style={th}>
                  {LABEL[h] ?? h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.length === 0 ? (
              <tr>
                <td style={td} colSpan={t.headers.length}>
                  GA4 returned no rows for this range.
                </td>
              </tr>
            ) : null}
            {t.rows.map((r: any[], i: number) => (
              <tr key={i}>
                {r.map((v, j) => (
                  <td key={j} style={td}>
                    {typeof v === 'number' ? num(v) : v}
                  </td>
                ))}
              </tr>
            ))}
            {t.totals ? (
              <tr>
                <td style={{ ...td, fontWeight: 600 }}>Total (GA4)</td>
                {t.totals.map((v: number, j: number) => (
                  <td key={j} style={{ ...td, fontWeight: 600 }}>
                    {num(v)}
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Traffic() {
  const [opts, setOpts] = useState<any>({ range: '28d' })
  const r = useLoad<any>('traffic', opts, opts.range !== 'custom' || (opts.start && opts.end))
  return (
    <div>
      <div style={card}>
        <RangePicker value={opts} onChange={setOpts} />
      </div>
      <ErrorBox error={r.error} />
      {r.data ? (
        <>
          <Meta meta={r.data.meta} range={r.data.range} />
          <p style={muted}>Totals are GA4’s own aggregates (users are de-duplicated by GA4, so rows do not add up to the total).</p>
          <Table t={r.data.landing} title="Landing pages" />
          <Table t={r.data.source} title="Source / medium" />
          <Table t={r.data.campaign} title="Campaigns" />
        </>
      ) : r.loading ? (
        <p>Loading…</p>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ landing pages */

function Landing() {
  const [opts, setOpts] = useState<any>({ range: '28d' })
  const r = useLoad<any>('landing', opts, opts.range !== 'custom' || (opts.start && opts.end))
  return (
    <div>
      <div style={card}>
        <RangePicker value={opts} onChange={setOpts} />
        <p style={muted}>Three different sources, kept in separate columns and never added together: Search Console counts Google search clicks; GA4 counts sessions from all channels after consent; Forms counts enquiries the server accepted (spam and test entries excluded).</p>
      </div>
      <ErrorBox error={r.error} />
      {r.data ? (
        <div style={card}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead>
                <tr>
                  <th style={th}>Page</th>
                  <th style={th}>GSC clicks</th>
                  <th style={th}>GA4 sessions</th>
                  <th style={th}>Accepted enquiries</th>
                </tr>
              </thead>
              <tbody>
                {r.data.rows.length === 0 ? (
                  <tr>
                    <td style={td} colSpan={4}>
                      No data in this range.
                    </td>
                  </tr>
                ) : null}
                {r.data.rows.map((x: any) => (
                  <tr key={x.path}>
                    <td style={td}>{x.path}</td>
                    <td style={td}>{x.gscClicks === null ? 'not connected' : num(x.gscClicks)}</td>
                    <td style={td}>{x.ga4Sessions === null ? 'not connected' : num(x.ga4Sessions)}</td>
                    <td style={td}>{num(x.enquiries)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={muted}>
            <div>GSC: {r.data.sources.gsc.error ?? r.data.sources.gsc.source}</div>
            <div>GA4: {r.data.sources.ga4.error ?? r.data.sources.ga4.source}</div>
            <div>{r.data.sources.forms.source}</div>
            <div>
              Range: {r.data.range.start} → {r.data.range.end}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------ indexing & speed */

function Indexing({ origin, targets }: { origin: string; targets: Target[] }) {
  const [path, setPath] = useState(targets[0]?.path ?? '/')
  const [insp, setInsp] = useState<any>(null)
  const [crux, setCrux] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  const maps = useLoad<any>('sitemaps', {})
  const inspect = (refresh = false) => {
    setErr(null)
    analyticsPost('inspect', { url: `${origin}${path}`, refresh }).then(setInsp, (e) => setErr(e.message))
  }
  const field = (device: string) => {
    setErr(null)
    analyticsPost('crux', { path, device }).then(setCrux, (e) => setErr(e.message))
  }
  const ir = insp?.data?.inspectionResult?.indexStatusResult
  return (
    <div>
      <div style={{ ...card, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>
          Page
          <select value={path} onChange={(e) => (setPath(e.target.value), setInsp(null), setCrux(null))} style={{ display: 'block', maxWidth: 420 }}>
            {targets.map((t) => (
              <option key={t.path} value={t.path}>
                {t.title} — {t.path}
              </option>
            ))}
          </select>
        </label>
        <Btn onClick={() => inspect(false)}>URL inspection</Btn>
        <Btn onClick={() => inspect(true)} title="Uses one of today’s inspections">
          Inspect again now
        </Btn>
        <Btn onClick={() => field('mobile')}>Field data (mobile)</Btn>
        <Btn onClick={() => field('desktop')}>Field data (desktop)</Btn>
      </div>
      <ErrorBox error={err} />
      {ir ? (
        <div style={card}>
          <strong>URL Inspection</strong>
          <ul style={{ margin: '6px 0', paddingLeft: 18, fontSize: 13 }}>
            <li>Verdict: {ir.verdict}</li>
            <li>Coverage: {ir.coverageState}</li>
            <li>Indexing allowed: {ir.indexingState}</li>
            <li>robots.txt: {ir.robotsTxtState}</li>
            <li>Last crawl: {when(ir.lastCrawlTime)} ({ir.crawledAs})</li>
            <li>Google-selected canonical: {ir.googleCanonical ?? '—'} · declared: {ir.userCanonical ?? '—'}</li>
          </ul>
          <Meta meta={insp.meta} />
          <p style={muted}>Inspections are cached for 24 hours and limited per day so Google’s quota is never exhausted.</p>
        </div>
      ) : null}
      {crux ? (
        <div style={card}>
          <strong>Core Web Vitals — field data (real users, p75)</strong>
          {[
            ['This URL', crux.url],
            ['Whole site (origin)', crux.origin],
          ].map(([l, r]: any) => (
            <div key={l} style={{ marginTop: 8 }}>
              <div style={{ fontWeight: 600 }}>{l}</div>
              {r.data.insufficient ? (
                <p style={{ margin: '2px 0' }}>Insufficient field data: Chrome has not recorded enough visits {l === 'This URL' ? 'to this URL' : 'to this site'} in the last 28 days.</p>
              ) : (
                <p style={{ margin: '2px 0' }}>
                  LCP {num(r.data.LCP.p75)} ms ({r.data.LCP.rating ?? '—'}) · INP {r.data.INP.p75 === null ? 'insufficient data' : `${num(r.data.INP.p75)} ms (${r.data.INP.rating})`} · CLS {r.data.CLS.p75 === null ? '—' : r.data.CLS.p75.toFixed(2)} ({r.data.CLS.rating ?? '—'}) · {r.data.period ? `${r.data.period.first} → ${r.data.period.last}` : ''}
                </p>
              )}
              <Meta meta={r.meta} />
            </div>
          ))}
          <p style={muted}>Field data is never replaced by lab results. INP only exists as field data.</p>
        </div>
      ) : null}
      <div style={card}>
        <strong>Sitemaps (Search Console)</strong>
        {maps.error ? <p style={muted}>{maps.error}</p> : null}
        {maps.data ? (
          <>
            <ul style={{ paddingLeft: 18, fontSize: 13 }}>
              {maps.data.data.length === 0 ? <li>No sitemap submitted. Submit {origin}/sitemap.xml in Search Console.</li> : null}
              {maps.data.data.map((m: any) => (
                <li key={m.path}>
                  {m.path} · submitted {when(m.lastSubmitted)} · read by Google {when(m.lastDownloaded)} · {m.errors} errors, {m.warnings} warnings{m.isPending ? ' · pending' : ''}
                </li>
              ))}
            </ul>
            <Meta meta={maps.data.meta} />
          </>
        ) : null}
      </div>
      <PerformancePanel targets={targets} />
    </div>
  )
}

/* ------------------------------------------------------------------ UTM builder */

function Utm({ origin, targets }: { origin: string; targets: Target[] }) {
  const [base, setBase] = useState(`${origin}${targets[0]?.path ?? '/'}`)
  const [preset, setPreset] = useState('instagram')
  const [campaign, setCampaign] = useState('')
  const [content, setContent] = useState('')
  const [copied, setCopied] = useState(false)
  const p = UTM_PRESETS[preset]
  const out = useMemo(() => buildUtm(base, { source: p.source, medium: p.medium, campaign, content }), [base, p, campaign, content])
  return (
    <div style={{ ...card, display: 'grid', gap: 10, maxWidth: 720 }}>
      <label>
        Page
        <input list="utm-targets" value={base} onChange={(e) => setBase(e.target.value)} style={{ width: '100%' }} />
        <datalist id="utm-targets">
          {targets.map((t) => (
            <option key={t.path} value={`${origin}${t.path}`}>
              {t.title}
            </option>
          ))}
        </datalist>
      </label>
      <div role="group" aria-label="Channel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {Object.keys(UTM_PRESETS).map((k) => (
          <Btn key={k} primary={preset === k} aria-pressed={preset === k} onClick={() => setPreset(k)}>
            {k[0].toUpperCase() + k.slice(1)}
          </Btn>
        ))}
      </div>
      <p style={muted}>
        utm_source = {p.source}, utm_medium = {p.medium}
      </p>
      <label>
        Campaign (e.g. diwali-2026)
        <input value={campaign} onChange={(e) => setCampaign(e.target.value)} style={{ width: '100%' }} />
      </label>
      <label>
        Content (optional, e.g. story-1 or bio-link)
        <input value={content} onChange={(e) => setContent(e.target.value)} style={{ width: '100%' }} />
      </label>
      {'error' in out ? (
        <p style={{ color: '#9b1c1c' }}>{out.error}</p>
      ) : (
        <div>
          <code style={{ display: 'block', wordBreak: 'break-all', padding: 8, background: 'var(--theme-elevation-50)', borderRadius: 6 }}>{out.url}</code>
          <Btn
            onClick={() => {
              void navigator.clipboard?.writeText(out.url)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Btn>
        </div>
      )}
      <p style={muted}>Values are lower-cased and hyphenated so reports group them consistently. Never put names, emails or phone numbers in UTM values.</p>
    </div>
  )
}

/* ------------------------------------------------------------------ event map */

function Events({ events }: { events: Record<string, EventSpec> }) {
  return (
    <div style={card}>
      <p style={{ marginTop: 0 }}>The only events the site sends. Parameters not listed are removed in the browser; emails, phone numbers and long tokens are redacted; only UTM and page-number query parameters are kept.</p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={th}>Event</th>
              <th style={th}>When</th>
              <th style={th}>Parameters</th>
              <th style={th}>Meta</th>
              <th style={th}>Conversion</th>
              <th style={th}>De-duplication</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(events).map(([k, e]) => (
              <tr key={k}>
                <td style={td}>
                  <code>{k}</code>
                </td>
                <td style={td}>{e.trigger}</td>
                <td style={td}>{e.params.join(', ')}</td>
                <td style={td}>{e.meta ?? '—'}</td>
                <td style={td}>{e.conversion ? 'yes' : 'no'}</td>
                <td style={td}>{e.dedupe}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={muted}>
        In GA4 → Data streams → Enhanced measurement, switch off “Page changes based on browser history events”, “Outbound clicks” and “Form interactions”: this site sends those itself, so leaving them on would count twice. To watch events locally, open any page with <code>?ich_inspect=1</code> (with ANALYTICS_INSPECT_LOCAL=true on local hosts).
      </p>
    </div>
  )
}

export function AnalyticsClient({ initialTab, flash, origin, targets, events }: Props) {
  const [tab, setTab] = useState(TABS.some(([k]) => k === initialTab) ? initialTab : 'connections')
  const go = (k: string) => {
    setTab(k)
    const u = new URL(location.href)
    u.searchParams.set('tab', k)
    u.searchParams.delete('connected')
    u.searchParams.delete('error')
    history.replaceState(null, '', u)
  }
  return (
    <div className="ich-ui">
      <div role="tablist" aria-label="Analytics sections" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {TABS.map(([k, l]) => (
          <Btn key={k} role="tab" aria-selected={tab === k} primary={tab === k} onClick={() => go(k)}>
            {l}
          </Btn>
        ))}
      </div>
      {tab === 'connections' ? <Connections flash={flash} /> : tab === 'search' ? <Search /> : tab === 'traffic' ? <Traffic /> : tab === 'landing' ? <Landing /> : tab === 'indexing' ? <Indexing origin={origin} targets={targets} /> : tab === 'utm' ? <Utm origin={origin} targets={targets} /> : <Events events={events} />}
    </div>
  )
}
