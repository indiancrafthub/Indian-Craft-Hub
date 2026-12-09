'use client'

import { ActionBar, createUsePuck, type Data, Puck, useGetPuck } from '@puckeditor/core'
import { ArrowDown, ArrowUp, ExternalLink, Eye, FileCog, LayoutTemplate, Monitor, Redo2, Search, Smartphone, Tablet, Undo2 } from 'lucide-react'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

import { buildConfig } from '@/builder/config'
import { buildMeta } from '@/builder/meta'
import { ApiError, pagesPost } from '@/components/admin/pages/api'
import type { SiteContext } from '@/site-pages/analysis'
import { type LayoutData, migrateLayout } from '@/site-pages/layout'
import { pagePath } from '@/site-pages/paths'
import type { PagePermissions } from '@/site-pages/permissions'
import type { PageSchemaFields, PageSeo } from '@/site-pages/seo'

import { editorAdapters } from './adapters'
import { type DocFields, type PageStatus, type SiteInfo, StudioContext, type StudioCtx, useStudio } from './context'
import { PagePanel, TemplatesPanel } from './panels'
import { SeoPanel, useAnalysis } from './SeoPanel'
import * as S from './styles'

type SaveState = { kind: 'saved' | 'dirty' | 'saving' | 'error' | 'conflict'; at?: Date; message?: string; mode?: string; current?: PageStatus }

export type StudioProps = {
  pageId: number
  doc: DocFields
  layout: LayoutData
  status: PageStatus
  perms: PagePermissions
  site: SiteInfo
  focusBlock?: string | null
}

const VIEWPORTS = [
  { width: 1280, label: 'Desktop', icon: 'Monitor' as const },
  { width: 768, label: 'Tablet', icon: 'Tablet' as const },
  { width: 375, label: 'Mobile', icon: 'Smartphone' as const },
]

type Actions = {
  save: (mode: 'draft' | 'publish' | 'autosave', force?: boolean) => Promise<void>
  saveState: SaveState
  preview: () => Promise<void>
}

const ActionsContext = createContext<Actions | null>(null)
const usePuck = createUsePuck()

/* ---------------- header ---------------- */

function SaveStatus({ state, status }: { state: SaveState; status: PageStatus }) {
  const text =
    state.kind === 'saving'
      ? state.mode === 'publish'
        ? 'Publishing…'
        : 'Saving…'
      : state.kind === 'dirty'
        ? 'Unsaved changes'
        : state.kind === 'error'
          ? `Not saved: ${state.message}`
          : state.kind === 'conflict'
            ? 'Conflict: newer changes exist'
            : state.at
              ? `Saved ${state.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${state.mode === 'autosave' ? ' (autosave)' : ''}`
              : 'All changes saved'
  const live = status.live ? (status.hasUnpublishedChanges || state.kind === 'dirty' ? 'Live · draft has unpublished changes' : 'Live · up to date') : 'Draft · not published'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', fontSize: 11, lineHeight: 1.3, minWidth: 150 }}>
      <span style={{ fontWeight: 600, color: status.live ? (status.hasUnpublishedChanges || state.kind === 'dirty' ? '#8a5a00' : '#1e6b35') : '#3730a3' }}>{live}</span>
      <span role="status" aria-live="polite" style={{ color: state.kind === 'error' || state.kind === 'conflict' ? '#9b1c1c' : S.C.muted }}>
        {text}
      </span>
    </div>
  )
}

function Header() {
  const { doc, setDoc, perms, status, pageId } = useStudio()
  const actions = useContext(ActionsContext)!
  const analysis = useAnalysis()
  const history = usePuck((s) => s.history)
  const dispatch = usePuck((s) => s.dispatch)
  const current = usePuck((s) => s.appState.ui.viewports.current.width)
  const setViewport = (w: number) => dispatch({ type: 'setUi', ui: (prev) => ({ viewports: { ...prev.viewports, current: { width: w, height: 'auto' } } }) })
  const iconBtn = (active = false): React.CSSProperties => ({ ...S.btn, padding: '4px 6px', display: 'inline-flex', alignItems: 'center', background: active ? S.C.goldLight : '#fff' })
  return (
    <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: `1px solid ${S.C.line}`, background: S.C.ivory, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', gridArea: 'header', flexWrap: 'wrap' }}>
      <a href="/admin/collections/pages" style={{ fontSize: 12, color: S.C.charcoal, textDecoration: 'none' }} title="Back to All Pages">
        ← Pages
      </a>
      <input
        aria-label="Page title"
        value={doc.title}
        readOnly={!perms.editContent}
        onChange={(e) => setDoc({ title: e.target.value })}
        style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 18, border: '1px solid transparent', borderRadius: 6, padding: '2px 6px', background: 'transparent', minWidth: 160, maxWidth: 320, color: S.C.charcoal }}
      />
      <span style={{ fontSize: 11, color: S.C.muted }}>{pagePath(doc.role, doc.slug)}</span>
      <SaveStatus state={actions.saveState} status={status} />
      <div style={{ display: 'flex', gap: 4 }} aria-label="History">
        <button type="button" style={iconBtn()} title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!history.hasPast} onClick={() => history.back()}>
          <Undo2 size={15} />
        </button>
        <button type="button" style={iconBtn()} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!history.hasFuture} onClick={() => history.forward()}>
          <Redo2 size={15} />
        </button>
      </div>
      <div style={{ display: 'flex', gap: 4 }} role="group" aria-label="Preview size">
        {[
          [1280, Monitor, 'Desktop'],
          [768, Tablet, 'Tablet'],
          [375, Smartphone, 'Mobile'],
        ].map(([w, Icon, label]) => {
          const I = Icon as typeof Monitor
          return (
            <button key={label as string} type="button" style={iconBtn(current === w)} aria-pressed={current === w} title={`${label} preview`} aria-label={`${label} preview`} onClick={() => setViewport(w as number)}>
              <I size={15} />
            </button>
          )
        })}
      </div>
      <span title="SEO readiness (applicable checks only)" style={{ ...S.tag, background: analysis.level === 'good' ? '#e6f4ea' : analysis.level === 'ok' ? '#fff4e0' : '#fde8e8', color: '#1c1917' }}>
        SEO {analysis.score}
      </span>
      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
        <button type="button" style={{ ...S.btn, display: 'inline-flex', gap: 4, alignItems: 'center' }} onClick={() => actions.preview()} title="Save and open a private preview of the draft">
          <Eye size={14} /> Preview
        </button>
        {status.live && status.livePath ? (
          <a href={status.livePath} target="_blank" rel="noopener" style={{ ...S.btn, display: 'inline-flex', gap: 4, alignItems: 'center', textDecoration: 'none' }}>
            <ExternalLink size={14} /> View live
          </a>
        ) : null}
        <button type="button" style={S.btn} disabled={actions.saveState.kind === 'saving' || (!perms.editContent && !perms.editSeo)} onClick={() => actions.save('draft')}>
          Save Draft
        </button>
        {perms.publish ? (
          <button type="button" style={S.gold} disabled={actions.saveState.kind === 'saving'} onClick={() => actions.save('publish')}>
            {status.live ? 'Update' : 'Publish'}
          </button>
        ) : (
          <span style={S.hint}>Your role cannot publish.</span>
        )}
      </div>
      <span hidden>{pageId}</span>
    </header>
  )
}

/* ---------------- action bar: keyboard move controls ---------------- */

function useMove() {
  const getPuck = useGetPuck()
  return useCallback(
    (dir: -1 | 1) => {
      const { selectedItem, getSelectorForId, dispatch, appState } = getPuck()
      if (!selectedItem) return
      const sel = getSelectorForId(selectedItem.props.id as string)
      if (!sel) return
      const zone = sel.zone
      const size = zone === 'root:default-zone' ? appState.data.content.length : (((appState as unknown as { indexes?: { zones?: Record<string, { contentIds: string[] }> } }).indexes?.zones?.[zone]?.contentIds.length ?? Infinity) as number)
      const dest = sel.index + dir
      if (dest < 0 || dest >= size) return
      dispatch({ type: 'reorder', sourceIndex: sel.index, destinationIndex: dest, destinationZone: zone })
      dispatch({ type: 'setUi', ui: { itemSelector: { index: dest, zone } } })
    },
    [getPuck],
  )
}

function MoveActions() {
  const move = useMove()
  return (
    <>
      <ActionBar.Action label="Move up (Alt+↑)" onClick={(e) => { e.stopPropagation(); move(-1) }}>
        <ArrowUp size={14} />
      </ActionBar.Action>
      <ActionBar.Action label="Move down (Alt+↓)" onClick={(e) => { e.stopPropagation(); move(1) }}>
        <ArrowDown size={14} />
      </ActionBar.Action>
    </>
  )
}

/** Alt+↑ / Alt+↓ move the selected block, in the editor chrome and inside the canvas iframe. */
function KeyboardMove({ doc }: { doc?: Document }) {
  const move = useMove()
  useEffect(() => {
    const targets: (Document | Window)[] = [window, ...(doc ? [doc] : [])]
    const onKey = (e: Event) => {
      const k = e as KeyboardEvent
      if (!k.altKey || (k.key !== 'ArrowUp' && k.key !== 'ArrowDown')) return
      const t = k.target as HTMLElement | null
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
      k.preventDefault()
      move(k.key === 'ArrowUp' ? -1 : 1)
    }
    targets.forEach((t) => t.addEventListener('keydown', onKey))
    return () => targets.forEach((t) => t.removeEventListener('keydown', onKey))
  }, [doc, move])
  return null
}

/** Gives the outer Studio access to Puck's API (restore revisions, deep links). */
function Bridge({ onReady }: { onReady: (get: ReturnType<typeof useGetPuck>) => void }) {
  const getPuck = useGetPuck()
  useEffect(() => onReady(getPuck), [getPuck, onReady])
  return null
}

/* ---------------- the studio ---------------- */

export function Studio(props: StudioProps) {
  const { pageId, perms, site } = props
  const [doc, setDocState] = useState<DocFields>(props.doc)
  const [status, setStatus] = useState<PageStatus>(props.status)
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'saved' })
  const [siteContext, setSiteContext] = useState<SiteContext | null>(null)
  const [data, setData] = useState<LayoutData>(props.layout)
  const initialData = useMemo(() => props.layout as unknown as Data, [props.layout])
  const dataRef = useRef<LayoutData>(props.layout)
  const docRef = useRef(doc)
  const statusRef = useRef(status)
  const dirtyRef = useRef(false)
  const savingRef = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const puckRef = useRef<ReturnType<typeof useGetPuck> | null>(null)
  const firstChange = useRef(true)
  docRef.current = doc
  statusRef.current = status

  const canSave = perms.editContent || perms.editSeo

  const save = useCallback(
    async (mode: 'draft' | 'publish' | 'autosave', force = false) => {
      if (!canSave || savingRef.current) return
      if (timer.current) clearTimeout(timer.current)
      savingRef.current = true
      setSaveState({ kind: 'saving', mode })
      const d = docRef.current
      try {
        const r = await pagesPost<{ state: PageStatus }>('save', {
          id: pageId,
          mode,
          rev: statusRef.current.rev,
          force,
          page: { title: d.title, slug: d.slug, role: d.role, seo: d.seo, pageSchema: d.schema, layout: dataRef.current },
        })
        dirtyRef.current = false
        setStatus(r.state)
        statusRef.current = r.state
        setSaveState({ kind: 'saved', at: new Date(), mode })
        if (mode === 'publish') pagesPost<{ site: SiteContext }>('context', { id: pageId, path: pagePath(d.role, d.slug) }).then((x) => setSiteContext(x.site), () => {})
      } catch (e) {
        const err = e as ApiError
        if (err.status === 409 && err.data?.code === 'conflict') setSaveState({ kind: 'conflict', message: err.message, current: err.data.current as PageStatus })
        else setSaveState({ kind: 'error', message: err.message, mode })
      } finally {
        savingRef.current = false
      }
    },
    [canSave, pageId],
  )

  const markDirty = useCallback(() => {
    dirtyRef.current = true
    setSaveState((s) => (s.kind === 'conflict' ? s : { kind: 'dirty' }))
    if (timer.current) clearTimeout(timer.current)
    // Autosave a few seconds after the last change (never publishes).
    timer.current = setTimeout(() => {
      if (dirtyRef.current) void save('autosave')
    }, 4000)
  }, [save])

  const setDoc = useCallback(
    (patch: Partial<DocFields>) => {
      setDocState((d) => ({ ...d, ...patch }))
      markDirty()
    },
    [markDirty],
  )
  const setSeo = useCallback(
    (patch: Partial<PageSeo>) => {
      setDocState((d) => ({ ...d, seo: { ...d.seo, ...patch } }))
      markDirty()
    },
    [markDirty],
  )

  const setSchema = useCallback(
    (patch: Partial<PageSchemaFields>) => {
      setDocState((d) => ({ ...d, schema: { ...d.schema, ...patch } }))
      markDirty()
    },
    [markDirty],
  )

  const preview = useCallback(async () => {
    const w = window.open('about:blank', '_blank')
    if (dirtyRef.current) await save('autosave')
    if (w) w.location.href = `/preview/pages/${pageId}`
  }, [pageId, save])

  const loadRevision = useCallback(
    async (versionId: string) => {
      const r = await pagesPost<{ page: { title: string; slug: string; role: string; layout: LayoutData; seo: PageSeo; pageSchema: PageSchemaFields } }>('version', { id: pageId, versionId })
      setDocState((d) => ({ ...d, title: r.page.title, slug: r.page.slug ?? '', role: r.page.role ?? d.role, seo: r.page.seo, schema: r.page.pageSchema ?? {} }))
      puckRef.current?.().dispatch({ type: 'setData', data: r.page.layout as unknown as Data })
      markDirty()
    },
    [pageId, markDirty],
  )

  const actions = useMemo(() => ({ save, saveState, preview }), [save, saveState, preview])

  useEffect(() => {
    pagesPost<{ site: SiteContext }>('context', { id: pageId, path: pagePath(props.doc.role, props.doc.slug) }).then((r) => setSiteContext(r.site), () => {})
  }, [pageId, props.doc.role, props.doc.slug])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // Ctrl/Cmd+S saves a draft.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save('draft')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  const onReady = useCallback(
    (get: ReturnType<typeof useGetPuck>) => {
      puckRef.current = get
      if (props.focusBlock) {
        setTimeout(() => {
          const sel = get().getSelectorForId(props.focusBlock!)
          if (sel) get().dispatch({ type: 'setUi', ui: { itemSelector: sel } })
        }, 300)
      }
    },
    [props.focusBlock],
  )

  const config = useMemo(() => buildConfig(editorAdapters({ role: doc.role, canHtml: perms.editHtml })), [doc.role, perms.editHtml])
  const metadata = useMemo(
    () => buildMeta(migrateLayout(data, doc.role), { editing: true, role: doc.role, pageTitle: doc.title, sourcePath: pagePath(doc.role, doc.slug), siteName: site.siteName, tagline: site.tagline }),
    [data, doc.role, doc.title, doc.slug, site.siteName, site.tagline],
  )

  const ctx: StudioCtx = { pageId, doc, setDoc, setSeo, setSchema, perms, site, status, siteContext, path: pagePath(doc.role, doc.slug), markDirty, loadRevision }

  const plugins = useMemo(
    () => [
      { name: 'seo', label: 'SEO', icon: <Search size={18} />, render: () => <SeoPanel /> },
      { name: 'templates', label: 'Templates', icon: <LayoutTemplate size={18} />, render: () => <TemplatesPanel /> },
      { name: 'page', label: 'Page', icon: <FileCog size={18} />, render: () => <PagePanel /> },
    ],
    [],
  )

  const conflict = saveState.kind === 'conflict' ? saveState : null

  return (
    <StudioContext.Provider value={ctx}>
     <ActionsContext.Provider value={actions}>
      {status.deletedAt ? (
        <div role="alert" style={{ background: '#fde8e8', color: '#7f1d1d', padding: '8px 12px', fontSize: 13 }}>
          This page is in the trash and offline. Restore it from Pages → Trash to edit it.
        </div>
      ) : null}
      {conflict ? (
        <div role="alert" style={{ background: '#fff4e0', color: '#6b4a00', padding: '8px 12px', fontSize: 13, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>{conflict.message}</strong>
          <span>Your changes are still here and have not been saved.</span>
          <button type="button" style={S.btn} onClick={() => { dirtyRef.current = false; window.location.reload() }}>
            Load the latest version (discard mine)
          </button>
          <button
            type="button"
            style={S.btn}
            onClick={() => {
              if (window.confirm('Overwrite the newer changes with your version? Their version stays in Revisions.')) {
                if (conflict.current) statusRef.current = conflict.current
                void save('draft', true)
              }
            }}
          >
            Keep mine (overwrite)
          </button>
        </div>
      ) : null}
      <Puck
        config={config}
        data={initialData}
        metadata={metadata as unknown as Record<string, unknown>}
        plugins={plugins}
        viewports={VIEWPORTS}
        iframe={{ enabled: true, waitForStyles: true }}
        permissions={perms.editContent ? {} : { drag: false, duplicate: false, delete: false, insert: false, edit: false }}
        height="100vh"
        onChange={(d) => {
          dataRef.current = d as unknown as LayoutData
          setData(d as unknown as LayoutData)
          // Puck emits once on load (resolveData); only real edits make the page dirty.
          if (firstChange.current) {
            firstChange.current = false
            if (JSON.stringify(d.content) === JSON.stringify(props.layout.content)) return
          }
          if (perms.editContent) markDirty()
        }}
        onPublish={() => void save('publish')}
        overrides={{
          header: () => (
            <>
              <Header />
              <Bridge onReady={onReady} />
              <KeyboardMove />
            </>
          ),
          actionBar: ({ label, children, parentAction, dragHandle }: { label?: string; children: ReactNode; parentAction: ReactNode; dragHandle?: ReactNode }) => (
            <ActionBar label={label}>
              <ActionBar.Group>
                {dragHandle}
                {parentAction}
                {label ? <ActionBar.Label label={label} /> : null}
              </ActionBar.Group>
              <ActionBar.Group>
                {perms.editContent ? <MoveActions /> : null}
                {children}
              </ActionBar.Group>
            </ActionBar>
          ),
          iframe: ({ children, document }: { children: ReactNode; document?: Document }) => (
            <>
              {children}
              <KeyboardMove doc={document} />
            </>
          ),
        }}
      />
     </ActionsContext.Provider>
    </StudioContext.Provider>
  )
}
