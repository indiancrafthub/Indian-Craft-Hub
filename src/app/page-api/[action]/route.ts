import { NextResponse } from 'next/server'
import type { Payload } from 'payload'

import { COOKIES, CSRF_HEADER, SITE_ORIGIN } from '@/auth/config'
import { readCookie } from '@/auth/request'
import type { StaffUser } from '@/auth/roles'
import { loadForm, toPublicForm } from '@/forms/load'
import { can } from '@/forms/permissions'
import { toCardData } from '@/lib/cards'
import { getPayloadClient, getPublishedPosts, getSiteSettings, SERVER_URL } from '@/lib/payload'
import type { Page } from '@/payload-types'
import { latestIndexNow, indexNowBlockedReason, loadIndexNowSettings } from '@/site-pages/indexnow'
import { cloneWithNewIds, formPlacements, isNode, type LayoutData, migrateLayout } from '@/site-pages/layout'
import { pagePermissions } from '@/site-pages/permissions'
import { pageState } from '@/site-pages/state'
import { pagePath, slugProblem } from '@/site-pages/paths'
import { renderedTags, resolveMeta } from '@/site-pages/metadata'
import { SOCIAL_GROUPS } from '@/site-pages/social'
import { audit } from '@/auth/audit'
import { pageResolvedMeta } from '@/site-pages/data'
import { significantWords } from '@/site-pages/seo'
import { hydrateSeoMedia } from '@/site-pages/seoMedia'
import { siteContext } from '@/site-pages/site'
import { STARTERS, type StarterKey, starterLayout } from '@/site-pages/starters'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE })
const fail = (error: string, status = 400, extra: Record<string, unknown> = {}) => json({ error, ...extra }, status)

async function staff(request: Request): Promise<{ user: StaffUser; payload: Payload } | null> {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: request.headers })
  const u = user as unknown as StaffUser | null
  return u && u.status === 'active' ? { user: u, payload } : null
}

const SEO_TEXT = ['metaTitle', 'metaDescription', 'keywords', 'focusPhrase', 'secondaryPhrases', 'pillar', 'ogTitle', 'ogDescription', 'ogType', 'ogSiteName', 'ogImage', 'ogImages', 'twitterCard', 'twitterTitle', 'twitterDescription', 'twitterImage', 'twitterImageAlt', 'breadcrumbTitle'] as const
const SCHEMA_KEYS = ['type', 'name', 'itemType', 'ratingValue', 'bestRating', 'worstRating', 'ratingCount', 'reviewCount', 'ratingsVisible', 'ratingSource'] as const
const mediaId = (v: unknown) => (v && typeof v === 'object' ? ((v as { id?: number }).id ?? null) : (v ?? null))
const SEO_INDEXING = ['canonicalUrl', 'robotsIndex', 'robotsFollow', 'inSitemap'] as const

const errorMessage = (e: unknown) => {
  const err = e as { message?: string; data?: { errors?: { message?: string; path?: string }[] } }
  const first = err.data?.errors?.[0]
  return first?.message ? `${first.path ? `${first.path}: ` : ''}${first.message}` : (err.message ?? 'Something went wrong.')
}
const errorStatus = (e: unknown) => {
  const s = (e as { status?: number }).status
  return typeof s === 'number' && s >= 400 && s < 600 ? s : 400
}

export async function GET(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const ctx = await staff(request)
  if (!ctx) return fail('Sign in again.', 401)
  const { user, payload } = ctx
  const perms = pagePermissions(user)
  const url = new URL(request.url)

  if (action === 'forms') {
    if (!perms.editContent && !can({ user }, 'embedForms')) return fail('Not allowed.', 403)
    const q = url.searchParams.get('q')?.trim()
    const { docs } = await payload.find({
      collection: 'forms',
      where: { and: [{ status: { in: ['published', 'paused', 'draft'] } }, ...(q ? [{ or: [{ name: { like: q } }, { slug: { like: q } }] }] : [])] },
      sort: 'name',
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })
    return json({
      forms: docs.map((f) => ({
        id: f.id,
        name: f.name,
        slug: f.slug,
        status: f.status,
        fields: (f.fields ?? []).filter((x) => !['heading', 'submit', 'hidden'].includes(String(x.type))).map((x) => ({ label: x.label, type: x.type, required: Boolean(x.required) })),
      })),
    })
  }

  if (action === 'form') {
    if (!perms.editContent && !perms.editSeo) return fail('Not allowed.', 403)
    const doc = await loadForm({ id: url.searchParams.get('id') ?? undefined })
    if (!doc) return json({ status: 'missing', form: null })
    return json({ status: doc.status, form: toPublicForm(doc) })
  }

  if (action === 'media') {
    const q = url.searchParams.get('q')?.trim()
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
    const res = await payload.find({ collection: 'media', where: q ? { or: [{ alt: { like: q } }, { filename: { like: q } }] } : undefined, sort: '-createdAt', limit: 30, page, depth: 0 })
    return json({
      media: res.docs.map((m) => ({ id: m.id, url: m.url, alt: m.alt, width: m.width, height: m.height, sizes: { card: m.sizes?.card ?? null, hero: m.sizes?.hero ?? null } })),
      hasNextPage: res.hasNextPage,
    })
  }

  if (action === 'posts') {
    const count = Math.min(12, Math.max(1, Number(url.searchParams.get('count')) || 3))
    const [settings, posts] = await Promise.all([getSiteSettings(), getPublishedPosts(1, count)])
    return json({ cards: posts.docs.map((p) => toCardData(p, { dateFormat: settings.dateFormat, timezone: settings.timezone })) })
  }

  if (action === 'templates') {
    const { docs } = await payload.find({ collection: 'page-templates', sort: '-updatedAt', limit: 100, depth: 0, overrideAccess: false, user: user as never })
    return json({ templates: docs.map((t) => ({ id: t.id, name: t.name, kind: t.kind, description: t.description, blocks: Array.isArray(t.content) ? t.content.length : 0 })), starters: STARTERS })
  }

  if (action === 'form-usage') {
    if (!can({ user }, 'manageForms') && !perms.editContent) return fail('Not allowed.', 403)
    const id = Number(url.searchParams.get('id'))
    if (!id) return fail('Missing form id.')
    const res = await payload.find({ collection: 'pages', where: { usedForms: { contains: id } }, draft: true, pagination: false, depth: 0, overrideAccess: true, trash: true })
    const out = []
    for (const p of res.docs) {
      const state = await pageState(payload, p.id, user).catch(() => null)
      out.push({
        id: p.id,
        title: p.title,
        path: p.path,
        live: state?.live ?? false,
        draftOnly: !state?.live,
        trashed: Boolean(p.deletedAt),
        blocks: formPlacements(migrateLayout(p.layout, p.role)).filter((b) => b.formId === id),
      })
    }
    return json({ pages: out })
  }

  if (action === 'form-issues') {
    // Pages (live or draft) that place a form which is paused, archived, still a draft or deleted.
    const res = await payload.find({ collection: 'pages', where: { usedForms: { exists: true } }, draft: true, pagination: false, depth: 0, overrideAccess: true })
    const forms = new Map<number, { name: string; status: string } | null>()
    const issues = []
    for (const p of res.docs) {
      for (const b of formPlacements(migrateLayout(p.layout, p.role))) {
        if (!b.formId) continue
        if (!forms.has(b.formId)) {
          const f = await payload.findByID({ collection: 'forms', id: b.formId, depth: 0, overrideAccess: true, disableErrors: true })
          forms.set(b.formId, f ? { name: f.name, status: String(f.status) } : null)
        }
        const f = forms.get(b.formId)
        if (!f || f.status !== 'published') {
          issues.push({ pageId: p.id, pageTitle: p.title, path: p.path, blockId: b.blockId, formId: b.formId, formName: f?.name ?? null, formStatus: f?.status ?? 'missing' })
        }
      }
    }
    return json({ issues })
  }

  if (action === 'status') {
    const id = url.searchParams.get('id')
    if (!id) return fail('Missing page id.')
    const state = await pageState(payload, id, user)
    const s = await loadIndexNowSettings()
    const blocked = indexNowBlockedReason()
    const indexNow = state.livePath ? await latestIndexNow(`${SERVER_URL}${state.livePath}`) : null
    return json({ state, indexNow: { enabled: s.enabled, blocked, last: indexNow } })
  }

  return fail('Unknown action.', 404)
}

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const csrfCookie = readCookie(request.headers, COOKIES.csrf)
  if (request.headers.get('origin') !== SITE_ORIGIN || !csrfCookie || request.headers.get(CSRF_HEADER) !== csrfCookie) {
    return fail('Security check failed. Reload the page and try again.', 403, { code: 'csrf' })
  }
  const ctx = await staff(request)
  if (!ctx) return fail('Your session has ended. Sign in again in another tab, then save.', 401, { code: 'auth' })
  const { user, payload } = ctx
  const perms = pagePermissions(user)
  if (!perms.open) return fail('Your role cannot edit pages.', 403)
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  const asUser = { user: user as never, overrideAccess: false as const }

  try {
    switch (action) {
      case 'save': {
        const id = Number(body.id)
        const mode = String(body.mode)
        if (!['autosave', 'draft', 'publish', 'unpublish'].includes(mode)) return fail('Unknown save mode.')
        if ((mode === 'publish' || mode === 'unpublish') && !perms.publish) return fail('Your role can save drafts but not publish.', 403)
        const current = await pageState(payload, id, user)
        if (current.deletedAt) return fail('This page is in the trash. Restore it first.', 409)
        // Conflict detection: the editor must have the latest revision, unless it chose to overwrite.
        if (Number(body.rev) !== current.rev && body.force !== true) {
          return fail(`This page was changed${current.lastEditor ? ` by ${current.lastEditor}` : ''} after you opened it.`, 409, { code: 'conflict', current })
        }
        if (mode === 'unpublish') {
          await payload.update({ collection: 'pages', id, data: { _status: 'draft' }, draft: false, ...asUser, context: { studio: true } })
          return json({ ok: true, state: await pageState(payload, id, user) })
        }
        const input = (body.page ?? {}) as Record<string, unknown>
        const seoIn = (input.seo ?? {}) as Record<string, unknown>
        const seo: Record<string, unknown> = {}
        if (perms.editSeo) for (const k of SEO_TEXT) if (k in seoIn) seo[k] = seoIn[k]
        if (perms.editIndexing) for (const k of SEO_INDEXING) if (k in seoIn) seo[k] = seoIn[k]
        if ('ogImage' in seo) seo.ogImage = mediaId(seo.ogImage)
        if ('twitterImage' in seo) seo.twitterImage = mediaId(seo.twitterImage)
        if (Array.isArray(seo.ogImages)) seo.ogImages = (seo.ogImages as { image?: unknown; alt?: string }[]).filter((r) => mediaId(r?.image)).slice(0, 4).map((r) => ({ image: mediaId(r.image), alt: typeof r.alt === 'string' ? r.alt.slice(0, 200) : null }))
        const data: Record<string, unknown> = { seo }
        const schemaIn = input.pageSchema as Record<string, unknown> | undefined
        if (perms.editSeo && schemaIn && typeof schemaIn === 'object') data.pageSchema = Object.fromEntries(SCHEMA_KEYS.filter((k) => k in schemaIn).map((k) => [k, schemaIn[k] === '' && k !== 'type' && k !== 'itemType' ? null : schemaIn[k]]))
        if (perms.editContent) {
          if (typeof input.title === 'string') data.title = input.title.trim().slice(0, 200)
          if (typeof input.slug === 'string') data.slug = input.slug
          if (typeof input.role === 'string') data.role = input.role
          if (input.layout && typeof input.layout === 'object') data.layout = migrateLayout(input.layout, String(input.role ?? 'standard'))
        }
        if (mode === 'publish') {
          // Only genuine publishing errors block: an empty title or an unusable permalink. Fields not
          // sent in this request keep their saved values.
          const saved = await payload.findByID({ collection: 'pages', id, draft: true, depth: 0, overrideAccess: true })
          const title = String(data.title ?? saved.title ?? '').trim()
          const role = String(data.role ?? saved.role ?? 'standard')
          if (!title) return fail('Give the page a title before publishing.')
          const problem = slugProblem(role, String(data.slug ?? saved.slug ?? ''))
          if (problem) return fail(problem)
        }
        await payload.update({
          collection: 'pages',
          id,
          data: { ...data, _status: mode === 'publish' ? 'published' : 'draft' },
          draft: mode !== 'publish',
          autosave: mode === 'autosave',
          depth: 0,
          ...asUser,
          context: { studio: true },
        })
        return json({ ok: true, state: await pageState(payload, id, user) })
      }

      case 'create': {
        if (!perms.editContent) return fail('Your role cannot create pages.', 403)
        const title = String(body.title ?? '').trim() || 'Untitled page'
        const role = String(body.role ?? 'standard')
        const starter = String(body.starter ?? 'blank') as StarterKey
        let layout: LayoutData
        if (body.templateId) {
          const t = await payload.findByID({ collection: 'page-templates', id: Number(body.templateId), depth: 0, ...asUser })
          const nodes = (Array.isArray(t.content) ? t.content : []).filter(isNode)
          layout = migrateLayout({ root: { props: (t.rootProps as object) ?? {} }, content: cloneWithNewIds(nodes) }, role)
        } else {
          const contact = role === 'contact' || starter === 'contact' ? await loadForm({ slug: 'contact' }) : null
          layout = starterLayout(role === 'home' || role === 'blog' ? role : starter, { contactFormId: contact?.id ?? null })
        }
        const doc = await payload.create({
          collection: 'pages',
          data: { title, role: role as Page['role'], slug: body.slug ? String(body.slug) : undefined, layout: layout as never, _status: 'draft' },
          draft: true,
          depth: 0,
          ...asUser,
          context: { studio: true },
        })
        return json({ ok: true, id: doc.id })
      }

      case 'duplicate': {
        if (!perms.editContent) return fail('Your role cannot create pages.', 403)
        const src = await payload.findByID({ collection: 'pages', id: Number(body.id), draft: true, depth: 0, ...asUser })
        const layout = migrateLayout(src.layout, 'standard')
        const doc = await payload.create({
          collection: 'pages',
          data: {
            title: `${src.title} (copy)`,
            role: 'standard',
            slug: `${src.slug || 'page'}-copy-${Math.random().toString(36).slice(2, 6)}`,
            layout: { ...layout, content: cloneWithNewIds(layout.content) } as never,
            seo: { ...src.seo, ogImage: (src.seo?.ogImage as number | null) ?? null, canonicalUrl: null },
            _status: 'draft',
          },
          draft: true,
          depth: 0,
          ...asUser,
          context: { studio: true },
        })
        return json({ ok: true, id: doc.id })
      }

      case 'trash':
      case 'restore': {
        if (!perms.trash) return fail('Your role cannot move pages to the trash.', 403)
        const id = Number(body.id)
        await payload.update({ collection: 'pages', id, data: { deletedAt: action === 'trash' ? new Date().toISOString() : null }, trash: true, depth: 0, ...asUser, context: { studio: true } })
        return json({ ok: true })
      }

      case 'versions': {
        const res = await payload.findVersions({ collection: 'pages', where: { parent: { equals: Number(body.id) } }, sort: '-updatedAt', limit: 40, depth: 0, ...asUser })
        const editors = new Map<number, string>()
        for (const v of res.docs) {
          const eid = v.version.lastEditor as number | null
          if (eid && !editors.has(eid)) {
            const u = await payload.findByID({ collection: 'users', id: eid, depth: 0, overrideAccess: true, disableErrors: true })
            editors.set(eid, (u as { name?: string } | null)?.name ?? 'Unknown')
          }
        }
        return json({
          versions: res.docs.map((v) => ({
            id: v.id,
            updatedAt: v.updatedAt,
            status: v.version._status,
            autosave: Boolean((v as { autosave?: boolean }).autosave),
            title: v.version.title,
            editor: v.version.lastEditor ? editors.get(v.version.lastEditor as number) : null,
          })),
        })
      }

      case 'version': {
        const v = await payload.findVersionByID({ collection: 'pages', id: String(body.versionId), depth: 0, ...asUser })
        if (String(v.parent) !== String(body.id) && Number((v.parent as { id?: number })?.id) !== Number(body.id)) return fail('That revision belongs to another page.')
        const d = v.version
        return json({ page: { title: d.title, slug: d.slug, role: d.role, layout: migrateLayout(d.layout, d.role), seo: await hydrateSeoMedia(payload, d.seo as Record<string, unknown>), pageSchema: (d as { pageSchema?: unknown }).pageSchema ?? {} }, updatedAt: v.updatedAt })
      }

      case 'meta-preview': {
        // Resolves metadata with the same server code that renders <head>. Pages may send the unsaved
        // Studio state; posts use the saved draft. Staff only; the user must be able to read the doc.
        const kind = body.kind === 'post' ? 'post' : 'page'
        const settings = await getSiteSettings()
        const site = settings.siteName ?? ''
        if (kind === 'post') {
          const post = await payload.findByID({ collection: 'posts', id: Number(body.id), draft: true, depth: 1, ...asUser, disableErrors: true })
          if (!post) return fail('Post not found.', 404)
          const seo = { ...(post.seo ?? {}), ...((body.seo as Record<string, unknown>) ?? {}) }
          const t = String(seo.metaTitle || post.title)
          const r = await resolveMeta({ kind: 'post', title: post.title, composedTitle: site ? `${t} | ${site}` : t, path: `/blog/${post.slug}`, seo, excerpt: post.excerpt, contentImage: typeof post.coverImage === 'object' ? (post.coverImage as never) : null })
          return json({ tags: renderedTags(r), robots: r.robots, social: r.social })
        }
        const input = (body.page ?? {}) as { title?: string; slug?: string; role?: string; seo?: Record<string, unknown> }
        const saved = await payload.findByID({ collection: 'pages', id: Number(body.id), draft: true, depth: 1, ...asUser, disableErrors: true })
        if (!saved) return fail('Page not found.', 404)
        const role = String(input.role ?? saved.role ?? 'standard')
        const page = { ...saved, title: String(input.title ?? saved.title), role, slug: String(input.slug ?? saved.slug ?? ''), path: pagePath(role, String(input.slug ?? saved.slug ?? '')), seo: { ...(input.seo ?? saved.seo ?? {}) } } as Page
        for (const k of ['ogImage', 'twitterImage'] as const) (page.seo as Record<string, unknown>)[k] = mediaId((page.seo as Record<string, unknown>)[k])
        const rows = (page.seo as Record<string, unknown>).ogImages
        if (Array.isArray(rows)) (page.seo as Record<string, unknown>).ogImages = rows.map((r: { image?: unknown; alt?: string }) => ({ image: mediaId(r.image), alt: r.alt }))
        const r = await pageResolvedMeta(page)
        return json({ tags: renderedTags(r), robots: r.robots, social: r.social })
      }

      case 'seo-reset':
      case 'seo-restore': {
        // Clears one SEO group back to inherited defaults (or restores the values a reset removed).
        // Saved as a draft with the user's own field permissions; recorded in the audit log.
        const collection = body.collection === 'pages' ? 'pages' : body.collection === 'posts' ? 'posts' : null
        if (!collection) return fail('Unknown collection.')
        const docId = Number(body.id)
        const doc = await payload.findByID({ collection, id: docId, draft: true, depth: 0, ...asUser, disableErrors: true })
        if (!doc) return fail('Not found.', 404)
        const current = { ...((doc.seo ?? {}) as Record<string, unknown>) }
        let next: Record<string, unknown>
        let previous: Record<string, unknown> = {}
        if (action === 'seo-reset') {
          const group = SOCIAL_GROUPS[String(body.group) as keyof typeof SOCIAL_GROUPS]
          if (!group) return fail('Unknown group.')
          next = { ...current }
          for (const k of group) {
            previous[k] = current[k] ?? null
            next[k] = Array.isArray(current[k]) ? [] : k === 'ogType' || k === 'twitterCard' ? '' : null
          }
        } else {
          const values = (body.values ?? {}) as Record<string, unknown>
          const allowed = new Set<string>(Object.values(SOCIAL_GROUPS).flat())
          next = { ...current }
          for (const [k, v] of Object.entries(values)) if (allowed.has(k)) next[k] = v
          previous = values
        }
        const rows = next.ogImages
        if (Array.isArray(rows)) next.ogImages = rows.map((r: { image?: unknown; alt?: string }) => ({ image: mediaId(r.image), alt: r.alt ?? null }))
        for (const k of ['ogImage', 'twitterImage']) if (k in next) next[k] = mediaId(next[k])
        await payload.update({ collection, id: docId, data: { seo: next } as never, draft: true, ...asUser, ...(collection === 'pages' ? { context: { studio: true } } : {}) })
        await audit({ event: 'seo.group_reset', outcome: 'success', actorId: user.id, details: { collection, id: docId, action, group: String(body.group ?? 'restore'), fields: Object.keys(previous).join(',') } })
        return json({ ok: true, previous })
      }

      case 'context': {
        const site = await siteContext(payload, { pageId: body.id ? Number(body.id) : null, path: String(body.path ?? '/') })
        return json({ site })
      }

      case 'link-suggestions': {
        const terms = significantWords(`${body.phrase ?? ''} ${(body.secondary as string[] | undefined)?.join(' ') ?? ''}`).slice(0, 8)
        const linked = new Set((body.linked as string[] | undefined) ?? [])
        if (!terms.length) return json({ suggestions: [] })
        const [pages, posts] = await Promise.all([
          payload.find({ collection: 'pages', where: { and: [{ _status: { equals: 'published' } }, { id: { not_equals: Number(body.id) || 0 } }] }, draft: false, pagination: false, depth: 0, overrideAccess: true, select: { title: true, path: true, seo: true } }),
          payload.find({ collection: 'posts', where: { _status: { equals: 'published' } }, draft: false, limit: 300, depth: 0, overrideAccess: true, select: { title: true, slug: true, excerpt: true, seo: true } }),
        ])
        const score = (text: string) => {
          const w = new Set(significantWords(text))
          return terms.filter((t) => w.has(t) || w.has(`${t}s`)).length
        }
        const cands = [
          ...pages.docs.map((p) => ({ title: p.title, path: p.path ?? '/', kind: 'Page', text: `${p.title} ${p.seo?.focusPhrase ?? ''} ${p.seo?.metaDescription ?? ''}` })),
          ...posts.docs.map((p) => ({ title: p.title, path: `/blog/${p.slug}`, kind: 'Post', text: `${p.title} ${p.excerpt ?? ''} ${p.seo?.metaDescription ?? ''}` })),
        ]
        const suggestions = cands
          .filter((c) => !linked.has(c.path))
          .map((c) => ({ ...c, score: score(c.text) }))
          .filter((c) => c.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map(({ title, path, kind, score: s }) => ({ title, path, kind, reason: `Shares ${s} key word${s > 1 ? 's' : ''} with your focus phrases` }))
        return json({ suggestions })
      }

      case 'save-template': {
        if (!perms.editContent) return fail('Your role cannot save templates.', 403)
        const content = (Array.isArray(body.content) ? body.content : []).filter(isNode)
        if (!content.length) return fail('Select a section (or use the full layout) to save.')
        const t = await payload.create({
          collection: 'page-templates',
          data: { name: String(body.name ?? '').trim().slice(0, 80) || 'Untitled template', kind: body.kind === 'layout' ? 'layout' : 'section', description: String(body.description ?? '').slice(0, 300), content: content as never, rootProps: (body.rootProps as never) ?? null },
          depth: 0,
          ...asUser,
        })
        return json({ ok: true, id: t.id })
      }

      case 'template': {
        const t = await payload.findByID({ collection: 'page-templates', id: Number(body.id), depth: 0, ...asUser })
        // Independent copy: fresh ids, nothing shared with the template.
        return json({ kind: t.kind, content: cloneWithNewIds((Array.isArray(t.content) ? t.content : []).filter(isNode)), rootProps: t.rootProps ?? null })
      }

      case 'delete-template': {
        if (!perms.editContent) return fail('Not allowed.', 403)
        await payload.delete({ collection: 'page-templates', id: Number(body.id), ...asUser })
        return json({ ok: true })
      }

      case 'menus': {
        const { docs } = await payload.find({ collection: 'menus', limit: 50, depth: 0, overrideAccess: true })
        return json({ canEdit: perms.editMenus, menus: docs.map((m) => ({ id: m.id, name: m.name, locations: m.locations ?? [], hasPage: JSON.stringify(m.items ?? []).includes(`"cmsPage":${Number(body.id)}`) })) })
      }

      case 'nav-add': {
        if (!perms.editMenus) return fail('Only an Owner or Admin can change menus.', 403)
        const menu = await payload.findByID({ collection: 'menus', id: Number(body.menuId), depth: 0, overrideAccess: true })
        const items = (menu.items ?? []) as Record<string, unknown>[]
        if (JSON.stringify(items).includes(`"cmsPage":${Number(body.id)}`)) return fail('This page is already in that menu.', 409)
        const label = String(body.label ?? '').trim().slice(0, 80)
        await payload.update({ collection: 'menus', id: menu.id, data: { items: [...items, { type: 'cmsPage', cmsPage: Number(body.id), label: label || undefined, newTab: false }] as never }, depth: 0, ...asUser })
        return json({ ok: true })
      }

      default:
        return fail('Unknown action.', 404)
    }
  } catch (e) {
    return fail(errorMessage(e), errorStatus(e))
  }
}
