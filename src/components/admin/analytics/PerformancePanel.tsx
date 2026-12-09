'use client'

/**
 * Mobile Performance Centre (shared by Analytics → Indexing & speed, the Studio Speed tab and the
 * Post editor). Lab tests are queued and run by the worker; every report shows how it was measured.
 * Categories, audits and metrics are rendered from the report itself (nothing hard-coded), missing
 * values show as unavailable, estimated savings are kept apart from measured changes.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import type { AuditBucket, PerfReport } from '@/perf/normalize'

import { analyticsPost } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Run = { id: number; path: string; url: string; device: string; source: string; status: string; trigger: string; note: string | null; error: string | null; created_at: string; started_at: string | null; finished_at: string | null; report: PerfReport | null }
type Props = { targets?: { title: string; path: string }[]; fixedPath?: string; blockHref?: (blockId: string) => string; compact?: boolean }

const card: React.CSSProperties = { border: '1px solid var(--theme-elevation-150, #e7e5e4)', borderRadius: 10, padding: 12, background: 'var(--theme-elevation-0, #fff)', margin: '10px 0' }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--theme-elevation-600, #78716c)', margin: '4px 0 0' }
const btn: React.CSSProperties = { border: '1px solid #a8a29e', borderRadius: 6, padding: '4px 10px', background: '#fff', cursor: 'pointer', fontSize: 12, color: '#292524', fontFamily: 'inherit' }
const on: React.CSSProperties = { ...btn, background: '#292524', color: '#fff', borderColor: '#292524' }
const scoreColour = (s: number | null) => (s === null ? '#78716c' : s >= 0.9 ? '#1e6b35' : s >= 0.5 ? '#8a5a00' : '#9b1c1c')
const BUCKETS: [AuditBucket, string][] = [
  ['insights', 'Insights'],
  ['failed', 'Failed'],
  ['diagnostics', 'Diagnostics'],
  ['manual', 'Manual checks'],
  ['errors', 'Errors'],
  ['passed', 'Passed'],
  ['notApplicable', 'Not applicable'],
]
const fmt = (id: string, v: number | null) => (v === null ? 'unavailable' : id === 'CLS' ? v.toFixed(3) : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`)
const srcLabel = (s: string) => (s === 'local-lighthouse' ? 'Local lab test' : 'PageSpeed Insights (lab)')

export function PerformancePanel({ targets, fixedPath, blockHref, compact }: Props) {
  const [path, setPath] = useState(fixedPath ?? targets?.[0]?.path ?? '/')
  const [device, setDevice] = useState<'mobile' | 'desktop'>('mobile')
  const [source, setSource] = useState<'local-lighthouse' | 'pagespeed-insights'>('local-lighthouse')
  const [note, setNote] = useState('')
  const [runs, setRuns] = useState<Run[]>([])
  const [info, setInfo] = useState<{ psiBlocked: string | null; localBase: string; workerStalled: boolean } | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [baseline, setBaseline] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    analyticsPost<{ runs: Run[]; psiBlocked: string | null; localBase: string; workerStalled: boolean }>('perf-list', { path }).then(
      (r) => {
        setRuns(r.runs)
        setInfo({ psiBlocked: r.psiBlocked, localBase: r.localBase, workerStalled: r.workerStalled })
        setSelected((cur) => cur ?? r.runs.find((x) => x.status === 'done')?.id ?? null)
      },
      (e) => setError((e as Error).message),
    )
  }, [path])
  useEffect(() => {
    setSelected(null)
    setBaseline(null)
    load()
  }, [load])
  const active = runs.some((r) => r.status === 'queued' || r.status === 'running')
  useEffect(() => {
    if (!active) return
    const t = setInterval(load, 3000)
    return () => clearInterval(t)
  }, [active, load])

  async function run() {
    setBusy(true)
    setError(null)
    try {
      const r = await analyticsPost<{ id: number; deduplicated: boolean }>('perf-run', { path, device, source, note })
      if (r.deduplicated) setError('A test for this page, device and source is already queued: showing that one.')
      setSelected(r.id)
      setNote('')
      load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const sel = runs.find((r) => r.id === selected) ?? null
  const base = runs.find((r) => r.id === baseline) ?? null
  return (
    <div className="ich-ui" style={card} aria-label="Performance tests">
      <strong style={{ fontSize: 14 }}>Speed &amp; accessibility (lab tests)</strong>
      <p style={muted}>Lab tests load the page in a controlled, throttled browser. They are not field data from real visitors (see Core Web Vitals field data).</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'end', marginTop: 8 }}>
        {targets && !fixedPath ? (
          <label style={{ fontSize: 12 }}>
            Page
            <select value={path} onChange={(e) => setPath(e.target.value)} style={{ display: 'block', maxWidth: 360 }}>
              {targets.map((t) => (
                <option key={t.path} value={t.path}>
                  {t.title} — {t.path}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div role="group" aria-label="Device" style={{ display: 'flex', gap: 4 }}>
          {(['mobile', 'desktop'] as const).map((d) => (
            <button key={d} type="button" style={device === d ? on : btn} aria-pressed={device === d} onClick={() => setDevice(d)}>
              {d === 'mobile' ? 'Mobile' : 'Desktop'}
            </button>
          ))}
        </div>
        <label style={{ fontSize: 12 }}>
          Test with
          <select value={source} onChange={(e) => setSource(e.target.value as typeof source)} style={{ display: 'block' }}>
            <option value="local-lighthouse">Local lab test (this server)</option>
            <option value="pagespeed-insights" disabled={Boolean(info?.psiBlocked)}>
              PageSpeed Insights{info?.psiBlocked ? ' (unavailable here)' : ''}
            </option>
          </select>
        </label>
        <label style={{ fontSize: 12 }}>
          Note (optional)
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. after hero image fix" style={{ display: 'block' }} maxLength={200} />
        </label>
        <button type="button" style={on} disabled={busy} onClick={run}>
          {busy ? 'Queuing…' : 'Run test'}
        </button>
      </div>
      {info?.psiBlocked && source === 'pagespeed-insights' ? <p style={muted}>{info.psiBlocked}</p> : null}
      {info ? <p style={muted}>Local lab tests run in the background worker against its PERF_LOCAL_BASE (if unset: {info.localBase}), path {path}. The exact URL is shown under “How this was measured”.</p> : null}
      {info?.workerStalled ? <p style={{ ...muted, color: '#8a5a00' }}>Tests are waiting: start the background worker (pnpm forms:worker) so queued tests run.</p> : null}
      {error ? (
        <p role="alert" style={{ ...muted, color: '#9b1c1c' }}>
          {error}
        </p>
      ) : null}

      <History runs={runs} selected={selected} baseline={baseline} onSelect={setSelected} onBaseline={setBaseline} compact={compact} />
      {sel?.status === 'done' && sel.report ? (
        <>
          {base?.report && base.id !== sel.id ? <Compare before={base} after={sel} /> : null}
          <ReportView run={sel} blockHref={blockHref} />
        </>
      ) : sel?.status === 'failed' ? (
        <p role="alert" style={{ ...muted, color: '#9b1c1c' }}>
          Test failed: {sel.error}
        </p>
      ) : sel ? (
        <p style={muted} aria-live="polite">
          Test {sel.status}… (refreshes automatically)
        </p>
      ) : runs.length === 0 ? (
        <p style={muted}>No tests for this page yet.</p>
      ) : null}
    </div>
  )
}

function History({ runs, selected, baseline, onSelect, onBaseline, compact }: { runs: Run[]; selected: number | null; baseline: number | null; onSelect: (id: number) => void; onBaseline: (id: number | null) => void; compact?: boolean }) {
  if (!runs.length) return null
  return (
    <details open={!compact} style={{ marginTop: 10 }}>
      <summary style={{ fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>History ({runs.length})</summary>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: 4 }}>When</th>
              <th style={{ textAlign: 'left', padding: 4 }}>Device · source</th>
              <th style={{ textAlign: 'left', padding: 4 }}>Perf</th>
              <th style={{ textAlign: 'left', padding: 4 }}>LCP</th>
              <th style={{ textAlign: 'left', padding: 4 }}>CLS</th>
              <th style={{ textAlign: 'left', padding: 4 }}>Note</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const perf = r.report?.categories.find((c) => c.id === 'performance')?.score ?? null
              const m = (id: string) => r.report?.metrics.find((x) => x.id === id)?.value ?? null
              return (
                <tr key={r.id} style={{ background: r.id === selected ? 'var(--theme-elevation-50, #fafaf9)' : undefined, borderTop: '1px solid #f0efed' }}>
                  <td style={{ padding: 4 }}>{new Date(r.created_at).toLocaleString()}</td>
                  <td style={{ padding: 4 }}>
                    {r.device} · {srcLabel(r.source)}
                    {r.trigger === 'scheduled' ? ' · scheduled' : ''}
                  </td>
                  <td style={{ padding: 4, color: scoreColour(perf) }}>{r.status === 'done' ? (perf === null ? '—' : Math.round(perf * 100)) : r.status}</td>
                  <td style={{ padding: 4 }}>{r.status === 'done' ? fmt('LCP', m('LCP')) : ''}</td>
                  <td style={{ padding: 4 }}>{r.status === 'done' ? fmt('CLS', m('CLS')) : ''}</td>
                  <td style={{ padding: 4 }}>{r.note ?? ''}</td>
                  <td style={{ padding: 4, whiteSpace: 'nowrap' }}>
                    <button type="button" style={r.id === selected ? on : btn} onClick={() => onSelect(r.id)}>
                      View
                    </button>{' '}
                    {r.status === 'done' ? (
                      <button type="button" style={r.id === baseline ? on : btn} aria-pressed={r.id === baseline} onClick={() => onBaseline(r.id === baseline ? null : r.id)} title="Compare the viewed test against this one">
                        {r.id === baseline ? 'Baseline' : 'Set as before'}
                      </button>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </details>
  )
}

function Compare({ before, after }: { before: Run; after: Run }) {
  const b = before.report!
  const a = after.report!
  const sameSetup = before.device === after.device && before.source === after.source
  return (
    <div style={{ ...card, background: 'var(--theme-elevation-50, #fafaf9)' }}>
      <strong style={{ fontSize: 13 }}>Before / after (measured)</strong>
      {!sameSetup ? <p style={{ ...muted, color: '#8a5a00' }}>Different device or source: the numbers are not directly comparable.</p> : null}
      <table style={{ fontSize: 12, borderCollapse: 'collapse', marginTop: 6 }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', padding: 4 }}>Metric</th>
            <th style={{ textAlign: 'left', padding: 4 }}>Before ({new Date(before.created_at).toLocaleDateString()})</th>
            <th style={{ textAlign: 'left', padding: 4 }}>After ({new Date(after.created_at).toLocaleDateString()})</th>
            <th style={{ textAlign: 'left', padding: 4 }}>Measured change</th>
          </tr>
        </thead>
        <tbody>
          {a.categories.map((c) => {
            const pb = b.categories.find((x) => x.id === c.id)?.score ?? null
            return (
              <tr key={c.id}>
                <td style={{ padding: 4 }}>{c.title}</td>
                <td style={{ padding: 4 }}>{pb === null ? '—' : Math.round(pb * 100)}</td>
                <td style={{ padding: 4 }}>{c.score === null ? '—' : Math.round(c.score * 100)}</td>
                <td style={{ padding: 4 }}>{pb === null || c.score === null ? '—' : `${c.score >= pb ? '+' : ''}${Math.round((c.score - pb) * 100)}`}</td>
              </tr>
            )
          })}
          {a.metrics.map((m) => {
            const mb = b.metrics.find((x) => x.id === m.id)?.value ?? null
            const d = mb === null || m.value === null ? null : m.value - mb
            return (
              <tr key={m.id}>
                <td style={{ padding: 4 }}>{m.label}</td>
                <td style={{ padding: 4 }}>{fmt(m.id, mb)}</td>
                <td style={{ padding: 4 }}>{fmt(m.id, m.value)}</td>
                <td style={{ padding: 4, color: d === null ? undefined : d <= 0 ? '#1e6b35' : '#9b1c1c' }}>{d === null ? '—' : `${d > 0 ? '+' : ''}${m.id === 'CLS' ? d.toFixed(3) : `${Math.round(d)} ms`}`}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p style={muted}>Measured changes come from the two lab runs. Lab results vary from run to run; repeat a test before drawing conclusions from small differences.</p>
    </div>
  )
}

function ReportView({ run, blockHref }: { run: Run; blockHref?: (b: string) => string }) {
  const r = run.report!
  const [cat, setCat] = useState('all')
  const [bucket, setBucket] = useState<AuditBucket | 'all'>('all')
  const [art, setArt] = useState<any>(null)
  const audits = useMemo(() => r.audits.filter((a) => (cat === 'all' || a.category.includes(cat)) && (bucket === 'all' || a.bucket === bucket)), [r, cat, bucket])
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8, marginTop: 10 }} aria-label="Category scores">
        {r.categories.map((c) => (
          <div key={c.id} style={{ ...card, margin: 0, textAlign: 'center' }} title={c.description ?? ''}>
            <div style={{ fontSize: 22, fontWeight: 700, color: scoreColour(c.score) }}>{c.displayMode === 'fraction' && c.fraction ? `${c.fraction.passed}/${c.fraction.total}` : c.score === null ? '—' : Math.round(c.score * 100)}</div>
            <div style={{ fontSize: 12 }}>{c.title}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginTop: 8 }} aria-label="Lab metrics">
        {r.metrics.map((m) => (
          <div key={m.id} style={{ ...card, margin: 0 }}>
            <div style={muted}>{m.label}</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: scoreColour(m.score) }}>{m.value === null ? 'unavailable' : (m.display ?? fmt(m.id, m.value))}</div>
          </div>
        ))}
      </div>
      <p style={muted}>INP is a field metric (real interactions) and is never estimated from a lab test.</p>

      <div style={card}>
        <strong style={{ fontSize: 13 }}>Top findings</strong>
        {r.findings.length === 0 ? <p style={muted}>No performance opportunity with a measurable estimated saving.</p> : null}
        <ol style={{ paddingLeft: 18, margin: '6px 0' }}>
          {r.findings.map((f) => (
            <li key={f.auditId} style={{ marginBottom: 8, fontSize: 13 }}>
              <strong>{f.what}</strong>
              {f.asset ? <div style={{ ...muted, wordBreak: 'break-all' }}>Asset: {f.asset}</div> : null}
              {f.element ? <div style={{ ...muted, wordBreak: 'break-all' }}>Element: {f.element}</div> : null}
              <div>{f.action}</div>
              {f.saving ? <div style={muted}>Estimated saving (Lighthouse estimate, not measured): {f.saving}</div> : null}
              {f.blockId && blockHref ? (
                <a href={blockHref(f.blockId)} style={{ fontSize: 12 }}>
                  Open this block in the editor
                </a>
              ) : null}
            </li>
          ))}
        </ol>
      </div>

      <div style={card}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>Audits</strong>
          <select aria-label="Category filter" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="all">All categories</option>
            {r.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <select aria-label="Result filter" value={bucket} onChange={(e) => setBucket(e.target.value as AuditBucket | 'all')}>
            <option value="all">All results</option>
            {BUCKETS.map(([k, l]) => (
              <option key={k} value={k}>
                {l} ({r.audits.filter((a) => a.bucket === k && (cat === 'all' || a.category.includes(cat))).length})
              </option>
            ))}
          </select>
        </div>
        {BUCKETS.filter(([k]) => bucket === 'all' || bucket === k).map(([k, l]) => {
          const list = audits.filter((a) => a.bucket === k)
          if (!list.length) return null
          return (
            <details key={k} open={k === 'insights' || k === 'failed' || k === 'errors'} style={{ marginTop: 6 }}>
              <summary style={{ fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                {l} ({list.length})
              </summary>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {list.map((a) => (
                  <li key={a.id} style={{ borderTop: '1px solid #f0efed', padding: '4px 0', fontSize: 12 }}>
                    <details>
                      <summary style={{ cursor: 'pointer' }}>
                        {a.title}
                        {a.displayValue ? ` — ${a.displayValue}` : ''}
                        {a.metrics.length ? <span style={muted}> · affects {a.metrics.join(', ')}</span> : null}
                      </summary>
                      <p style={muted}>{a.description.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')}</p>
                      {a.error ? <p style={{ ...muted, color: '#9b1c1c' }}>Audit error: {a.error}</p> : null}
                      {a.rows.length ? (
                        <ul style={{ paddingLeft: 16 }}>
                          {a.rows.map((row, i) => (
                            <li key={i} style={{ wordBreak: 'break-all' }}>
                              {row.label} {row.url ? <code>{row.url}</code> : null} {row.selector ? <code>{row.selector}</code> : null} {row.value ? `· ${row.value}` : ''}
                              {row.blockId && blockHref ? (
                                <>
                                  {' '}
                                  · <a href={blockHref(row.blockId)}>open block</a>
                                </>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </details>
                  </li>
                ))}
              </ul>
            </details>
          )
        })}
      </div>

      <details style={card}>
        <summary style={{ fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>How this was measured</summary>
        <ul style={{ fontSize: 12, paddingLeft: 16 }}>
          <li>
            {srcLabel(r.source)} · {r.device} · {new Date(r.fetchedAt).toLocaleString()}
          </li>
          <li>Requested: {r.requestedUrl} · Final: {r.finalUrl}</li>
          <li>Lighthouse {r.run.lighthouseVersion ?? '—'} · form factor {r.run.formFactor ?? '—'} · navigation</li>
          <li>Throttling: {r.run.throttlingMethod ?? '—'} {r.run.throttling ? `(RTT ${r.run.throttling.rttMs} ms, ${Math.round((r.run.throttling.throughputKbps ?? 0) / 1024 * 10) / 10} Mbps, CPU ×${r.run.throttling.cpuSlowdownMultiplier})` : ''}</li>
          <li>Screen: {r.run.screenEmulation ? `${r.run.screenEmulation.width}×${r.run.screenEmulation.height} @${r.run.screenEmulation.deviceScaleFactor}x` : '—'} · CPU benchmark {r.run.benchmarkIndex ?? '—'}</li>
          <li>User agent: {r.run.userAgent ?? '—'}</li>
          <li>
            Transferred: {r.bytes.total === null ? '—' : `${Math.round(r.bytes.total / 1024)} KiB`} total · JS {r.bytes.script === null ? '—' : `${Math.round(r.bytes.script / 1024)} KiB`} · images {r.bytes.image === null ? '—' : `${Math.round(r.bytes.image / 1024)} KiB`} · {r.bytes.requests ?? '—'} requests
          </li>
          {r.run.runWarnings.map((w) => (
            <li key={w} style={{ color: '#8a5a00' }}>
              Warning: {w}
            </li>
          ))}
          {r.run.runtimeError ? <li style={{ color: '#9b1c1c' }}>Runtime error: {r.run.runtimeError}</li> : null}
        </ul>
        {!art ? (
          <button type="button" style={btn} onClick={() => analyticsPost('perf-artifacts', { id: run.id }).then((x) => setArt(x.artifacts ?? {}))}>
            Load screenshots &amp; script treemap
          </button>
        ) : (
          <div>
            {art.screenshot ? <img src={art.screenshot} alt={`Final screenshot of ${r.finalUrl}`} style={{ maxWidth: 200, border: '1px solid #e7e5e4' }} /> : <p style={muted}>No final screenshot in this report.</p>}
            {art.filmstrip?.length ? (
              <div style={{ display: 'flex', gap: 4, overflowX: 'auto', marginTop: 6 }} aria-label="Filmstrip">
                {art.filmstrip.map((f: any) => (
                  <figure key={f.timing} style={{ margin: 0, fontSize: 10, textAlign: 'center' }}>
                    <img src={f.data} alt="" style={{ height: 80 }} />
                    <figcaption>{Math.round(f.timing)} ms</figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
            {art.treemap?.length ? (
              <table style={{ fontSize: 11, marginTop: 6 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>Script</th>
                    <th>Size</th>
                    <th>Unused</th>
                  </tr>
                </thead>
                <tbody>
                  {art.treemap.slice(0, 20).map((n: any, i: number) => (
                    <tr key={i}>
                      <td style={{ wordBreak: 'break-all' }}>{n.name}</td>
                      <td>{Math.round(n.resourceBytes / 1024)} KiB</td>
                      <td>{n.unusedBytes === null ? '—' : `${Math.round(n.unusedBytes / 1024)} KiB`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        )}
      </details>
    </div>
  )
}
