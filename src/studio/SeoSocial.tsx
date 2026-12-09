'use client'

/**
 * Studio SEO & Social, Indexing and Schema tabs. Every value shows where its fallback comes from;
 * "Reset group" clears a group back to inherited defaults with a preview and one-click undo.
 * The rendered-metadata preview is produced by the same server resolver that renders <head>.
 */
import { HowToGet } from '@/components/admin/HowToGet'
import { createUsePuck } from '@puckeditor/core'
import { useEffect, useMemo, useRef, useState } from 'react'

import { pagesGet, pagesPost } from '@/components/admin/pages/api'
import { breadcrumbsFor, faqItems } from '@/site-pages/crumbs'
import { type LayoutData, migrateLayout } from '@/site-pages/layout'
import { pagePath } from '@/site-pages/paths'
import { effectiveRobots } from '@/site-pages/robots'
import { buildPageSchema, RATING_ELIGIBLE } from '@/site-pages/schema'
import type { PageSeo } from '@/site-pages/seo'
import { SOCIAL_GROUPS } from '@/site-pages/social'

import { useStudio } from './context'
import * as S from './styles'

const usePuck = createUsePuck()
type Img = { id: number; url?: string | null; alt?: string | null; width?: number | null; height?: number | null; sizes?: { card?: { url?: string | null } | null; hero?: { url?: string | null } | null } }
const thumb = (m: Img | null | undefined) => m?.sizes?.card?.url ?? m?.url ?? ''

/* ---------------------------------------------------------------- media picker (reusable) */

export function MediaChooser({ onPick, label = 'Choose image', disabled }: { onPick: (m: Img) => void; label?: string; disabled?: boolean }) {
  const [items, setItems] = useState<Img[] | null>(null)
  const [error, setError] = useState('')
  if (disabled) return null
  return (
    <div>
      <button
        type="button"
        style={S.btn}
        aria-expanded={Boolean(items)}
        onClick={() => (items ? setItems(null) : pagesGet<{ media: Img[] }>('media').then((r) => setItems(r.media), (e) => setError((e as Error).message)))}
      >
        {items ? 'Close library' : label}
      </button>
      {error ? <p style={S.error}>{error}</p> : null}
      {items ? (
        <div role="listbox" aria-label="Media library" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 4, marginTop: 6, maxHeight: 220, overflow: 'auto' }}>
          {items.length === 0 ? <p style={S.hint}>The media library is empty. Upload images in Media first.</p> : null}
          {items.map((m) => (
            <button
              key={m.id}
              type="button"
              role="option"
              aria-selected={false}
              aria-label={m.alt || `Image ${m.id}`}
              style={{ padding: 0, border: '1px solid #e7e5e4', cursor: 'pointer', background: '#fff' }}
              onClick={() => {
                onPick(m)
                setItems(null)
              }}
            >
              <img src={thumb(m)} alt="" style={{ width: '100%', height: 44, objectFit: 'cover', display: 'block' }} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/* ---------------------------------------------------------------- reset group */

function ResetGroup({ group, title }: { group: keyof typeof SOCIAL_GROUPS; title: string }) {
  const { doc, setSeo, perms } = useStudio()
  const [confirm, setConfirm] = useState(false)
  const [undo, setUndo] = useState<Partial<PageSeo> | null>(null)
  const keys = SOCIAL_GROUPS[group].filter((k) => k !== 'canonicalUrl' || perms.editIndexing) as (keyof PageSeo)[]
  const filled = keys.filter((k) => {
    const v = doc.seo[k]
    return Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && v !== ''
  })
  if (!perms.editSeo) return null
  return (
    <div style={{ margin: '6px 0' }}>
      {undo ? (
        <p style={{ ...S.hint, display: 'flex', gap: 6, alignItems: 'center' }}>
          {title} reset to inherited defaults.
          <button
            type="button"
            style={S.btn}
            onClick={() => {
              setSeo(undo)
              setUndo(null)
            }}
          >
            Undo
          </button>
        </p>
      ) : confirm ? (
        <div style={{ ...S.card, background: '#fffaf0' }} role="alertdialog" aria-label={`Reset ${title}`}>
          <p style={{ fontSize: 12, margin: 0 }}>
            These overrides will be cleared and the inherited values used instead: <strong>{filled.join(', ')}</strong>. Media files stay in the library.
          </p>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <button
              type="button"
              style={S.primary}
              onClick={() => {
                const prev = Object.fromEntries(filled.map((k) => [k, doc.seo[k]])) as Partial<PageSeo>
                setSeo(Object.fromEntries(filled.map((k) => [k, Array.isArray(doc.seo[k]) ? [] : k === 'ogType' || k === 'twitterCard' ? '' : null])) as Partial<PageSeo>)
                setUndo(prev)
                setConfirm(false)
              }}
            >
              Reset {filled.length} field{filled.length === 1 ? '' : 's'}
            </button>
            <button type="button" style={S.btn} onClick={() => setConfirm(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" style={S.btn} disabled={!filled.length} title={filled.length ? '' : 'Already using inherited defaults'} onClick={() => setConfirm(true)}>
          Reset {title.toLowerCase()} to inherited defaults
        </button>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- rendered metadata */

type Rendered = { tags: { tag: string; source: string }[]; robots: { indexReason: string; followReason: string; warnings: string[] }; social: { og: { images: { value: { url: string; alt: string; width?: number; height?: number }[]; source: string } } } }

export function RenderedMetadata() {
  const { doc, pageId } = useStudio()
  const [r, setR] = useState<Rendered | null>(null)
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      pagesPost<Rendered>('meta-preview', { kind: 'page', id: pageId, page: { title: doc.title, slug: doc.slug, role: doc.role, seo: doc.seo } }).then(
        (x) => {
          setR(x)
          setError('')
        },
        (e) => setError((e as Error).message),
      )
    }, 500)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [doc, pageId])
  return (
    <details style={S.card}>
      <summary style={{ fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Rendered metadata (exactly what is served)</summary>
      {error ? <p style={S.error}>{error}</p> : null}
      {!r ? (
        <p style={S.hint}>Resolving…</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ fontSize: 11, borderCollapse: 'collapse', width: '100%' }}>
            <tbody>
              {r.tags.map((t, i) => (
                <tr key={i} style={{ borderTop: '1px solid #f0efed', verticalAlign: 'top' }}>
                  <td style={{ padding: '3px 4px', fontFamily: 'ui-monospace, monospace', wordBreak: 'break-all' }}>{t.tag}</td>
                  <td style={{ padding: '3px 4px', color: '#78716c', whiteSpace: 'nowrap' }}>{t.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.robots.warnings.map((w) => (
            <p key={w} style={{ ...S.hint, color: '#8a5a00' }}>
              {w}
            </p>
          ))}
          <p style={S.hint}>Unsaved changes are included. The page head renders these tags once, on the server.</p>
        </div>
      )}
    </details>
  )
}

/* ---------------------------------------------------------------- SEO & Social tab */

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label style={S.label}>
      {label}
      {children}
      {hint ? <span style={{ ...S.hint, display: 'block', fontWeight: 400 }}>{hint}</span> : null}
    </label>
  )
}

function Keywords() {
  const { doc, setSeo, perms } = useStudio()
  const [draft, setDraft] = useState('')
  const list = doc.seo.keywords ?? []
  const add = () => {
    const parts = draft
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
    const next = [...list]
    for (const p of parts) if (!next.some((k) => k.toLowerCase() === p.toLowerCase()) && next.length < 15) next.push(p.slice(0, 60))
    setSeo({ keywords: next })
    setDraft('')
  }
  return (
    <div>
      <div style={S.label}>Keywords</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {list.map((k) => (
          <span key={k} style={S.tag}>
            {k}
            {perms.editSeo ? (
              <button type="button" aria-label={`Remove keyword ${k}`} onClick={() => setSeo({ keywords: list.filter((x) => x !== k) })} style={{ border: 0, background: 'none', cursor: 'pointer', marginLeft: 4 }}>
                ×
              </button>
            ) : null}
          </span>
        ))}
      </div>
      {perms.editSeo ? (
        <input
          style={{ ...S.input, marginTop: 4 }}
          value={draft}
          placeholder="Type a keyword and press Enter (comma separates several)"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          onBlur={() => draft && add()}
        />
      ) : null}
      <p style={S.hint}>Editorial tags only. Search engines do not use the keywords meta tag for ranking, so these are not scored.</p>
    </div>
  )
}

function OgImages() {
  const { doc, setSeo, perms } = useStudio()
  const rows = (doc.seo.ogImages ?? []) as { id?: string | null; image: Img; alt?: string | null }[]
  const [copied, setCopied] = useState<number | null>(null)
  const ro = !perms.editSeo
  const set = (next: typeof rows) => setSeo({ ogImages: next })
  const move = (i: number, d: -1 | 1) => {
    const next = [...rows]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    set(next)
  }
  return (
    <div>
      <div style={S.label}>Open Graph images {rows.length ? `(${rows.length}/4)` : ''}</div>
      {rows.length === 0 ? <p style={S.hint}>None: the first image on the page, then the default share image is used.</p> : null}
      <ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {rows.map((r, i) => {
          const tooSmall = r.image.width && r.image.height && (r.image.width < 600 || r.image.height < 315)
          return (
            <li key={`${r.image.id}-${i}`} style={{ ...S.card, display: 'grid', gridTemplateColumns: '64px 1fr', gap: 8, padding: 8 }}>
              <img src={thumb(r.image)} alt="" style={{ width: 64, height: 34, objectFit: 'cover', borderRadius: 4 }} />
              <div>
                <div style={{ fontSize: 11, color: '#57534e' }}>
                  {i === 0 ? 'Main image · ' : ''}
                  {r.image.width && r.image.height ? `${r.image.width}×${r.image.height}` : 'size unknown'}
                  {tooSmall ? ' · smaller than 600×315, may show as a small card' : ''}
                </div>
                <input style={{ ...S.input, marginTop: 4 }} readOnly={ro} value={r.alt ?? ''} placeholder={r.image.alt || 'ALT text for this share image'} aria-label={`ALT text for image ${i + 1}`} onChange={(e) => set(rows.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} />
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                  {!ro ? (
                    <>
                      <button type="button" style={S.btn} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move image ${i + 1} up`}>
                        ↑
                      </button>
                      <button type="button" style={S.btn} disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`Move image ${i + 1} down`}>
                        ↓
                      </button>
                      <MediaChooser label="Replace" onPick={(m) => set(rows.map((x, j) => (j === i ? { ...x, image: m } : x)))} />
                      <button type="button" style={S.btn} onClick={() => set(rows.filter((_, j) => j !== i))}>
                        Remove
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    style={S.btn}
                    onClick={() => {
                      const u = r.image.url ?? ''
                      void navigator.clipboard?.writeText(u.startsWith('http') ? u : `${location.origin}${u}`)
                      setCopied(i)
                      setTimeout(() => setCopied(null), 1500)
                    }}
                  >
                    {copied === i ? 'Copied' : 'Copy URL'}
                  </button>
                </div>
              </div>
            </li>
          )
        })}
      </ol>
      {!ro && rows.length < 4 ? <MediaChooser label="Add image" onPick={(m) => set([...rows, { image: m, alt: '' }])} /> : null}
    </div>
  )
}

export function SocialTab() {
  const { doc, setSeo, perms, site } = useStudio()
  const ro = !perms.editSeo
  const s = doc.seo
  const ogTitle = s.ogTitle || s.metaTitle || doc.title
  const ogDesc = s.ogDescription || s.metaDescription || site.defaultDescription
  const firstOg = (s.ogImages?.[0]?.image as Img | undefined) ?? (s.ogImage as Img | null)
  const twImg = (s.twitterImage as Img | null) ?? firstOg
  const card = s.twitterCard || (twImg ? 'summary_large_image' : 'summary')
  return (
    <div>
      <h3 style={{ fontSize: 13, margin: '4px 0' }}>Metadata</h3>
      <Keywords />
      <ResetGroup group="metadata" title="Metadata" />

      <h3 style={{ fontSize: 13, margin: '14px 0 4px' }}>Open Graph</h3>
      <Field label="OG title" hint={`Empty = ${s.metaTitle ? 'SEO title' : 'page title'}: “${s.metaTitle || doc.title}”`}>
        <input style={S.input} readOnly={ro} value={s.ogTitle ?? ''} placeholder={s.metaTitle || doc.title} onChange={(e) => setSeo({ ogTitle: e.target.value })} />
      </Field>
      <Field label="OG description" hint="Empty = meta description, then the site default.">
        <textarea style={{ ...S.input, minHeight: 56 }} readOnly={ro} value={s.ogDescription ?? ''} placeholder={s.metaDescription || site.defaultDescription} onChange={(e) => setSeo({ ogDescription: e.target.value })} />
      </Field>
      <Field label="OG URL" hint="Always the canonical URL (change it in Indexing).">
        <input style={{ ...S.input, background: '#fafaf9' }} readOnly value={s.canonicalUrl || `${site.origin}${pagePath(doc.role, doc.slug)}`} />
      </Field>
      <Field label="OG site name" hint={`Empty = site title “${site.siteName}”.`}>
        <input style={S.input} readOnly={ro} value={s.ogSiteName ?? ''} placeholder={site.siteName} onChange={(e) => setSeo({ ogSiteName: e.target.value })} />
      </Field>
      <Field label="OG type">
        <select style={S.input} disabled={ro} value={s.ogType ?? ''} onChange={(e) => setSeo({ ogType: e.target.value as PageSeo['ogType'] })}>
          <option value="">Inherit (website)</option>
          <option value="website">website</option>
          <option value="article">article</option>
        </select>
      </Field>
      <OgImages />
      <ResetGroup group="openGraph" title="Open Graph" />

      <h3 style={{ fontSize: 13, margin: '14px 0 4px' }}>Twitter / X</h3>
      <Field label="Card type">
        <select style={S.input} disabled={ro} value={s.twitterCard ?? ''} onChange={(e) => setSeo({ twitterCard: e.target.value as PageSeo['twitterCard'] })}>
          <option value="">Inherit ({twImg ? 'summary_large_image' : 'summary'})</option>
          <option value="summary">summary</option>
          <option value="summary_large_image">summary_large_image</option>
        </select>
      </Field>
      <Field label="Title" hint="Empty = OG title.">
        <input style={S.input} readOnly={ro} value={s.twitterTitle ?? ''} placeholder={ogTitle} onChange={(e) => setSeo({ twitterTitle: e.target.value })} />
      </Field>
      <Field label="Description" hint="Empty = OG description.">
        <textarea style={{ ...S.input, minHeight: 48 }} readOnly={ro} value={s.twitterDescription ?? ''} placeholder={ogDesc} onChange={(e) => setSeo({ twitterDescription: e.target.value })} />
      </Field>
      <div style={S.label}>Image</div>
      {s.twitterImage ? (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <img src={thumb(s.twitterImage as Img)} alt="" style={{ width: 64, height: 34, objectFit: 'cover', borderRadius: 4 }} />
          {!ro ? (
            <button type="button" style={S.btn} onClick={() => setSeo({ twitterImage: null })}>
              Remove
            </button>
          ) : null}
        </div>
      ) : (
        <p style={S.hint}>Empty = the first Open Graph image.</p>
      )}
      <MediaChooser disabled={ro} label={s.twitterImage ? 'Replace' : 'Choose image'} onPick={(m) => setSeo({ twitterImage: m })} />
      <Field label="Image ALT" hint="Empty = the image’s own ALT text.">
        <input style={S.input} readOnly={ro} value={s.twitterImageAlt ?? ''} onChange={(e) => setSeo({ twitterImageAlt: e.target.value })} />
      </Field>
      <ResetGroup group="twitter" title="Twitter/X" />

      <div style={{ ...S.card, padding: 0, overflow: 'hidden', maxWidth: 420 }} aria-label="Share preview">
        {firstOg?.url ? <img src={firstOg.sizes?.hero?.url ?? firstOg.url} alt="" style={{ width: '100%', aspectRatio: card === 'summary' ? '1' : '1.91', maxHeight: card === 'summary' ? 120 : undefined, objectFit: 'cover', display: 'block' }} /> : <div style={{ aspectRatio: '1.91', background: '#f5f5f4', display: 'grid', placeItems: 'center', fontSize: 12, color: '#78716c' }}>First image on the page or the default share image</div>}
        <div style={{ padding: 10 }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', color: '#78716c' }}>{site.origin.replace(/^https?:\/\//, '')}</div>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{ogTitle}</div>
          <div style={{ fontSize: 12, color: '#57534e' }}>{ogDesc}</div>
        </div>
      </div>
      <RenderedMetadata />
    </div>
  )
}

/* ---------------------------------------------------------------- Indexing tab */

export function IndexingTab() {
  const { doc, setSeo, perms, site } = useStudio()
  const ro = !perms.editIndexing
  const path = pagePath(doc.role, doc.slug)
  const eff = effectiveRobots({ index: doc.seo.robotsIndex, follow: doc.seo.robotsFollow, siteIndex: site.defaultIndexing, siteFollow: site.defaultFollowing, envNoindex: site.noindexEnv, path })
  const selfCanonical = !doc.seo.canonicalUrl || doc.seo.canonicalUrl === path || doc.seo.canonicalUrl === `${site.origin}${path}`
  const inSitemap = eff.index && doc.seo.inSitemap !== false && selfCanonical
  return (
    <div>
      {ro ? <p style={{ ...S.card, fontSize: 12, background: '#fff8e6' }}>Indexing is changed by an Owner, Admin or Editor. SEO Helpers can send a proposal from the SEO suggestions list for approval.</p> : null}
      <div style={{ ...S.card, background: eff.index ? '#e6f4ea' : '#fff4e0' }} aria-live="polite">
        <div style={{ fontSize: 12 }}>
          <strong>Effective:</strong> {eff.index ? 'index' : 'noindex'}, {eff.follow ? 'follow' : 'nofollow'}
        </div>
        <div style={S.hint}>
          {eff.indexReason} · {eff.followReason}
        </div>
        <div style={S.hint}>Sitemap: {inSitemap ? 'included' : `excluded (${!eff.index ? 'noindex' : !selfCanonical ? 'canonical points elsewhere' : 'switched off'})`}</div>
        {eff.warnings.map((w) => (
          <p key={w} style={{ ...S.hint, color: '#8a5a00' }}>
            {w}
          </p>
        ))}
      </div>
      <Field label="Indexing">
        <select style={S.input} disabled={ro} value={doc.seo.robotsIndex ?? 'inherit'} onChange={(e) => setSeo({ robotsIndex: e.target.value as PageSeo['robotsIndex'] })}>
          <option value="inherit">Inherit site default ({site.defaultIndexing === 'noindex' ? 'noindex' : 'index'})</option>
          <option value="index">Index</option>
          <option value="noindex">Noindex</option>
        </select>
      </Field>
      <Field label="Link following">
        <select style={S.input} disabled={ro} value={doc.seo.robotsFollow ?? 'inherit'} onChange={(e) => setSeo({ robotsFollow: e.target.value as PageSeo['robotsFollow'] })}>
          <option value="inherit">Inherit site default ({site.defaultFollowing === 'nofollow' ? 'nofollow' : 'follow'})</option>
          <option value="follow">Follow</option>
          <option value="nofollow">Nofollow</option>
        </select>
      </Field>
      <Field label="Canonical URL" hint="Leave empty to point at this page (recommended). Another URL also removes this page from the sitemap.">
        <input style={S.input} readOnly={ro} value={doc.seo.canonicalUrl ?? ''} placeholder={`${site.origin}${path}`} onChange={(e) => setSeo({ canonicalUrl: e.target.value })} />
        <HowToGet topic="canonical" compact />
      </Field>
      <label style={{ ...S.label, display: 'flex', gap: 6, alignItems: 'center' }}>
        <input type="checkbox" disabled={ro} checked={doc.seo.inSitemap !== false} onChange={(e) => setSeo({ inSitemap: e.target.checked })} /> Include in the XML sitemap when indexable
      </label>
      <Field label="Breadcrumb title">
        <input style={S.input} readOnly={!perms.editSeo} value={doc.seo.breadcrumbTitle ?? ''} placeholder={doc.title} onChange={(e) => setSeo({ breadcrumbTitle: e.target.value })} />
      </Field>
      <p style={S.hint}>Changes take effect for visitors when the page is published; the page cache and sitemap refresh immediately, and the change is recorded in the audit log.</p>
    </div>
  )
}

/* ---------------------------------------------------------------- Schema tab */

const num = (v: string) => (v.trim() === '' ? null : Number(v))

export function SchemaTab() {
  const { doc, site, setSchema, perms } = useStudio()
  const data = usePuck((s) => s.appState.data) as unknown as LayoutData
  const ro = !perms.editSeo
  const sc = doc.schema
  const schema = useMemo(() => {
    const layout = migrateLayout(data, doc.role)
    const path = pagePath(doc.role, doc.slug)
    return buildPageSchema({
      role: doc.role,
      title: doc.seo.metaTitle || doc.title,
      path,
      description: doc.seo.metaDescription || site.defaultDescription || undefined,
      siteName: site.siteName,
      origin: site.origin,
      logoUrl: site.logoUrl,
      breadcrumbs: layout.root.props.breadcrumbs !== false ? breadcrumbsFor({ role: doc.role, title: doc.title, path, seo: doc.seo }) : null,
      faq: faqItems(layout),
      language: site.language,
      schemaType: sc.type,
      rating: sc,
    })
  }, [data, doc, site, sc])
  const r = schema.rating
  return (
    <div>
      <Field label="Schema type" hint="Automatic uses the page type: Home → WebPage + WebSite, About → AboutPage, Contact → ContactPage, Blog → CollectionPage.">
        <select style={S.input} disabled={ro} value={sc.type ?? ''} onChange={(e) => setSchema({ type: e.target.value })}>
          <option value="">Automatic</option>
          {['WebPage', 'AboutPage', 'ContactPage', 'CollectionPage'].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </Field>

      <fieldset style={{ ...S.card, border: '1px solid #e7e5e4' }}>
        <legend style={{ fontSize: 12, fontWeight: 600 }}>Rating (optional)</legend>
        <p style={S.hint}>Only for a page about one specific reviewed item whose real ratings are shown on the page. Never for Home, About, Contact or the business itself (self-serving reviews are ignored by Google and can lead to a manual action).</p>
        <Field label="Reviewed item type">
          <select style={S.input} disabled={ro} value={sc.itemType ?? ''} onChange={(e) => setSchema({ itemType: e.target.value })}>
            <option value="">None (no rating markup)</option>
            {[...RATING_ELIGIBLE].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Name" hint="Name of the reviewed item. Empty = page title.">
          <input style={S.input} readOnly={ro} value={sc.name ?? ''} placeholder={doc.title} onChange={(e) => setSchema({ name: e.target.value })} />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          <Field label="RatingValue">
            <input style={S.input} readOnly={ro} inputMode="decimal" value={sc.ratingValue ?? ''} onChange={(e) => setSchema({ ratingValue: num(e.target.value) })} />
          </Field>
          <Field label="Worst">
            <input style={S.input} readOnly={ro} inputMode="numeric" value={sc.worstRating ?? 1} onChange={(e) => setSchema({ worstRating: num(e.target.value) })} />
          </Field>
          <Field label="Best">
            <input style={S.input} readOnly={ro} inputMode="numeric" value={sc.bestRating ?? 5} onChange={(e) => setSchema({ bestRating: num(e.target.value) })} />
          </Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          <Field label="RatingCount" hint="Number of ratings.">
            <input style={S.input} readOnly={ro} inputMode="numeric" value={sc.ratingCount ?? ''} onChange={(e) => setSchema({ ratingCount: num(e.target.value) })} />
          </Field>
          <Field label="ReviewCount" hint="Number of written reviews.">
            <input style={S.input} readOnly={ro} inputMode="numeric" value={sc.reviewCount ?? ''} onChange={(e) => setSchema({ reviewCount: num(e.target.value) })} />
          </Field>
        </div>
        <label style={{ ...S.label, display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" disabled={ro} checked={Boolean(sc.ratingsVisible)} onChange={(e) => setSchema({ ratingsVisible: e.target.checked })} /> These ratings are shown on the page
        </label>
        <Field label="Where the ratings come from">
          <input style={S.input} readOnly={ro} value={sc.ratingSource ?? ''} onChange={(e) => setSchema({ ratingSource: e.target.value })} />
        </Field>
        <div role="status" style={{ ...S.card, background: r.emit ? '#e6f4ea' : '#f5f5f4', fontSize: 12 }}>
          {r.reasons.map((x) => (
            <div key={x}>{x}</div>
          ))}
          {r.errors.length ? (
            <ul style={{ margin: '4px 0 0', paddingLeft: 16, color: '#9b1c1c' }}>
              {r.errors.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </fieldset>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '6px 0' }}>
        {schema.types.map((t, i) => (
          <span key={`${t}-${i}`} style={S.tag}>
            {t}
          </span>
        ))}
      </div>
      {schema.problems.length ? (
        <ul style={{ ...S.card, background: '#fff8e6', fontSize: 12, paddingLeft: 24 }}>
          {schema.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : (
        <p style={{ ...S.hint, color: '#2f7a43' }}>Valid: one entity per type and id; every entity has a type, id and name.</p>
      )}
      <p style={S.hint}>Mark an FAQ (accordion) block as “FAQ structured data” to add FAQPage.</p>
      <details>
        <summary style={{ fontSize: 12, cursor: 'pointer' }}>JSON-LD preview</summary>
        <pre style={{ fontSize: 10, whiteSpace: 'pre-wrap', background: '#fafaf9', padding: 8, borderRadius: 6, maxHeight: 320, overflow: 'auto' }}>{JSON.stringify(schema.json, null, 2)}</pre>
      </details>
    </div>
  )
}
