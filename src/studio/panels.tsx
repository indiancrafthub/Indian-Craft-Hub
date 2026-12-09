'use client'

import { createUsePuck } from '@puckeditor/core'
import { useCallback, useEffect, useState } from 'react'

import { HowToGet } from '@/components/admin/HowToGet'
import { pagesPost } from '@/components/admin/pages/api'
import { PAGE_ROLES } from '@/site-pages/paths'

import { useStudio } from './context'
import * as S from './styles'

const usePuck = createUsePuck()

type Template = { id: number; name: string; kind: 'section' | 'layout'; description?: string | null; blocks: number }

/** Templates: save the selected block or the whole layout; insert creates an independent copy. */
export function TemplatesPanel() {
  const { perms, markDirty } = useStudio()
  const dispatch = usePuck((s) => s.dispatch)
  const selected = usePuck((s) => s.selectedItem)
  const getPuck = usePuck((s) => s)
  const [list, setList] = useState<Template[] | null>(null)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'section' | 'layout'>('section')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const refresh = useCallback(() => {
    fetch('/page-api/templates', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => r.json())
      .then((r) => setList(r.templates ?? []), () => setList([]))
  }, [])
  useEffect(refresh, [refresh])

  async function save() {
    setErr('')
    setMsg('')
    const data = getPuck.appState.data
    const content = kind === 'layout' ? data.content : selected ? [selected] : []
    if (!content.length) return setErr(kind === 'layout' ? 'The page is empty.' : 'Select a block (for example a Section or Row) on the canvas first.')
    try {
      await pagesPost('save-template', { name, kind, content, rootProps: kind === 'layout' ? data.root?.props : null })
      setMsg(`Saved “${name || 'Untitled template'}”.`)
      setName('')
      refresh()
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  async function insert(t: Template) {
    setErr('')
    setMsg('')
    if (t.kind === 'layout' && getPuck.appState.data.content.length && !window.confirm('Replace the current layout with this template? You can undo this.')) return
    try {
      const r = await pagesPost<{ kind: string; content: unknown[]; rootProps: Record<string, unknown> | null }>('template', { id: t.id })
      dispatch({
        type: 'setData',
        data: (prev) =>
          t.kind === 'layout'
            ? { ...prev, root: { ...prev.root, props: { ...(prev.root?.props ?? {}), ...(r.rootProps ?? {}) } }, content: r.content as never }
            : { ...prev, content: [...prev.content, ...(r.content as never[])] },
      })
      markDirty()
      setMsg(`Inserted a copy of “${t.name}”. Editing it here does not change the template, and editing the template later does not change this page.`)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  async function remove(t: Template) {
    if (!window.confirm(`Delete the template “${t.name}”? Pages that used it keep their copies.`)) return
    await pagesPost('delete-template', { id: t.id }).then(refresh, (e) => setErr((e as Error).message))
  }

  return (
    <div style={{ padding: 12, fontSize: 13 }}>
      <p style={S.hint}>Inserting a template creates an independent copy: later changes to the template do not affect this page.</p>
      {perms.editContent ? (
        <div style={S.card}>
          <strong style={{ fontSize: 13 }}>Save as template</strong>
          <div style={{ display: 'flex', gap: 4, margin: '6px 0' }}>
            <button type="button" style={S.chip(kind === 'section')} onClick={() => setKind('section')} aria-pressed={kind === 'section'}>
              Selected block
            </button>
            <button type="button" style={S.chip(kind === 'layout')} onClick={() => setKind('layout')} aria-pressed={kind === 'layout'}>
              Whole layout
            </button>
          </div>
          {kind === 'section' ? <p style={S.hint}>{selected ? `Selected: ${selected.type}` : 'Nothing selected.'}</p> : null}
          <input style={S.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name" aria-label="Template name" />
          <button type="button" style={{ ...S.primary, marginTop: 6 }} onClick={save}>
            Save template
          </button>
        </div>
      ) : null}
      {msg ? <p role="status" style={{ ...S.hint, color: '#2f7a43' }}>{msg}</p> : null}
      {err ? <p role="alert" style={S.error}>{err}</p> : null}
      <strong style={{ fontSize: 13 }}>Saved templates</strong>
      {list === null ? <p style={S.hint}>Loading…</p> : null}
      {list && !list.length ? <p style={S.hint}>No templates yet.</p> : null}
      <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
        {list?.map((t) => (
          <li key={t.id} style={{ ...S.card, margin: '6px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
              <span>
                <strong>{t.name}</strong> <span style={S.tag}>{t.kind === 'layout' ? 'Layout' : 'Section'}</span>
              </span>
              <span style={{ fontSize: 11, color: S.C.muted }}>{t.blocks} block(s)</span>
            </div>
            {t.description ? <p style={S.hint}>{t.description}</p> : null}
            {perms.editContent ? (
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button type="button" style={S.btn} onClick={() => insert(t)}>
                  {t.kind === 'layout' ? 'Use layout' : 'Insert copy'}
                </button>
                <button type="button" style={{ ...S.btn, color: '#9b1c1c' }} onClick={() => remove(t)}>
                  Delete
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

type Version = { id: string; updatedAt: string; status: string; autosave: boolean; title: string; editor?: string | null }
type Menu = { id: number; name: string; locations: string[]; hasPage: boolean }

/** Page settings: title, type, permalink, layout options, revisions, navigation, trash. */
export function PagePanel() {
  const { doc, setDoc, perms, pageId, status, loadRevision, markDirty } = useStudio()
  const root = usePuck((s) => s.appState.data.root?.props ?? {}) as { titleDisplay?: string; breadcrumbs?: boolean }
  const dispatch = usePuck((s) => s.dispatch)
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [menus, setMenus] = useState<{ canEdit: boolean; menus: Menu[] } | null>(null)
  const [navLabel, setNavLabel] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const ro = !perms.editContent

  const setRoot = (patch: Record<string, unknown>) => {
    dispatch({ type: 'setData', data: (prev) => ({ ...prev, root: { ...prev.root, props: { ...(prev.root?.props ?? {}), ...patch } } }) })
    markDirty()
  }

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setErr('')
    setMsg('')
    try {
      await fn()
      setMsg(ok)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  return (
    <div style={{ padding: 12, fontSize: 13 }}>
      <label style={S.label}>
        Page title (visible heading)
        <input style={S.input} value={doc.title} readOnly={ro} onChange={(e) => setDoc({ title: e.target.value })} />
      </label>
      <label style={S.label}>
        Page type
        <select style={S.input} value={doc.role} disabled={ro} onChange={(e) => setDoc({ role: e.target.value })}>
          {PAGE_ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <p style={S.hint}>Home is always “/”, Blog “/blog” and Contact “/contact”. Only one page of each of those types can exist.</p>
      {!['home', 'blog', 'contact'].includes(doc.role) ? (
        <label style={S.label}>
          Permalink
          <input style={S.input} value={doc.slug} readOnly={ro} onChange={(e) => setDoc({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '') })} />
        </label>
      ) : null}
      {!['home', 'blog', 'contact'].includes(doc.role) ? (
        <div style={{ marginTop: -4 }}>
          <HowToGet topic="slug" compact />
        </div>
      ) : null}

      <label style={S.label}>
        Main heading (H1)
        <select style={S.input} value={root.titleDisplay ?? 'template'} disabled={ro} onChange={(e) => setRoot({ titleDisplay: e.target.value })}>
          <option value="template">Page title at the top (template H1)</option>
          <option value="block">A Heading or Hero block on the page provides the H1</option>
        </select>
      </label>
      <p style={S.hint}>There is one H1 per page. Extra H1 blocks are shown as H2 automatically.</p>
      <label style={{ ...S.label, display: 'flex', gap: 6, alignItems: 'center' }}>
        <input type="checkbox" checked={root.breadcrumbs !== false} disabled={ro} onChange={(e) => setRoot({ breadcrumbs: e.target.checked })} /> Show breadcrumbs
      </label>

      <div style={S.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Revisions</strong>
          <button type="button" style={S.btn} onClick={() => pagesPost<{ versions: Version[] }>('versions', { id: pageId }).then((r) => setVersions(r.versions), (e) => setErr((e as Error).message))}>
            {versions ? 'Refresh' : 'Show'}
          </button>
        </div>
        {versions ? (
          <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0', maxHeight: 240, overflow: 'auto' }}>
            {versions.map((v) => (
              <li key={v.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, padding: '4px 0', borderTop: '1px solid #f5f5f4', fontSize: 12 }}>
                <span>
                  {new Date(v.updatedAt).toLocaleString()} · {v.status === 'published' ? 'Published' : v.autosave ? 'Autosave' : 'Draft'}
                  {v.editor ? ` · ${v.editor}` : ''}
                </span>
                {perms.editContent ? (
                  <button type="button" style={S.btn} onClick={() => run(() => loadRevision(v.id), 'Revision loaded into the editor. Save Draft or Publish to keep it.')}>
                    Restore
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p style={S.hint}>Every save and publish keeps a revision (up to 100).</p>
        )}
      </div>

      <div style={S.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong>Add to navigation</strong>
          <button type="button" style={S.btn} onClick={() => pagesPost<typeof menus>('menus', { id: pageId }).then(setMenus, (e) => setErr((e as Error).message))}>
            {menus ? 'Refresh' : 'Show menus'}
          </button>
        </div>
        {!status.live ? <p style={S.hint}>Menus show only published pages; publish this page for the link to appear.</p> : null}
        {menus && !menus.canEdit ? <p style={S.hint}>Only an Owner or Admin can change menus.</p> : null}
        {menus ? (
          <>
            {menus.canEdit ? <input style={{ ...S.input, marginTop: 6 }} value={navLabel} onChange={(e) => setNavLabel(e.target.value)} placeholder={`Link text (default: ${doc.title})`} aria-label="Menu link text" /> : null}
            <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0' }}>
              {menus.menus.map((m) => (
                <li key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, padding: '4px 0', fontSize: 12 }}>
                  <span>
                    {m.name} {m.locations.length ? <span style={{ color: S.C.muted }}>({m.locations.join(', ')})</span> : null}
                  </span>
                  {m.hasPage ? (
                    <span style={S.tag}>Added</span>
                  ) : menus.canEdit ? (
                    <button type="button" style={S.btn} onClick={() => run(async () => { await pagesPost('nav-add', { id: pageId, menuId: m.id, label: navLabel }); setMenus({ ...menus, menus: menus.menus.map((x) => (x.id === m.id ? { ...x, hasPage: true } : x)) }) }, `Added to ${m.name}.`)}>
                      Add
                    </button>
                  ) : null}
                </li>
              ))}
              {!menus.menus.length ? <li style={S.hint}>No menus yet. Create one in Appearance → Menus.</li> : null}
            </ul>
          </>
        ) : null}
      </div>

      {perms.trash ? (
        <div style={S.card}>
          <strong>More</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            <button type="button" style={S.btn} onClick={() => run(async () => { const r = await pagesPost<{ id: number }>('duplicate', { id: pageId }); window.open(`/studio/pages/${r.id}`, '_blank') }, 'Duplicated as a draft (opened in a new tab).')}>
              Duplicate as draft
            </button>
            {status.live && perms.publish ? (
              <button type="button" style={S.btn} onClick={() => window.confirm('Unpublish? The page goes offline and becomes a draft.') && run(() => pagesPost('save', { id: pageId, mode: 'unpublish', rev: status.rev }).then(() => window.location.reload()), 'Unpublished.')}>
                Unpublish
              </button>
            ) : null}
            <button type="button" style={{ ...S.btn, color: '#9b1c1c' }} onClick={() => window.confirm('Move this page to the trash? It goes offline; you can restore it from Pages → Trash.') && run(async () => { await pagesPost('trash', { id: pageId }); window.location.href = '/admin/collections/pages' }, 'Moved to trash.')}>
              Move to trash
            </button>
          </div>
        </div>
      ) : null}
      {msg ? <p role="status" style={{ ...S.hint, color: '#2f7a43' }}>{msg}</p> : null}
      {err ? <p role="alert" style={S.error}>{err}</p> : null}
    </div>
  )
}
