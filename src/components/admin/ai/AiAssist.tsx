'use client'

/**
 * AI suggestion panel: Suggest → preview with a before/after diff → apply the chosen changes into
 * the editor (the person still saves) → undo. Changes with figures not found in the content are
 * shown but cannot be applied. Shared by the Studio, the Payload editors and Analytics.
 */
import { useEffect, useState } from 'react'

import { AnalyticsError, staffPost } from '../analytics/api'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Change = { path: string; label: string; before: unknown; after: string; maxLength?: number; issues: { kind: string; detail: string }[] }
type Suggestion = { id: number; changes: Change[]; notes: any; model: string; costUsd: number }
type Props = {
  feature: string
  label: string
  input: Record<string, unknown>
  /** Current editor value for a path (used for the "before" column and undo). */
  getValue?: (path: string) => unknown
  /** Put a value into the editor (unsaved). */
  setValue?: (path: string, value: unknown) => void
  hint?: string
  disabledReason?: string | null
}

export const aiPost = <T = any,>(action: string, body: Record<string, unknown> = {}) => staffPost<T>('/ai-api', action, body)

let statusPromise: Promise<any> | null = null
export const aiStatus = () => (statusPromise ??= aiPost('status').catch((e) => ((statusPromise = null), { error: (e as Error).message })))

const box: React.CSSProperties = { border: '1px solid var(--theme-elevation-150, #e7e5e4)', borderRadius: 8, padding: 10, margin: '8px 0', background: 'var(--theme-elevation-0, #fff)', fontSize: 13 }
const btn: React.CSSProperties = { border: '1px solid #a8a29e', borderRadius: 6, padding: '4px 10px', background: '#fff', cursor: 'pointer', fontSize: 12, color: '#292524', fontFamily: 'inherit' }
const primary: React.CSSProperties = { ...btn, background: '#292524', color: '#fff', borderColor: '#292524' }
const muted: React.CSSProperties = { fontSize: 11, color: '#78716c' }
const show = (v: unknown) => (v === null || v === undefined || v === '' ? <em style={muted}>empty</em> : String(v))

export function AiAssist({ feature, label, input, getValue, setValue, hint, disabledReason }: Props) {
  const [status, setStatus] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [s, setS] = useState<Suggestion | null>(null)
  const [pick, setPick] = useState<Set<string>>(new Set())
  const [applied, setApplied] = useState<{ id: number; before: Record<string, unknown> } | null>(null)

  useEffect(() => {
    void aiStatus().then(setStatus)
  }, [])
  const blocked = disabledReason ?? (status?.error ? status.error : status ? status.allowed?.[feature] : null)
  if (status && !status.enabled && !status.error) return null // switched off: no clutter in the editor

  async function suggest() {
    setBusy(true)
    setError(null)
    setApplied(null)
    try {
      const r = await aiPost<Suggestion>('suggest', { feature, ...input })
      if (getValue) r.changes = r.changes.map((c) => ({ ...c, before: getValue(c.path) ?? c.before }))
      setS(r)
      setPick(new Set(r.changes.filter((c) => !c.issues.length).map((c) => c.path)))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function apply() {
    if (!s || !setValue) return
    setBusy(true)
    setError(null)
    try {
      const r = await aiPost<{ before: Record<string, unknown>; applied: { path: string; value: string }[] }>('apply', { id: s.id, paths: [...pick], mode: 'local' })
      const before: Record<string, unknown> = {}
      for (const a of r.applied) {
        before[a.path] = getValue ? getValue(a.path) : r.before[a.path]
        setValue(a.path, a.value)
      }
      setApplied({ id: s.id, before })
      setS(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function undo() {
    if (!applied || !setValue) return
    setBusy(true)
    try {
      await aiPost('undo', { id: applied.id, mode: 'local' })
      for (const [p, v] of Object.entries(applied.before)) setValue(p, v ?? '')
      setApplied(null)
    } catch (e) {
      setError(e instanceof AnalyticsError ? e.message : 'Undo failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={box} aria-label={`AI: ${label}`}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 12 }}>✦ AI: {label}</strong>
        <button type="button" style={btn} disabled={busy || Boolean(blocked)} onClick={suggest} title={blocked ?? undefined}>
          {busy && !s ? 'Thinking…' : s ? 'Suggest again' : 'Suggest'}
        </button>
        {applied ? (
          <button type="button" style={btn} disabled={busy} onClick={undo}>
            Undo AI change
          </button>
        ) : null}
      </div>
      {blocked ? <p style={muted}>{blocked}</p> : hint ? <p style={muted}>{hint}</p> : null}
      {error ? (
        <p role="alert" style={{ ...muted, color: '#9b1c1c' }}>
          {error}
        </p>
      ) : null}
      {applied ? <p style={{ ...muted, color: '#1e6b35' }}>Applied in the editor. Review it, then save. Undo restores the previous text.</p> : null}
      {s ? (
        <div>
          {s.changes.length ? (
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 6 }}>
              <thead>
                <tr>
                  <th />
                  <th style={{ textAlign: 'left', ...muted }}>Field</th>
                  <th style={{ textAlign: 'left', ...muted }}>Now</th>
                  <th style={{ textAlign: 'left', ...muted }}>Suggested</th>
                </tr>
              </thead>
              <tbody>
                {s.changes.map((c) => (
                  <tr key={c.path} style={{ borderTop: '1px solid #f0efed', verticalAlign: 'top' }}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Apply ${c.label}`}
                        disabled={c.issues.length > 0}
                        checked={pick.has(c.path)}
                        onChange={(e) => setPick((p) => {
                          const n = new Set(p)
                          if (e.target.checked) n.add(c.path)
                          else n.delete(c.path)
                          return n
                        })}
                      />
                    </td>
                    <td style={{ padding: 4 }}>{c.label}</td>
                    <td style={{ padding: 4, color: '#78716c', textDecoration: c.before ? 'line-through' : undefined }}>{show(c.before)}</td>
                    <td style={{ padding: 4 }}>
                      {c.after}
                      <div style={muted}>
                        {c.after.length} characters{c.maxLength ? ` (limit ${c.maxLength})` : ''}
                      </div>
                      {c.issues.map((i) => (
                        <div key={i.kind + i.detail} style={{ ...muted, color: '#9b1c1c' }}>
                          Blocked: {i.kind === 'number' ? `“${i.detail}” is not in the content` : i.kind === 'rating' ? `rating “${i.detail}” is not in the content` : i.detail}
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <Notes notes={s.notes} />
          <div style={{ display: 'flex', gap: 8, marginTop: 6, alignItems: 'center' }}>
            {s.changes.length && setValue ? (
              <button type="button" style={primary} disabled={busy || pick.size === 0} onClick={apply}>
                Apply selected
              </button>
            ) : null}
            <button type="button" style={btn} onClick={() => (void aiPost('discard', { id: s.id }), setS(null))}>
              {s.changes.length ? 'Discard' : 'Close'}
            </button>
            <span style={muted}>
              {s.model} · about ${s.costUsd.toFixed(4)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function Notes({ notes }: { notes: any }) {
  if (!notes) return null
  if (Array.isArray(notes)) return notes.length ? <ul style={{ ...muted, paddingLeft: 16 }}>{notes.map((n: string) => <li key={n}>{n}</li>)}</ul> : null
  return (
    <div style={{ marginTop: 6 }}>
      {notes.summary ? <p style={{ margin: '4px 0' }}>{notes.summary}</p> : null}
      {notes.actions?.length ? (
        <ol style={{ paddingLeft: 18 }}>
          {notes.actions.map((a: string) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
      ) : null}
      {notes.sections?.length ? (
        <ol style={{ paddingLeft: 18 }}>
          {notes.sections.map((x: { heading: string; purpose: string }) => (
            <li key={x.heading}>
              <strong>{x.heading}</strong> — {x.purpose}
            </li>
          ))}
        </ol>
      ) : null}
      {notes.gaps?.length ? (
        <>
          <div style={muted}>Questions the page does not answer yet:</div>
          <ul style={{ paddingLeft: 18 }}>
            {notes.gaps.map((g: string) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </>
      ) : null}
      {notes.issues?.length ? <p style={{ ...muted, color: '#9b1c1c' }}>Check before relying on it: {notes.issues.map((i: { detail: string }) => i.detail).join(', ')} not found in the data.</p> : null}
      <p style={muted}>AI-generated advice. It does not change anything.</p>
    </div>
  )
}
