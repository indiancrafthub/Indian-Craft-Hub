'use client'

/**
 * Payload admin "SEO tools" panel for Posts (and Pages): effective indexing with its reason,
 * the rendered metadata exactly as served, and "Reset group to inherited defaults" with a preview
 * and one-click undo. Reads and writes through the staff page API (CSRF-protected, permission-checked).
 */
import { useDocumentInfo, useFormModified } from '@payloadcms/ui'
import { useCallback, useEffect, useState } from 'react'

import { pagesPost } from '@/components/admin/pages/api'

type Tag = { tag: string; source: string }
type Preview = { tags: Tag[]; robots: { index: boolean; follow: boolean; indexReason: string; followReason: string; warnings: string[] } }
const GROUPS = [
  ['metadata', 'Metadata (title, description, keywords, canonical)'],
  ['openGraph', 'Open Graph'],
  ['twitter', 'Twitter/X'],
] as const

const box: React.CSSProperties = { border: '1px solid var(--theme-elevation-150)', borderRadius: 8, padding: 12, margin: '12px 0', background: 'var(--theme-elevation-0)' }
const small: React.CSSProperties = { fontSize: 12, color: 'var(--theme-elevation-600)', margin: '4px 0 0' }

export function SeoTools() {
  const { id, collectionSlug } = useDocumentInfo()
  const modified = useFormModified()
  const kind = collectionSlug === 'pages' ? 'page' : 'post'
  const [p, setP] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const undoKey = `ich-seo-undo:${collectionSlug}:${id}`
  const [undo, setUndoState] = useState<{ group: string; values: Record<string, unknown> } | null>(null)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(undoKey)
      if (raw) setUndoState(JSON.parse(raw))
    } catch {
      /* storage unavailable */
    }
  }, [undoKey])
  const setUndo = (v: typeof undo) => {
    setUndoState(v)
    try {
      if (v) sessionStorage.setItem(undoKey, JSON.stringify(v))
      else sessionStorage.removeItem(undoKey)
    } catch {
      /* storage unavailable */
    }
  }
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    if (!id) return
    pagesPost<Preview>('meta-preview', { kind, id }).then(setP, (e) => setError((e as Error).message))
  }, [id, kind])
  useEffect(load, [load])

  if (!id) return <p style={small}>Save the document once to see the rendered metadata and indexing status.</p>

  async function reset(group: string) {
    setBusy(true)
    setError('')
    try {
      const r = await pagesPost<{ previous: Record<string, unknown> }>('seo-reset', { collection: collectionSlug, id, group })
      setUndo({ group, values: r.previous })
      setConfirm(null)
      window.location.reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={box} aria-label="SEO tools">
      <strong>Effective indexing</strong>
      {p ? (
        <>
          <p style={{ margin: '4px 0 0' }}>
            {p.robots.index ? 'index' : 'noindex'}, {p.robots.follow ? 'follow' : 'nofollow'}
          </p>
          <p style={small}>
            {p.robots.indexReason} · {p.robots.followReason}
          </p>
          {p.robots.warnings.map((w) => (
            <p key={w} style={{ ...small, color: '#8a5a00' }}>
              {w}
            </p>
          ))}
        </>
      ) : (
        <p style={small}>{error || 'Resolving…'}</p>
      )}

      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Rendered metadata (saved draft, exactly as served)</summary>
        {modified ? <p style={{ ...small, color: '#8a5a00' }}>You have unsaved changes: save to refresh this preview.</p> : null}
        <button type="button" className="btn btn--style-secondary btn--size-small" onClick={load} style={{ margin: '6px 0' }}>
          Refresh
        </button>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ fontSize: 12, borderCollapse: 'collapse', width: '100%' }}>
            <tbody>
              {p?.tags.map((t, i) => (
                <tr key={i} style={{ borderTop: '1px solid var(--theme-elevation-100)', verticalAlign: 'top' }}>
                  <td style={{ padding: 4, fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{t.tag}</td>
                  <td style={{ padding: 4, whiteSpace: 'nowrap', color: 'var(--theme-elevation-600)' }}>{t.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <div style={{ marginTop: 10 }}>
        <strong>Reset a group to inherited defaults</strong>
        {undo ? (
          <p style={small}>
            Reset done.{' '}
            <button
              type="button"
              className="btn btn--style-secondary btn--size-small"
              onClick={async () => {
                await pagesPost('seo-restore', { collection: collectionSlug, id, values: undo.values })
                setUndo(null)
                window.location.reload()
              }}
            >
              Undo
            </button>
          </p>
        ) : null}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
          {GROUPS.map(([g, label]) => (
            <button key={g} type="button" className="btn btn--style-secondary btn--size-small" disabled={busy} onClick={() => setConfirm(g)}>
              Reset {label.split(' (')[0]}
            </button>
          ))}
        </div>
        {confirm ? (
          <div role="alertdialog" style={{ ...box, background: 'var(--theme-warning-50, #fffaf0)' }}>
            <p style={{ margin: 0 }}>
              Clear every override in <strong>{GROUPS.find(([g]) => g === confirm)?.[1]}</strong> and use the inherited values shown in the rendered metadata? Media files stay in the library. {modified ? 'Unsaved changes on this screen will be lost: save first.' : ''}
            </p>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button type="button" className="btn btn--style-primary btn--size-small" disabled={busy || modified} onClick={() => reset(confirm)}>
                Reset and save draft
              </button>
              <button type="button" className="btn btn--style-secondary btn--size-small" onClick={() => setConfirm(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        <p style={small}>The reset is saved as a draft (publish to make it live) and recorded in the audit log.</p>
      </div>
    </div>
  )
}
