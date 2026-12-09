'use client'

import { createUsePuck } from '@puckeditor/core'
import { useEffect, useMemo, useState } from 'react'

import { pagesGet, pagesPost } from '@/components/admin/pages/api'
import { type Analysis, analysePage, type CheckGroup, type CheckStatus, GROUP_LABELS, STATUS_LABELS } from '@/site-pages/analysis'
import { extractContent } from '@/site-pages/extract'
import { type LayoutData, migrateLayout } from '@/site-pages/layout'
import { pagePath } from '@/site-pages/paths'
import { approxPx, composeTitle, LIMITS, lengthState } from '@/site-pages/seo'

import { useStudio } from './context'
import { AiAssist } from '@/components/admin/ai/AiAssist'
import { PageAnalytics } from '@/components/admin/analytics/PageAnalytics'
import { PerformancePanel } from '@/components/admin/analytics/PerformancePanel'

import { IndexingTab, SchemaTab, SocialTab } from './SeoSocial'
import * as S from './styles'

const usePuck = createUsePuck()

type Tab = 'general' | 'social' | 'indexing' | 'schema' | 'speed' | 'analytics'
const TABS: [Tab, string][] = [
  ['general', 'General'],
  ['social', 'SEO & Social'],
  ['indexing', 'Indexing'],
  ['schema', 'Schema'],
  ['speed', 'Speed'],
  ['analytics', 'Analytics'],
]

/** Live analysis of the current editor state (also used for the header score). */
export function useAnalysis(): Analysis {
  const { doc, site, siteContext } = useStudio()
  const data = usePuck((s) => s.appState.data) as unknown as LayoutData
  return useMemo(() => {
    const layout = migrateLayout(data, doc.role)
    const path = pagePath(doc.role, doc.slug)
    const extracted = extractContent(layout, { title: doc.title, siteName: site.siteName, tagline: site.tagline })
    return analysePage({ role: doc.role, title: doc.title, slug: doc.slug, path, seo: doc.seo, siteName: site.siteName, tagline: site.tagline, extracted, site: siteContext })
  }, [data, doc, site, siteContext])
}

function Meter({ len, min, max, px, maxPx, unit = 'characters' }: { len: number; min: number; max: number; px?: number; maxPx?: number; unit?: string }) {
  const state = lengthState(len, min, max)
  const pct = Math.min(100, Math.round((len / max) * 100))
  const colour = state === 'good' ? '#2f7a43' : state === 'empty' ? '#a8a29e' : '#b7791f'
  const msg = { empty: 'Empty: a fallback is used', short: `Short: ${min}–${max} ${unit} usually shows in full`, good: 'Good length', long: `Long: may be cut off after about ${max} ${unit}` }[state]
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ height: 4, borderRadius: 4, background: '#e7e5e4' }}>
        <div style={{ width: `${pct}%`, height: 4, borderRadius: 4, background: colour }} />
      </div>
      <p style={{ ...S.hint, color: colour }}>
        {len} {unit}
        {px ? ` · ~${px}px of ${maxPx}px` : ''} · {msg}
      </p>
    </div>
  )
}

function Snippet({ device, title, url, description }: { device: 'desktop' | 'mobile'; title: string; url: string; description: string }) {
  const maxPx = device === 'desktop' ? LIMITS.title.px : 520
  let shownTitle = title
  while (shownTitle.length > 3 && approxPx(shownTitle, 20) > maxPx) shownTitle = shownTitle.slice(0, -1)
  if (shownTitle !== title) shownTitle = `${shownTitle.trimEnd()}…`
  const descMax = device === 'desktop' ? LIMITS.description.pxDesktop : LIMITS.description.pxMobile
  let shownDesc = description
  while (shownDesc.length > 3 && approxPx(shownDesc, 14) > descMax * 2) shownDesc = shownDesc.slice(0, -1)
  if (shownDesc !== description) shownDesc = `${shownDesc.trimEnd()}…`
  const u = new URL(url)
  const crumbs = [u.host, ...u.pathname.split('/').filter(Boolean)].join(' › ')
  return (
    <div aria-label={`${device} search result preview`} style={{ border: '1px solid #e7e5e4', borderRadius: 10, padding: 12, background: '#fff', maxWidth: device === 'desktop' ? 600 : 360, fontFamily: 'Arial, sans-serif' }}>
      <div style={{ fontSize: 12, color: '#202124', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{crumbs}</div>
      <div style={{ fontSize: device === 'desktop' ? 20 : 18, lineHeight: 1.3, color: '#1a0dab', margin: '2px 0' }}>{shownTitle}</div>
      <div style={{ fontSize: 14, lineHeight: 1.58, color: '#4d5156' }}>{shownDesc || <em style={{ color: '#a8a29e' }}>Search engines will pick text from the page.</em>}</div>
    </div>
  )
}

function General() {
  const { doc, setDoc, setSeo, perms, site, siteContext, pageId } = useStudio()
  const data = usePuck((s) => s.appState.data) as unknown as LayoutData
  const dispatch = usePuck((s) => s.dispatch)
  const [snippetOpen, setSnippetOpen] = useState(false)
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop')
  const [secondary, setSecondary] = useState('')
  const [suggestions, setSuggestions] = useState<{ title: string; path: string; kind: string; reason: string }[] | null>(null)
  const [suggestError, setSuggestError] = useState('')
  const path = pagePath(doc.role, doc.slug)
  const fullTitle = composeTitle({ role: doc.role, title: doc.title, metaTitle: doc.seo.metaTitle, siteName: site.siteName, tagline: site.tagline })
  const desc = doc.seo.metaDescription || site.defaultDescription || ''
  const ro = !perms.editSeo

  async function suggest() {
    setSuggestError('')
    setSuggestions(null)
    const layout = migrateLayout(data, doc.role)
    const linked = extractContent(layout, { title: doc.title }).links.map((l) => l.href)
    try {
      const r = await pagesPost<{ suggestions: typeof suggestions }>('link-suggestions', { id: pageId, phrase: doc.seo.focusPhrase, secondary: doc.seo.secondaryPhrases ?? [], linked })
      setSuggestions(r.suggestions ?? [])
    } catch (e) {
      setSuggestError((e as Error).message)
    }
  }
  function insertLink(s: { title: string; path: string }) {
    dispatch({
      type: 'setData',
      data: (prev) => ({
        ...prev,
        content: [...(prev.content ?? []), { type: 'Link', props: { id: `Link-${crypto.randomUUID()}`, label: s.title, href: s.path, newTab: false, arrow: true } }],
      }),
    })
    setSuggestions((cur) => cur?.filter((x) => x.path !== s.path) ?? null)
  }

  return (
    <div>
      <div style={S.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>Search result preview</strong>
          <button type="button" style={S.btn} onClick={() => setSnippetOpen((o) => !o)} aria-expanded={snippetOpen}>
            {snippetOpen ? 'Done' : 'Edit Snippet'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, margin: '8px 0' }} role="tablist" aria-label="Preview device">
          {(['desktop', 'mobile'] as const).map((d) => (
            <button key={d} type="button" role="tab" aria-selected={device === d} style={S.chip(device === d)} onClick={() => setDevice(d)}>
              {d === 'desktop' ? 'Desktop' : 'Mobile'}
            </button>
          ))}
        </div>
        <Snippet device={device} title={fullTitle} url={`${site.origin}${path}`} description={desc} />
        {pageId ? (
          <AiAssist
            feature="seo_meta"
            label="SEO title, description & slug"
            input={{ collection: 'pages', id: pageId }}
            disabledReason={ro ? 'Your role cannot edit SEO for this page.' : null}
            hint="Uses the last saved draft of the page. Applied text goes into the fields below; save to keep it."
            getValue={(p) => (p === 'seo.metaTitle' ? doc.seo.metaTitle : p === 'seo.metaDescription' ? doc.seo.metaDescription : p === 'slug' ? doc.slug : undefined)}
            setValue={(p, v) => {
              if (p === 'slug') return setDoc({ slug: String(v ?? '') })
              setSnippetOpen(true)
              setSeo(p === 'seo.metaTitle' ? { metaTitle: String(v ?? '') } : { metaDescription: String(v ?? '') })
            }}
          />
        ) : null}
        {snippetOpen ? (
          <div style={{ marginTop: 10 }}>
            <label style={S.label}>
              SEO title
              <input style={S.input} value={doc.seo.metaTitle ?? ''} readOnly={ro} placeholder={doc.title} onChange={(e) => setSeo({ metaTitle: e.target.value })} />
            </label>
            <p style={S.hint}>Separate from the visible page heading. Shown as: “{fullTitle}”.</p>
            <Meter len={fullTitle.length} min={LIMITS.title.min} max={LIMITS.title.max} px={approxPx(fullTitle, 20)} maxPx={LIMITS.title.px} />
            <label style={S.label}>
              Permalink
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontSize: 12, color: '#78716c' }}>{site.origin.replace(/^https?:\/\//, '')}/</span>
                <input style={S.input} value={doc.role === 'home' ? '' : doc.role === 'blog' ? 'blog' : doc.role === 'contact' ? 'contact' : doc.slug} readOnly={!perms.editContent || ['home', 'blog', 'contact'].includes(doc.role)} onChange={(e) => setDoc({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '') })} />
              </div>
            </label>
            {['home', 'blog', 'contact'].includes(doc.role) ? <p style={S.hint}>This page type has a fixed address.</p> : <p style={S.hint}>Changing a published permalink adds a permanent redirect from the old address.</p>}
            <label style={S.label}>
              Meta description
              <textarea style={{ ...S.input, minHeight: 70 }} value={doc.seo.metaDescription ?? ''} readOnly={ro} onChange={(e) => setSeo({ metaDescription: e.target.value })} />
            </label>
            <Meter len={(doc.seo.metaDescription ?? '').length} min={LIMITS.description.min} max={LIMITS.description.max} />
          </div>
        ) : null}
      </div>

      <label style={S.label}>
        Focus phrase
        <input style={S.input} value={doc.seo.focusPhrase ?? ''} readOnly={ro} onChange={(e) => setSeo({ focusPhrase: e.target.value })} placeholder="e.g. handmade brass lamps" />
      </label>
      <p style={S.hint}>The main search phrase this page should answer. No keyword quotas: write naturally.</p>

      <div style={S.label}>Secondary phrases</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {(doc.seo.secondaryPhrases ?? []).map((p) => (
          <span key={p} style={S.tag}>
            {p}
            {!ro ? (
              <button type="button" aria-label={`Remove ${p}`} style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0, marginLeft: 4 }} onClick={() => setSeo({ secondaryPhrases: (doc.seo.secondaryPhrases ?? []).filter((x) => x !== p) })}>
                ×
              </button>
            ) : null}
          </span>
        ))}
      </div>
      {!ro ? (
        <form
          style={{ display: 'flex', gap: 4, marginTop: 4 }}
          onSubmit={(e) => {
            e.preventDefault()
            const v = secondary.trim()
            if (v && !(doc.seo.secondaryPhrases ?? []).includes(v)) setSeo({ secondaryPhrases: [...(doc.seo.secondaryPhrases ?? []), v].slice(0, 8) })
            setSecondary('')
          }}
        >
          <input style={S.input} value={secondary} onChange={(e) => setSecondary(e.target.value)} placeholder="Add a related phrase" />
          <button type="submit" style={S.btn}>
            Add
          </button>
        </form>
      ) : null}

      <label style={{ ...S.label, display: 'flex', gap: 6, alignItems: 'center' }}>
        <input type="checkbox" checked={Boolean(doc.seo.pillar)} disabled={ro} onChange={(e) => setSeo({ pillar: e.target.checked })} /> Pillar (cornerstone) page
      </label>
      <p style={S.hint}>Pillar pages get stricter internal-link checks and link suggestions.</p>

      <div style={S.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13 }}>Internal link suggestions</strong>
          <button type="button" style={S.btn} onClick={suggest} disabled={!doc.seo.focusPhrase && !(doc.seo.secondaryPhrases ?? []).length}>
            Find links
          </button>
        </div>
        {!doc.seo.focusPhrase && !(doc.seo.secondaryPhrases ?? []).length ? <p style={S.hint}>Add a focus phrase first.</p> : null}
        {siteContext?.inboundLinks != null ? <p style={S.hint}>{siteContext.inboundLinks} published page(s), post(s) or menu(s) link here.</p> : null}
        {suggestError ? <p style={S.error}>{suggestError}</p> : null}
        {suggestions && !suggestions.length ? <p style={S.hint}>No related published pages or posts found.</p> : null}
        <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
          {suggestions?.map((s) => (
            <li key={s.path} style={{ borderTop: '1px solid #f5f5f4', padding: '6px 0', fontSize: 12 }}>
              <strong>{s.title}</strong> <span style={{ color: '#78716c' }}>({s.kind}, {s.path})</span>
              <div style={{ color: '#78716c' }}>{s.reason}</div>
              {perms.editContent ? (
                <button type="button" style={{ ...S.btn, marginTop: 4 }} onClick={() => insertLink(s)}>
                  Insert link block
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function OutlineIdeas() {
  const { pageId } = useStudio()
  return pageId ? <AiAssist feature="page_outline" label="Page structure ideas" input={{ id: pageId }} hint="Read-only advice based on the last saved draft. Nothing on the page changes." /> : null
}

function Speed() {
  const { status, pageId } = useStudio()
  if (!status.live || !status.livePath) return <p style={S.hint}>Publish the page first: speed tests run against the public page, never drafts or previews.</p>
  return <PerformancePanel fixedPath={status.livePath} compact blockHref={(b) => `/studio/pages/${pageId}?block=${encodeURIComponent(b)}`} />
}

function Analytics() {
  const { status, pageId, doc } = useStudio()
  const [discovery, setDiscovery] = useState<{ enabled: boolean; blocked: string | null; last: { status: string; code: number | null; error: string | null; queuedAt: string; sentAt: string | null } | null } | null>(null)
  useEffect(() => {
    pagesGet<{ indexNow: typeof discovery }>('status', { id: pageId }).then((r) => setDiscovery(r.indexNow), () => {})
  }, [pageId, status.rev])
  return (
    <div>
      <div style={S.card}>
        <strong style={{ fontSize: 13 }}>Analytics for this page</strong>
        <PageAnalytics path={status.livePath ?? pagePath(doc.role, doc.slug)} published={status.live} />
      </div>
      <div style={S.card}>
        <strong style={{ fontSize: 13 }}>Discovery status</strong>
        <ul style={{ fontSize: 12, paddingLeft: 16, margin: '6px 0 0' }}>
          <li>Published: {status.live ? `yes, at ${status.livePath}` : 'no (draft only)'}</li>
          <li>
            IndexNow notification:{' '}
            {!discovery
              ? '…'
              : !discovery.enabled
                ? 'off (optional, switch on in SEO & indexing)'
                : discovery.blocked
                  ? `not sent: ${discovery.blocked}`
                  : discovery.last
                    ? `${discovery.last.status}${discovery.last.code ? ` (HTTP ${discovery.last.code})` : ''}${discovery.last.error ? `: ${discovery.last.error}` : ''} · ${new Date(discovery.last.sentAt ?? discovery.last.queuedAt).toLocaleString()}`
                    : 'nothing sent yet'}
          </li>
          <li>Indexed by search engines: unknown. An accepted notification is not proof of indexing; only Search Console can confirm it.</li>
        </ul>
      </div>
    </div>
  )
}

const STATUS_STYLE: Record<CheckStatus, [string, string]> = { pass: ['#e6f4ea', '#1e6b35'], warn: ['#fff4e0', '#8a5a00'], info: ['#eef2ff', '#3730a3'], na: ['#f5f5f4', '#57534e'] }

export function AnalysisList() {
  const analysis = useAnalysis()
  const getSelectorForId = usePuck((s) => s.getSelectorForId)
  const dispatch = usePuck((s) => s.dispatch)
  const [show, setShow] = useState<Record<CheckStatus, boolean>>({ warn: true, pass: false, info: true, na: false })
  const groups = Object.keys(GROUP_LABELS) as CheckGroup[]
  function select(blockId: string) {
    const sel = getSelectorForId(blockId)
    if (sel) dispatch({ type: 'setUi', ui: { itemSelector: sel } })
  }
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <div aria-label={`SEO readiness ${analysis.score} out of 100`} style={{ width: 52, height: 52, borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 700, background: analysis.level === 'good' ? '#e6f4ea' : analysis.level === 'ok' ? '#fff4e0' : '#fde8e8' }}>
          {analysis.score}
        </div>
        <p style={{ ...S.hint, margin: 0 }}>
          Score = weight of passed checks ÷ weight of checks that passed or need attention. Core checks (SEO title, description, unique title, single H1, broken links, single blog listing) count double; informational and not-applicable checks never count.
        </p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {(Object.keys(STATUS_LABELS) as CheckStatus[]).map((s) => (
          <button key={s} type="button" aria-pressed={show[s]} style={S.chip(show[s])} onClick={() => setShow((v) => ({ ...v, [s]: !v[s] }))}>
            {STATUS_LABELS[s]} ({analysis.counts[s]})
          </button>
        ))}
      </div>
      {groups.map((g) => {
        const checks = analysis.checks.filter((c) => c.group === g)
        const visible = checks.filter((c) => show[c.status])
        return (
          <details key={g} open={checks.some((c) => c.status === 'warn')} style={{ borderTop: '1px solid #e7e5e4', padding: '6px 0' }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              {GROUP_LABELS[g]}{' '}
              <span style={{ fontWeight: 400, fontSize: 11, color: '#57534e' }}>
                {checks.filter((c) => c.status === 'pass').length} passed · {checks.filter((c) => c.status === 'warn').length} need attention · {checks.filter((c) => c.status === 'info').length} info · {checks.filter((c) => c.status === 'na').length} n/a
              </span>
            </summary>
            <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
              {visible.map((c) => {
                const [bg, fg] = STATUS_STYLE[c.status]
                return (
                  <li key={c.id} style={{ padding: '6px 0', borderBottom: '1px solid #f5f5f4', fontSize: 12 }}>
                    <span style={{ background: bg, color: fg, borderRadius: 999, padding: '1px 6px', fontSize: 10, fontWeight: 700, marginRight: 6 }}>{STATUS_LABELS[c.status]}</span>
                    <strong>{c.title}</strong>
                    <div style={{ color: '#44403c', marginTop: 2 }}>{c.detail}</div>
                    {c.fix && c.status === 'warn' ? <div style={{ color: '#57534e', marginTop: 2 }}>Fix: {c.fix}</div> : null}
                    {c.blockId ? (
                      <button type="button" style={{ ...S.btn, marginTop: 4, fontSize: 11 }} onClick={() => select(c.blockId!)}>
                        Show the block
                      </button>
                    ) : null}
                  </li>
                )
              })}
              {!visible.length ? <li style={S.hint}>Nothing to show with the current filters.</li> : null}
            </ul>
          </details>
        )
      })}
      <p style={S.hint}>Only the page’s visible content is analysed: navigation, footer and form labels are excluded. Decorative images may have empty alt text. There are no keyword-density or word-count quotas.</p>
    </div>
  )
}

/** The SEO plugin panel (left rail). */
export function SeoPanel() {
  const [tab, setTab] = useState<Tab>('general')
  const [view, setView] = useState<'settings' | 'analysis'>('settings')
  return (
    <div style={{ padding: 12, fontSize: 13, color: '#1c1917' }}>
      <div style={{ display: 'flex', gap: 4, marginBottom: 10 }} role="tablist" aria-label="SEO view">
        <button type="button" role="tab" aria-selected={view === 'settings'} style={S.chip(view === 'settings')} onClick={() => setView('settings')}>
          SEO settings
        </button>
        <button type="button" role="tab" aria-selected={view === 'analysis'} style={S.chip(view === 'analysis')} onClick={() => setView('analysis')}>
          Analysis
        </button>
      </div>
      {view === 'analysis' ? (
        <AnalysisList />
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }} role="tablist" aria-label="SEO sections">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} style={S.chip(tab === k)} onClick={() => setTab(k)}>
                {l}
              </button>
            ))}
          </div>
          {tab === 'general' ? <General /> : tab === 'social' ? <SocialTab /> : tab === 'indexing' ? <IndexingTab /> : tab === 'schema' ? <SchemaTab /> : tab === 'speed' ? <Speed /> : <Analytics />}
          {tab === 'general' ? <OutlineIdeas /> : null}
        </>
      )}
    </div>
  )
}
