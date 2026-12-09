'use client'

import { toast, useAuth, useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { Copy, Eye, FileText, FilePlus2, LayoutTemplate, PencilRuler, Search, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useState } from 'react'

import { pagesPost } from './api'

const useRole = () => (useAuth().user as { role?: string } | null)?.role ?? ''
const PUBLISHERS = ['owner', 'admin', 'editor']

/** Admin menu → Pages: All Pages, Add New, Templates, Trash and SEO & indexing. */
export function PagesNav() {
  const role = useRole()
  const pathname = usePathname()
  const [open, setOpen] = useState(true)
  if (!PUBLISHERS.includes(role) && role !== 'seo_helper') return null
  const links = [
    { href: '/admin/collections/pages', label: 'All Pages', Icon: FileText, exact: true },
    ...(PUBLISHERS.includes(role) ? [{ href: '/studio/pages/new', label: 'Add New', Icon: FilePlus2, exact: true }] : []),
    { href: '/admin/collections/page-templates', label: 'Templates', Icon: LayoutTemplate, exact: false },
    { href: '/admin/collections/pages/trash', label: 'Trash', Icon: Trash2, exact: false },
    ...(role === 'owner' || role === 'admin' ? [{ href: '/admin/globals/seo-settings', label: 'SEO & indexing', Icon: Search, exact: false }] : []),
  ]
  return (
    <div className="nav-group" style={{ marginTop: 8 }}>
      <button type="button" className="nav-group__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="nav-group__label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <FileText size={14} /> Pages
        </span>
        <span style={{ fontSize: 10, opacity: 0.6, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform .2s' }}>▼</span>
      </button>
      {open ? (
        <div className="nav-group__content">
          {links.map(({ href, label, Icon, exact }) => {
            const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
            return (
              <Link key={href} href={href} prefetch={false} className={`nav__link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon size={16} style={{ opacity: 0.75, flexShrink: 0 }} />
                <span className="nav__link-label">{label}</span>
              </Link>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

const chip = (active: boolean): React.CSSProperties => ({
  padding: '6px 12px',
  borderRadius: 999,
  border: '1px solid var(--theme-elevation-200)',
  background: active ? 'var(--theme-elevation-900)' : 'var(--theme-elevation-0)',
  color: active ? 'var(--theme-elevation-0)' : 'var(--theme-elevation-800)',
  fontSize: 13,
  textDecoration: 'none',
})

/** Above the list: Add New, quick status filters and Trash (search is Payload's own box). */
export function PagesListHeader() {
  const role = useRole()
  const pathname = usePathname()
  const sp = useSearchParams()
  const status = sp.get('where[_status][equals]') ?? ''
  const inTrash = pathname.endsWith('/trash')
  const base = '/admin/collections/pages'
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 16 }}>
      {PUBLISHERS.includes(role) && !inTrash ? (
        <Link href="/studio/pages/new" className="btn btn--style-primary btn--size-small" style={{ margin: 0, textDecoration: 'none' }}>
          Add New page
        </Link>
      ) : null}
      <nav aria-label="Filter pages by status" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Link href={base} style={chip(!inTrash && !status)}>All</Link>
        <Link href={`${base}?where[_status][equals]=published`} style={chip(!inTrash && status === 'published')}>Published</Link>
        <Link href={`${base}?where[_status][equals]=draft`} style={chip(!inTrash && status === 'draft')}>Drafts</Link>
        <Link href={`${base}/trash`} style={chip(inTrash)}>Trash</Link>
      </nav>
      <span style={{ fontSize: 12, opacity: 0.7, marginLeft: 'auto' }}>
        {inTrash ? 'Select pages and choose Restore to bring them back.' : 'Search by title or path. "SEO readiness" counts only checks that apply to each page.'}
      </span>
    </div>
  )
}

/** "SEO readiness" column. */
export function SeoScoreCell({ cellData }: { cellData?: number | null }) {
  if (cellData == null) return <span style={{ opacity: 0.5 }}>—</span>
  const n = Number(cellData)
  const [bg, fg, label] = n >= 80 ? ['#e6f4ea', '#1e6b35', 'Good'] : n >= 50 ? ['#fff4e0', '#8a5a00', 'Fair'] : ['#fde8e8', '#9b1c1c', 'Needs work']
  return (
    <span title={`${n}/100: weighted share of applicable checks that pass`} style={{ background: bg, color: fg, padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
      {label} · {n}
    </span>
  )
}

/** Row actions: edit in the builder, preview the draft, view live, duplicate as draft. */
export function RowActionsCell({ rowData }: { rowData?: { id?: number; path?: string; _status?: string; deletedAt?: string | null } }) {
  const role = useRole()
  const [busy, setBusy] = useState(false)
  if (!rowData?.id) return null
  if (rowData.deletedAt) return <span style={{ opacity: 0.6, fontSize: 12 }}>In trash</span>
  const link: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, marginRight: 10, whiteSpace: 'nowrap' }
  async function duplicate(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    setBusy(true)
    try {
      const r = await pagesPost<{ id: number }>('duplicate', { id: rowData!.id })
      toast.success('Duplicated as a draft.')
      window.location.href = `/studio/pages/${r.id}`
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <span onClick={(e) => e.stopPropagation()} style={{ display: 'inline-flex', flexWrap: 'wrap' }}>
      <a href={`/studio/pages/${rowData.id}`} style={link}>
        <PencilRuler size={13} /> Builder
      </a>
      <a href={`/preview/pages/${rowData.id}`} target="_blank" rel="noopener" style={link}>
        <Eye size={13} /> Preview
      </a>
      {rowData._status === 'published' && rowData.path ? (
        <a href={rowData.path} target="_blank" rel="noopener" style={link}>
          View
        </a>
      ) : null}
      {PUBLISHERS.includes(role) ? (
        <button type="button" onClick={duplicate} disabled={busy} style={{ ...link, background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}>
          <Copy size={13} /> {busy ? 'Duplicating…' : 'Duplicate'}
        </button>
      ) : null}
    </span>
  )
}

/** Top of the page edit form: the visual builder is where layout, SEO and publishing happen. */
export function OpenBuilderField() {
  const { id } = useDocumentInfo()
  const path = useFormFields(([fields]) => fields.path?.value as string | undefined)
  if (!id) {
    return (
      <div style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 10, padding: 14, marginBottom: 20 }}>
        Tip: <a href="/studio/pages/new">Add New</a> in the Page Studio starts from a layout template. Pages created here start empty.
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, border: '1px solid var(--theme-elevation-150)', borderRadius: 10, padding: 14, marginBottom: 20, background: 'var(--theme-elevation-50)' }}>
      <strong style={{ marginRight: 'auto' }}>Layout, SEO and publishing live in the visual builder.</strong>
      <a className="btn btn--style-primary btn--size-small" style={{ margin: 0 }} href={`/studio/pages/${id}`}>
        Open visual builder
      </a>
      <a className="btn btn--style-secondary btn--size-small" style={{ margin: 0 }} href={`/preview/pages/${id}`} target="_blank" rel="noopener">
        Preview draft
      </a>
      {path ? <span style={{ fontSize: 12, opacity: 0.7 }}>Path: {path}</span> : null}
    </div>
  )
}

export function Nothing() {
  return null
}

/** SEO & indexing → verification: Search Console API access is a separate, explicit integration. */
export function SearchConsoleStatus() {
  return (
    <div style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 10, padding: 14, margin: '8px 0 20px', fontSize: 13 }}>
      <strong>Search Console data: not connected.</strong>
      <p style={{ margin: '6px 0 0' }}>
        The verification token above only proves ownership. Page analytics (clicks, impressions, positions) need an authorised Search Console API connection, which is not set up for this site, so the Page Studio shows “Connect Search Console” instead of numbers.
      </p>
    </div>
  )
}
