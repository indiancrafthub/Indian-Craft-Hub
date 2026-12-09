'use client'

import { toast, useForm } from '@payloadcms/ui'
import { FileText, FolderTree, Globe, Home, Link2, ListPlus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

type Tab = 'all' | 'page' | 'post' | 'category' | 'custom'
type Option = { key: string; type: 'page' | 'cmsPage' | 'post' | 'category'; id: string | number; title: string; path: string }

const PAGES: Option[] = [
  { key: 'page:home', type: 'page', id: 'home', title: 'Home', path: '/' },
  { key: 'page:blog', type: 'page', id: 'blog', title: 'Blog (all posts)', path: '/blog' },
]

const TABS: Array<{ key: Tab; label: string; icon: typeof Home }> = [
  { key: 'all', label: 'All links', icon: Globe },
  { key: 'page', label: 'Pages', icon: Home },
  { key: 'post', label: 'Posts', icon: FileText },
  { key: 'category', label: 'Categories', icon: FolderTree },
  { key: 'custom', label: 'Custom Links', icon: Link2 },
]

const TYPE_LABEL = { page: 'Page', cmsPage: 'Page', post: 'Post', category: 'Category' } as const

/** WordPress-style "Add menu items": browse and search every page, post and category, tick, and add. */
export function MenuItemPicker() {
  const { addFieldRow } = useForm()
  const [tab, setTab] = useState<Tab>('all')
  const [q, setQ] = useState('')
  const [posts, setPosts] = useState<Option[]>([])
  const [cats, setCats] = useState<Option[]>([])
  const [cmsPages, setCmsPages] = useState<Option[]>([])
  const [loading, setLoading] = useState(true)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [url, setUrl] = useState('https://')
  const [text, setText] = useState('')

  // Load (and re-search on the server, so large sites still find everything).
  useEffect(() => {
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setLoading(true)
      const term = encodeURIComponent(q.trim())
      try {
        const [p, c, pg] = await Promise.all([
          fetch(`/api/posts?depth=0&limit=100&sort=-updatedAt&where[_status][equals]=published${term ? `&where[title][like]=${term}` : ''}`, { credentials: 'include', signal: ctrl.signal }).then((r) => r.json()),
          fetch(`/api/categories?depth=0&limit=200&sort=name${term ? `&where[name][like]=${term}` : ''}`, { credentials: 'include', signal: ctrl.signal }).then((r) => r.json()),
          fetch(`/api/pages?depth=0&limit=200&sort=title&where[_status][equals]=published&where[role][not_in]=home,blog${term ? `&where[title][like]=${term}` : ''}`, { credentials: 'include', signal: ctrl.signal }).then((r) => r.json()),
        ])
        setCmsPages((pg.docs ?? []).map((d: { id: number; title: string; path: string }) => ({ key: `cmsPage:${d.id}`, type: 'cmsPage', id: d.id, title: d.title || 'Untitled', path: d.path })))
        setPosts((p.docs ?? []).map((d: { id: number; title: string; slug: string }) => ({ key: `post:${d.id}`, type: 'post', id: d.id, title: d.title || 'Untitled', path: `/blog/${d.slug}` })))
        setCats((c.docs ?? []).map((d: { id: number; name: string; slug: string }) => ({ key: `category:${d.id}`, type: 'category', id: d.id, title: d.name, path: `/category/${d.slug}` })))
      } catch {
        /* aborted or offline: keep the last list */
      }
      setLoading(false)
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [q])

  const pages = useMemo(() => [...PAGES.filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase())), ...cmsPages], [q, cmsPages])
  const list = tab === 'page' ? pages : tab === 'post' ? posts : tab === 'category' ? cats : [...pages, ...cats, ...posts]
  const allPicked = list.length > 0 && list.every((o) => picked.has(o.key))
  const counts = { all: pages.length + cats.length + posts.length, page: pages.length, post: posts.length, category: cats.length, custom: 0 }

  const toggle = (key: string) =>
    setPicked((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })

  const f = (value: unknown) => ({ value, initialValue: value, valid: true })

  function addSelected() {
    const chosen = [...pages, ...cats, ...posts].filter((o) => picked.has(o.key))
    if (!chosen.length) {
      toast.error('Tick at least one link to add.')
      return
    }
    for (const o of chosen) {
      addFieldRow({
        path: 'items',
        schemaPath: 'items',
        subFieldState:
          o.type === 'page'
            ? { type: f('page'), page: f(o.id), label: f(o.id === 'blog' ? 'Blog' : 'Home') }
            : o.type === 'cmsPage'
              ? { type: f('cmsPage'), cmsPage: f(o.id), label: f(o.title) }
            : o.type === 'post'
              ? { type: f('post'), post: f(o.id), label: f(o.title) }
              : { type: f('category'), category: f(o.id), label: f(o.title) },
      })
    }
    toast.success(`${chosen.length} item${chosen.length > 1 ? 's' : ''} added to the menu. Click Save to keep them.`)
    setPicked(new Set())
  }

  function addCustom() {
    const u = url.trim()
    if (!text.trim()) return toast.error('Enter the link text.')
    if (!/^(https?:\/\/.+|\/|#|mailto:|tel:)/i.test(u)) return toast.error('Start the URL with https://, /, #, mailto: or tel:')
    addFieldRow({ path: 'items', schemaPath: 'items', subFieldState: { type: f('custom'), url: f(u), label: f(text.trim()) } })
    toast.success(`"${text.trim()}" added to the menu. Click Save to keep it.`)
    setUrl('https://')
    setText('')
  }

  const input: React.CSSProperties = {
    width: '100%',
    height: 38,
    padding: '0 12px',
    borderRadius: 10,
    border: '1px solid var(--theme-elevation-150)',
    background: 'var(--theme-input-bg, var(--theme-elevation-0))',
    color: 'var(--theme-text)',
    fontSize: 14,
  }

  return (
    <section className="ich-panel" style={{ marginBottom: 24 }}>
      <div className="ich-panel__head">
        <h3>
          <ListPlus size={17} /> Add menu items
        </h3>
        <span style={{ fontSize: 12, opacity: 0.6 }}>Tick links, then “Add to Menu”. They appear in Menu structure below.</span>
      </div>

      <div role="tablist" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`btn btn--size-small ${tab === t.key ? 'btn--style-primary' : 'btn--style-secondary'}`}
            style={{ margin: 0 }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <t.icon size={14} /> {t.label}
              {t.key !== 'custom' ? <span style={{ opacity: 0.7, fontWeight: 500 }}>({counts[t.key]})</span> : null}
            </span>
          </button>
        ))}
      </div>

      {tab === 'custom' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'end' }}>
          <label>
            <span className="field-label">URL</span>
            <input style={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" />
          </label>
          <label>
            <span className="field-label">Link Text</span>
            <input style={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Contact us" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustom())} />
          </label>
          <button type="button" className="btn btn--style-primary btn--size-medium" style={{ margin: 0 }} onClick={addCustom}>
            Add to Menu
          </button>
        </div>
      ) : (
        <>
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 11, opacity: 0.5 }} />
            <input
              style={{ ...input, paddingLeft: 36 }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search pages, posts and categories…"
              aria-label="Search links"
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            />
          </div>

          <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--theme-elevation-100)', borderRadius: 12 }}>
            {loading && !list.length ? (
              <div className="ich-empty">Loading links…</div>
            ) : list.length ? (
              list.map((o) => (
                <label
                  key={o.key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '9px 12px',
                    borderBottom: '1px solid var(--theme-elevation-50)',
                    cursor: 'pointer',
                    background: picked.has(o.key) ? 'color-mix(in oklab, var(--brand-500, #ea580c) 8%, transparent)' : undefined,
                  }}
                >
                  <input type="checkbox" checked={picked.has(o.key)} onChange={() => toggle(o.key)} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.title}</span>
                    <span style={{ display: 'block', fontSize: 12, opacity: 0.55, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.path}</span>
                  </span>
                  <span className="ich-badge ich-badge--draft">{TYPE_LABEL[o.type]}</span>
                </label>
              ))
            ) : (
              <div className="ich-empty">{q ? `Nothing found for “${q}”.` : 'Nothing here yet.'}</div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={allPicked}
                onChange={() =>
                  setPicked((s) => {
                    const n = new Set(s)
                    for (const o of list) {
                      if (allPicked) n.delete(o.key)
                      else n.add(o.key)
                    }
                    return n
                  })
                }
              />
              Select All
              {picked.size ? <span style={{ opacity: 0.6 }}>({picked.size} selected)</span> : null}
            </label>
            <button type="button" className="btn btn--style-primary btn--size-medium" style={{ margin: 0 }} onClick={addSelected} disabled={!picked.size}>
              Add to Menu
            </button>
          </div>
        </>
      )}
    </section>
  )
}
