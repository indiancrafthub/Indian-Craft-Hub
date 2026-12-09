'use client'

import { useState } from 'react'

import { pagesPost } from '@/components/admin/pages/api'
import { PAGE_ROLES, slugProblem } from '@/site-pages/paths'

import * as S from './styles'

type Props = {
  starters: { value: string; label: string; description: string }[]
  templates: { id: number; name: string; description: string }[]
  takenRoles: string[]
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

/** Add New: title, type, permalink and a starting layout (built-in starter or saved template). */
export function NewPageForm({ starters, templates, takenRoles }: Props) {
  const [title, setTitle] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [role, setRole] = useState('standard')
  const [start, setStart] = useState('blank')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const effectiveSlug = slugTouched ? slug : slugify(title)
  const fixed = role === 'home' || role === 'blog' || role === 'contact'
  const problem = fixed ? null : effectiveSlug ? slugProblem(role, effectiveSlug) : null

  async function create(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const templateId = start.startsWith('t:') ? Number(start.slice(2)) : undefined
      const r = await pagesPost<{ id: number }>('create', { title, role, slug: fixed ? undefined : effectiveSlug, starter: templateId ? undefined : start, templateId })
      window.location.href = `/studio/pages/${r.id}`
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <main style={{ maxWidth: 760, margin: '40px auto', padding: '0 16px' }}>
      <a href="/admin/collections/pages" style={{ fontSize: 13, color: S.C.charcoal }}>
        ← All Pages
      </a>
      <h1 style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 32, margin: '12px 0 4px' }}>Add New page</h1>
      <p style={S.hint}>The page starts as a private draft. Nothing is public until you publish it.</p>
      <form onSubmit={create} style={{ ...S.card, padding: 20 }}>
        <label style={S.label}>
          Title
          <input style={S.input} value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus placeholder="Our story" />
        </label>
        <label style={S.label}>
          Page type
          <select style={S.input} value={role} onChange={(e) => setRole(e.target.value)}>
            {PAGE_ROLES.map((r) => (
              <option key={r.value} value={r.value} disabled={r.value !== 'standard' && takenRoles.includes(r.value)}>
                {r.label}
                {r.value !== 'standard' && takenRoles.includes(r.value) ? ' (already exists)' : ''}
              </option>
            ))}
          </select>
        </label>
        {fixed ? (
          <p style={S.hint}>This page type has a fixed address: {role === 'home' ? '/' : `/${role}`}</p>
        ) : (
          <>
            <label style={S.label}>
              Permalink
              <input
                style={S.input}
                value={effectiveSlug}
                onChange={(e) => {
                  setSlugTouched(true)
                  setSlug(slugify(e.target.value) || e.target.value.toLowerCase())
                }}
                placeholder="our-story"
              />
            </label>
            <p style={problem ? S.error : S.hint}>{problem ?? `Address: /${effectiveSlug || '…'}`}</p>
          </>
        )}
        {role === 'home' || role === 'blog' ? (
          <p style={S.hint}>{role === 'home' ? 'Home starts with a hero (site name and tagline) and the latest posts.' : 'Blog starts with the article listing; add sections above or below it.'}</p>
        ) : (
          <fieldset style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
            <legend style={S.label}>Start from</legend>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
              {[...starters.map((s) => ({ key: s.value, label: s.label, description: s.description, kind: 'Starter' })), ...templates.map((t) => ({ key: `t:${t.id}`, label: t.name, description: t.description, kind: 'Saved layout' }))].map((o) => (
                <label key={o.key} style={{ ...S.card, margin: 0, cursor: 'pointer', borderColor: start === o.key ? S.C.gold : S.C.line, background: start === o.key ? S.C.goldLight : '#fff' }}>
                  <input type="radio" name="start" value={o.key} checked={start === o.key} onChange={() => setStart(o.key)} style={{ marginRight: 6 }} />
                  <strong style={{ fontSize: 13 }}>{o.label}</strong> <span style={S.tag}>{o.kind}</span>
                  <p style={S.hint}>{o.description}</p>
                </label>
              ))}
            </div>
            <p style={S.hint}>A saved layout is copied into the new page; later edits to the template do not change it.</p>
          </fieldset>
        )}
        {error ? (
          <p role="alert" style={S.error}>
            {error}
          </p>
        ) : null}
        <button type="submit" style={{ ...S.gold, marginTop: 16, padding: '8px 16px', fontSize: 14 }} disabled={busy || !title.trim() || Boolean(problem)}>
          {busy ? 'Creating…' : 'Create draft and open builder'}
        </button>
      </form>
    </main>
  )
}
