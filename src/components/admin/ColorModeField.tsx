'use client'

import { useField, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import { DEFAULT_PALETTE, isPalette, type Palette } from '@/lib/palette'

type Option = { value: 'logo' | 'default'; title: string; text: string; palette: Palette | null }

function Swatches({ palette }: { palette: Palette | null }) {
  const colours = palette ? [palette.primary, palette.secondary, palette.accent] : ['#d4d4d4', '#e5e5e5', '#f5f5f5']
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
      {colours.map((c, i) => (
        <span key={i} title={palette ? c : undefined} style={{ width: 40, height: 40, borderRadius: 10, background: c, boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)' }} />
      ))}
      {palette ? (
        <span
          style={{
            flex: 1,
            height: 40,
            borderRadius: 10,
            background: `linear-gradient(90deg, ${palette.primary}, ${palette.secondary}, ${palette.accent})`,
          }}
        />
      ) : null}
    </div>
  )
}

/** "Colour set" picker: logo colours or the default colours, with a preview of each. */
export function ColorModeField({ path }: { path: string }) {
  const { value, setValue } = useField<string>({ path })
  const logoValue = useFormFields(([fields]) => fields.logo?.value)
  const logoId = logoValue && typeof logoValue === 'object' ? (logoValue as { id?: unknown }).id : logoValue
  const [logoPalette, setLogoPalette] = useState<Palette | null>(null)

  useEffect(() => {
    let live = true
    if (!logoId) {
      setLogoPalette(null)
      return
    }
    fetch(`/api/media/${logoId}?depth=0`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((doc) => live && setLogoPalette(isPalette(doc?.palette) ? doc.palette : null))
      .catch(() => live && setLogoPalette(null))
    return () => {
      live = false
    }
  }, [logoId])

  const current = value === 'default' ? 'default' : 'logo'
  const options: Option[] = [
    {
      value: 'logo',
      title: 'Logo colours',
      text: logoPalette ? 'Taken from your logo. Used everywhere on the site.' : logoId ? 'Reading colours from the logo…' : 'Upload a logo above. Until then the default colours are used.',
      palette: logoPalette,
    },
    { value: 'default', title: 'Default colours', text: 'The built-in saffron, rose and magenta set.', palette: DEFAULT_PALETTE },
  ]

  return (
    <div className="field-type" style={{ marginBottom: 'var(--spacing-field, 24px)' }}>
      <label className="field-label">Colour set</label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {options.map((o) => {
          const active = current === o.value
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => setValue(o.value)}
              aria-pressed={active}
              style={{
                textAlign: 'left',
                padding: 16,
                borderRadius: 14,
                cursor: 'pointer',
                background: 'var(--theme-elevation-0)',
                color: 'var(--theme-text)',
                border: active ? `2px solid ${(o.palette ?? DEFAULT_PALETTE).primary}` : '2px solid var(--theme-elevation-150)',
                boxShadow: active ? '0 6px 20px rgba(0,0,0,.08)' : 'none',
                transition: 'all .2s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 99,
                    border: `2px solid ${active ? (o.palette ?? DEFAULT_PALETTE).primary : 'var(--theme-elevation-300)'}`,
                    boxShadow: active ? `inset 0 0 0 3px var(--theme-elevation-0), inset 0 0 0 8px ${(o.palette ?? DEFAULT_PALETTE).primary}` : 'none',
                  }}
                />
                {o.title}
              </div>
              <div style={{ fontSize: 13, opacity: 0.7, marginTop: 4 }}>{o.text}</div>
              <Swatches palette={o.palette} />
            </button>
          )
        })}
      </div>
    </div>
  )
}
