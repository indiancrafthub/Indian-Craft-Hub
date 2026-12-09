'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { pagesGet } from './api'

type Use = { id: number; title: string; path: string; live: boolean; trashed: boolean; blocks: { blockId: string; heading?: string }[] }

/** Forms → edit sidebar: "Used on pages". */
export function FormUsage() {
  const { id } = useDocumentInfo()
  const [pages, setPages] = useState<Use[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!id) return
    pagesGet<{ pages: Use[] }>('form-usage', { id: String(id) }).then((r) => setPages(r.pages), (e) => setError((e as Error).message))
  }, [id])
  if (!id) return null
  return (
    <div style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 10, padding: 12, margin: '12px 0', fontSize: 13 }}>
      <strong>Used on pages</strong>
      {error ? <p style={{ margin: '6px 0 0' }}>{error}</p> : null}
      {pages === null && !error ? <p style={{ margin: '6px 0 0', opacity: 0.7 }}>Loading…</p> : null}
      {pages && !pages.length ? <p style={{ margin: '6px 0 0', opacity: 0.7 }}>Not placed on any page yet. Add it with the Form block in the Page Studio.</p> : null}
      {pages?.length ? (
        <ul style={{ margin: '6px 0 0', paddingLeft: 16 }}>
          {pages.map((p) => (
            <li key={p.id} style={{ marginBottom: 4 }}>
              <a href={`/studio/pages/${p.id}`}>{p.title}</a> <span style={{ opacity: 0.7 }}>{p.path}</span>{' '}
              <span style={{ fontSize: 11, opacity: 0.8 }}>{p.trashed ? '· in trash' : p.live ? '· live' : '· draft only'}</span>
              {p.blocks.length > 1 ? <span style={{ fontSize: 11 }}> · {p.blocks.length} blocks</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p style={{ margin: '8px 0 0', fontSize: 11, opacity: 0.7 }}>Changes to this form show on these pages straight away; pausing it shows the unavailable message there.</p>
    </div>
  )
}
