'use client'

/**
 * Paste a vendor snippet; only the IDs are extracted (regular expressions on plain text). The
 * pasted code is never inserted into the site or executed.
 */
import { useForm, useFormModified } from '@payloadcms/ui'
import { useState } from 'react'

import { type Detected, parseSnippet } from '@/analytics/ids'

const TARGET: Record<Detected['provider'], { path: string; mode?: string } | null> = {
  ga4: { path: 'ga4.measurementId', mode: 'ga4.mode' },
  gtm: { path: 'gtm.containerId' },
  metaPixel: { path: 'meta.pixelId', mode: 'meta.mode' },
  bingVerification: { path: 'bingVerification' },
  googleVerification: null,
}

export function SnippetPaste() {
  const { dispatchFields, setModified } = useForm()
  useFormModified()
  const [text, setText] = useState('')
  const [used, setUsed] = useState<string[]>([])
  const result = text.trim() ? parseSnippet(text) : null
  return (
    <div className="ich-ui" style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 8, padding: 12, marginBottom: 20 }}>
      <strong>Paste a snippet (optional)</strong>
      <p style={{ fontSize: 12, color: 'var(--theme-elevation-600)', margin: '4px 0 8px' }}>
        Paste the code Google or Meta gave you. Only the IDs are read from it; the code itself is never added to the site or run.
      </p>
      <textarea aria-label="Pasted snippet" value={text} onChange={(e) => setText(e.target.value)} rows={4} style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12 }} spellCheck={false} />
      {result ? (
        <div role="status" style={{ marginTop: 8 }}>
          {result.detected.map((d) => {
            const t = TARGET[d.provider]
            const key = `${d.provider}:${d.id}`
            return (
              <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0', fontSize: 13 }}>
                <span>
                  Detected <strong>{d.label}</strong>: <code>{d.id}</code>
                </span>
                {t ? (
                  <button
                    type="button"
                    className="btn btn--style-secondary btn--size-small"
                    disabled={used.includes(key)}
                    onClick={() => {
                      dispatchFields({ type: 'UPDATE', path: t.path, value: d.id })
                      if (t.mode) dispatchFields({ type: 'UPDATE', path: t.mode, value: 'direct' })
                      setModified(true)
                      setUsed((u) => [...u, key])
                    }}
                  >
                    {used.includes(key) ? 'Filled in: save to keep' : 'Use this ID'}
                  </button>
                ) : (
                  <span style={{ fontSize: 12 }}>(paste it into SEO &amp; indexing → Google verification)</span>
                )}
              </div>
            )
          })}
          {result.warnings.map((w) => (
            <p key={w} style={{ fontSize: 12, color: '#8a5a00', margin: '4px 0' }}>
              {w}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}
