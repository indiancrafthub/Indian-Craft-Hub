'use client'

import { type Field, RichTextMenu } from '@puckeditor/core'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { Subscript as SubIcon, Superscript as SupIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import type { MediaInfo } from '@/builder/types'
import { pagesGet } from '@/components/admin/pages/api'

/* eslint-disable @typescript-eslint/no-explicit-any */

const box: React.CSSProperties = { border: '1px solid #d6d3d1', borderRadius: 8, padding: 8, background: '#fff' }
const btn: React.CSSProperties = { border: '1px solid #a8a29e', borderRadius: 6, padding: '4px 10px', background: '#fff', cursor: 'pointer', fontSize: 13 }

/** Media picker: stores { id, url, alt, width, height, sizes } (id is what matters on the server). */
function MediaPicker({ value, onChange, readOnly }: { value: MediaInfo | null; onChange: (v: MediaInfo | null) => void; readOnly?: boolean }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [items, setItems] = useState<MediaInfo[]>([])
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!open) return
    setLoading(true)
    const t = setTimeout(() => {
      pagesGet<{ media: MediaInfo[] }>('media', { q }).then((r) => setItems(r.media), () => setItems([])).finally(() => setLoading(false))
    }, 250)
    return () => clearTimeout(t)
  }, [open, q])
  const thumb = value?.sizes?.card?.url ?? value?.url
  return (
    <div style={box}>
      {value ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {thumb ? <img src={thumb} alt="" width={64} height={40} style={{ objectFit: 'cover', borderRadius: 4 }} /> : null}
          <span style={{ fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{value.alt || `Image #${value.id}`}</span>
          {!readOnly ? (
            <button type="button" style={btn} onClick={() => onChange(null)}>
              Remove
            </button>
          ) : null}
        </div>
      ) : (
        <span style={{ fontSize: 12, color: '#78716c' }}>No image selected</span>
      )}
      {!readOnly ? (
        <div style={{ marginTop: 6 }}>
          <button type="button" style={btn} onClick={() => setOpen((o) => !o)}>
            {open ? 'Close library' : value ? 'Change image' : 'Choose from media library'}
          </button>
          <a href="/admin/collections/media/create" target="_blank" rel="noopener" style={{ fontSize: 12, marginLeft: 8 }}>
            Upload new
          </a>
        </div>
      ) : null}
      {open ? (
        <div style={{ marginTop: 8 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by alt text or file name" style={{ width: '100%', padding: 6, border: '1px solid #d6d3d1', borderRadius: 6 }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginTop: 6, maxHeight: 260, overflow: 'auto' }}>
            {loading ? <span style={{ fontSize: 12 }}>Loading…</span> : null}
            {!loading && !items.length ? <span style={{ fontSize: 12 }}>No images found.</span> : null}
            {items.map((m) => (
              <button
                key={m.id}
                type="button"
                title={m.alt ?? ''}
                onClick={() => {
                  onChange({ id: m.id, url: m.url, alt: m.alt, width: m.width, height: m.height, sizes: m.sizes })
                  setOpen(false)
                }}
                style={{ padding: 0, border: value?.id === m.id ? '2px solid #8a6a2a' : '1px solid #e7e5e4', borderRadius: 4, cursor: 'pointer', background: '#fafaf9' }}
              >
                <img src={m.sizes?.card?.url ?? m.url ?? ''} alt={m.alt ?? ''} style={{ width: '100%', height: 56, objectFit: 'cover', display: 'block' }} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export const mediaField: Field = {
  type: 'custom',
  label: 'Image',
  render: ({ value, onChange, readOnly }: any) => <MediaPicker value={value ?? null} onChange={onChange} readOnly={readOnly} />,
} as Field

type FormOption = { id: number; name: string; slug: string; status: string; fields: { label: string; type: string; required: boolean }[] }

const STATUS_STYLE: Record<string, [string, string]> = { published: ['#e6f4ea', '#1e6b35'], paused: ['#fff4e0', '#8a5a00'], draft: ['#eef2ff', '#3730a3'], archived: ['#f5f5f4', '#57534e'] }
const StatusChip = ({ s }: { s: string }) => {
  const [bg, fg] = STATUS_STYLE[s] ?? ['#fde8e8', '#9b1c1c']
  return <span style={{ background: bg, color: fg, borderRadius: 999, padding: '1px 7px', fontSize: 11, fontWeight: 600, textTransform: 'capitalize' }}>{s}</span>
}

/** Searchable form selector (name + status) with a field preview. Stores only the form id. */
function FormPicker({ value, onChange, readOnly }: { value: number | null; onChange: (v: number | null) => void; readOnly?: boolean }) {
  const [q, setQ] = useState('')
  const [forms, setForms] = useState<FormOption[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const t = setTimeout(() => {
      pagesGet<{ forms: FormOption[] }>('forms', { q }).then((r) => setForms(r.forms), (e) => setError((e as Error).message))
    }, 200)
    return () => clearTimeout(t)
  }, [q])
  const selected = useMemo(() => forms?.find((f) => f.id === Number(value)) ?? null, [forms, value])
  return (
    <div style={box}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search forms" disabled={readOnly} aria-label="Search forms" style={{ width: '100%', padding: 6, border: '1px solid #d6d3d1', borderRadius: 6 }} />
      {error ? <p style={{ fontSize: 12, color: '#9b1c1c' }}>{error}</p> : null}
      <ul role="listbox" aria-label="Forms" style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, maxHeight: 180, overflow: 'auto' }}>
        {forms?.map((f) => (
          <li key={f.id}>
            <button
              type="button"
              role="option"
              aria-selected={f.id === Number(value)}
              disabled={readOnly}
              onClick={() => onChange(f.id)}
              style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 6, padding: '6px 8px', border: 0, borderRadius: 6, background: f.id === Number(value) ? '#f2e6c9' : 'transparent', cursor: 'pointer', textAlign: 'left', fontSize: 13 }}
            >
              <span>{f.name}</span>
              <StatusChip s={f.status} />
            </button>
          </li>
        ))}
        {forms && !forms.length ? <li style={{ fontSize: 12, padding: 6 }}>No forms match. Create one in Forms → Add new.</li> : null}
      </ul>
      {value && forms && !selected ? <p style={{ fontSize: 12, color: '#9b1c1c' }}>The selected form (#{value}) no longer exists or is archived. Visitors see the unavailable message.</p> : null}
      {selected ? (
        <div style={{ marginTop: 8, borderTop: '1px solid #e7e5e4', paddingTop: 6, fontSize: 12 }}>
          <strong>{selected.name}</strong> <StatusChip s={selected.status} />
          {selected.status !== 'published' ? <p style={{ margin: '4px 0', color: '#8a5a00' }}>Visitors will see the “unavailable” message until this form is published.</p> : null}
          <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
            {selected.fields.slice(0, 12).map((x, i) => (
              <li key={i}>
                {x.label || x.type} <span style={{ color: '#78716c' }}>({x.type}{x.required ? ', required' : ''})</span>
              </li>
            ))}
          </ul>
          <a href={`/admin/collections/forms/${selected.id}`} target="_blank" rel="noopener">
            Edit form
          </a>
        </div>
      ) : null}
    </div>
  )
}

export const formField: Field = {
  type: 'custom',
  label: 'Form',
  render: ({ value, onChange, readOnly }: any) => <FormPicker value={value ?? null} onChange={onChange} readOnly={readOnly} />,
} as Field

/** Rich text: Puck's TipTap editor plus superscript and subscript. Stored as HTML, sanitised on save. */
export const richtextField: Field = {
  type: 'richtext',
  label: 'Text',
  options: { heading: { levels: [2, 3, 4, 5, 6] } },
  tiptap: { extensions: [Superscript, Subscript] },
  renderMenu: ({ children, editor }: any) => (
    <RichTextMenu>
      {children}
      <RichTextMenu.Group>
        <RichTextMenu.Control title="Superscript" icon={<SupIcon size={16} />} active={editor?.isActive('superscript')} onClick={() => editor?.chain().focus().toggleSuperscript().run()} />
        <RichTextMenu.Control title="Subscript" icon={<SubIcon size={16} />} active={editor?.isActive('subscript')} onClick={() => editor?.chain().focus().toggleSubscript().run()} />
      </RichTextMenu.Group>
    </RichTextMenu>
  ),
} as Field

export const htmlField: Field = {
  type: 'custom',
  label: 'HTML',
  render: ({ value, onChange, readOnly }: any) => (
    <div>
      <textarea value={value ?? ''} onChange={(e) => onChange(e.target.value)} readOnly={readOnly} rows={10} spellCheck={false} style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12, padding: 8, border: '1px solid #d6d3d1', borderRadius: 6 }} />
      <p style={{ fontSize: 11, color: '#78716c', margin: '4px 0 0' }}>
        Cleaned on the server with an allowlist: no scripts, styles, iframes, forms or event handlers. {readOnly ? 'Only an Owner or Admin can change this block.' : ''}
      </p>
    </div>
  ),
} as Field
