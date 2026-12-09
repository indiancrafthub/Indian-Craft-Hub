'use client'

/** "Analytics for this page": explicit states, never a silent zero. Shared by the Studio and the Post editor. */
import { useEffect, useState } from 'react'

import { analyticsPost } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
const MESSAGES: Record<string, string> = {
  unpublished: 'Not published yet: search data appears after the page is live and Google has shown it in results.',
  disconnected: 'Search Console is not connected. The Owner can connect it under Analytics & Tracking → Connections.',
  permission: 'The connected Google account has no access to this Search Console property.',
  insufficient: 'Not enough data yet for this page.',
  zero: 'Published and connected, but Google reported no impressions for this page in the last 28 days (a genuine zero).',
  error: 'Search Console could not be reached right now.',
}

export function PageAnalytics({ path, published }: { path: string; published: boolean }) {
  const [d, setD] = useState<any>(null)
  useEffect(() => {
    setD(null)
    analyticsPost('page', { path, published }).then(setD, (e) => setD({ state: 'error', error: (e as Error).message }))
  }, [path, published])
  if (!d) return <p style={{ fontSize: 12 }}>Loading…</p>
  if (d.state !== 'data')
    return (
      <p style={{ fontSize: 12 }} data-state={d.state}>
        {MESSAGES[d.state] ?? d.state}
        {d.error ? ` (${d.error})` : ''}
      </p>
    )
  return (
    <div data-state="data" style={{ fontSize: 12 }}>
      {d.meta?.fixture ? <strong style={{ color: '#9b1c1c' }}>FIXTURE DATA (test mode)</strong> : null}
      <p style={{ margin: '4px 0' }}>
        Last 28 days ({d.range.start} → {d.range.end}): <strong>{d.totals.clicks}</strong> clicks · <strong>{d.totals.impressions}</strong> impressions
      </p>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>Keyword</th>
            <th>Clicks</th>
            <th>Pos.</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {d.rows.slice(0, 10).map((r: any) => (
            <tr key={r.key}>
              <td>{r.keys[0]}</td>
              <td style={{ textAlign: 'center' }}>{r.clicks}</td>
              <td style={{ textAlign: 'center' }}>{r.position.toFixed(1)}</td>
              <td style={{ textAlign: 'center' }}>{r.positionChange === null ? 'new' : `${r.positionChange > 0 ? '+' : ''}${r.positionChange.toFixed(1)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ color: '#78716c', margin: '4px 0 0' }}>
        Source: {d.meta.source} · updated {new Date(d.meta.fetchedAt).toLocaleString()}
        {d.meta.firstIncompleteDate ? ` · preliminary from ${d.meta.firstIncompleteDate}` : ''}
      </p>
    </div>
  )
}
