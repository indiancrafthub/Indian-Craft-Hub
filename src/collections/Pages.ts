import { APIError, type CollectionConfig, type FieldAccess, type PayloadRequest } from 'payload'

import { fieldPublisher, hasRole, isStaff, MANAGERS, PUBLISHERS, staffUser } from '../auth/roles'
import { auditIndexingChange, pageSchemaGroup, seoGroup } from '../fields/seo'
import { slugify } from '../fields/slug'
import { analysePage } from '../site-pages/analysis'
import { extractContent } from '../site-pages/extract'
import { queueIndexNow } from '../site-pages/indexnow'
import { formPlacements, type LayoutData, migrateLayout } from '../site-pages/layout'
import { PAGE_ROLES, pagePath, SINGLE_ROLES, slugProblem } from '../site-pages/paths'
import { upsertRedirect } from '../site-pages/redirects'
import { invalidate } from '../site-pages/revalidate'
import { LayoutError, sanitizeLayout } from '../site-pages/sanitize'
import { siteContext } from '../site-pages/site'

/** SEO Helpers may write titles, descriptions, focus phrases and social text; nothing else. */
const seoWriters: FieldAccess = ({ req }) => hasRole(req, ...PUBLISHERS, 'seo_helper')

const PREV_PATH = 'pagePreviousPublishedPath'

const isStudio = (req: PayloadRequest) => req.context?.studio === true || req.context?.seedPages === true

/**
 * Website pages: Home (/), Blog (/blog), Contact (/contact), About and custom pages such as
 * /our-story. Content is a visual-builder layout edited in the Page Studio (/studio/pages/:id);
 * this collection stores it with drafts, autosave, revisions and trash.
 *
 * Roles: Owner/Admin/Editor create, edit and publish. SEO Helpers edit SEO wording in drafts but
 * cannot publish or change indexing controls. Only Owner/Admin can add advanced HTML blocks.
 */
export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: 'Page', plural: 'Pages' },
  trash: true,
  admin: {
    useAsTitle: 'title',
    group: false,
    defaultColumns: ['title', 'path', '_status', 'lastEditor', 'updatedAt', 'seoScore', 'rowActions'],
    listSearchableFields: ['title', 'path', 'slug'],
    description: 'Website pages. Open a page in the visual builder to edit its layout, SEO and publishing.',
    preview: (doc) => (doc?.id ? `/preview/pages/${doc.id}` : null),
    components: {
      beforeListTable: ['/components/admin/pages/PagesAdmin#PagesListHeader', '/components/admin/pages/FormIssues#FormIssues'],
    },
  },
  access: {
    read: ({ req }) => (staffUser(req) ? true : { _status: { equals: 'published' } }),
    readVersions: isStaff,
    create: ({ req }) => hasRole(req, ...PUBLISHERS),
    update: ({ req }) => hasRole(req, ...PUBLISHERS, 'seo_helper'),
    delete: ({ req }) => hasRole(req, ...PUBLISHERS),
  },
  versions: {
    drafts: { autosave: { interval: 3000 } },
    maxPerDoc: 100,
  },
  hooks: {
    beforeValidate: [
      ({ data, originalDoc }) => {
        if (!data) return data
        const role = data.role ?? originalDoc?.role ?? 'standard'
        if (typeof data.slug === 'string') data.slug = slugify(data.slug)
        if (!data.slug && !originalDoc?.slug) data.slug = role !== 'standard' ? role : slugify(String(data.title ?? '')) || undefined
        return data
      },
    ],
    beforeChange: [
      async ({ data, req, originalDoc, operation }) => {
        const user = staffUser(req)
        if (user?.role === 'seo_helper') {
          if (operation === 'create') throw new APIError('SEO Helpers cannot create pages.', 403)
          if (data._status === 'published') throw new APIError('SEO Helpers save drafts; an editor publishes them.', 403)
        }

        const role = String(data.role ?? originalDoc?.role ?? 'standard')
        const slug = String(data.slug ?? originalDoc?.slug ?? '')
        const problem = slugProblem(role, slug)
        if (problem) throw new APIError(problem, 400)
        const path = pagePath(role, slug)
        data.path = path

        // One page per special role, and no two pages on one path (drafts included).
        const others = await req.payload.find({
          collection: 'pages',
          where: { and: [{ id: { not_equals: originalDoc?.id ?? 0 } }, { or: [{ path: { equals: path } }, ...(SINGLE_ROLES.includes(role as never) ? [{ role: { equals: role } }] : [])] }] },
          draft: true,
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (others.docs[0]) {
          const o = others.docs[0]
          throw new APIError(o.role === role && role !== 'standard' ? `"${o.title}" already has the ${role} role.` : `"${o.title}" already uses ${path}.`, 409)
        }

        // The layout only changes through the Page Studio (or the seed); other saves keep it, so an
        // admin form opened earlier can never overwrite newer builder work.
        const previous = originalDoc?.layout ? migrateLayout(originalDoc.layout, role) : null
        if (!isStudio(req) || user?.role === 'seo_helper') data.layout = previous ?? migrateLayout(null, role)
        else {
          try {
            data.layout = sanitizeLayout(migrateLayout(data.layout, role), { canEditHtml: hasRole(req, ...MANAGERS) || req.context?.seedPages === true, previous })
          } catch (e) {
            if (e instanceof LayoutError) throw new APIError(e.message, 403)
            throw e
          }
        }

        const layout = data.layout as LayoutData
        data.usedForms = [...new Set(formPlacements(layout).map((f) => f.formId))]
        data.editRev = Number(originalDoc?.editRev ?? 0) + 1
        if (user) data.lastEditor = user.id

        // SEO readiness for the list view (same analysis as the editor).
        try {
          const settings = await req.payload.findGlobal({ slug: 'site-settings', depth: 0, req })
          const seo = { ...(originalDoc?.seo ?? {}), ...(data.seo ?? {}) }
          const title = String(data.title ?? originalDoc?.title ?? '')
          const extracted = extractContent(layout, { title, siteName: settings.siteName ?? '', tagline: settings.tagline ?? '' })
          const site = await siteContext(req.payload, { pageId: originalDoc?.id, path })
          const result = analysePage({ role, title, slug, path, seo, siteName: settings.siteName ?? '', tagline: settings.tagline ?? '', extracted, site })
          data.seoScore = result.score
        } catch (e) {
          req.payload.logger.warn(`[pages] SEO score skipped: ${(e as Error).message}`)
        }

        if (data._status === 'published') {
          if (!data.publishedAt && !originalDoc?.publishedAt) data.publishedAt = new Date().toISOString()
          // Remember the live path so a change can redirect the old URL.
          if (operation === 'update' && originalDoc?.id) {
            const live = await req.payload.findByID({ collection: 'pages', id: originalDoc.id, draft: false, depth: 0, overrideAccess: true, disableErrors: true, req })
            if (live?._status === 'published' && live.path) req.context[PREV_PATH] = live.path
          }
        }
        return data
      },
    ],
    afterChange: [
      auditIndexingChange('pages'),
      async ({ doc, req, previousDoc }) => {
        const prev = req.context[PREV_PATH]
        delete req.context[PREV_PATH]
        if (doc._status === 'published' && typeof prev === 'string' && prev !== doc.path && !doc.deletedAt) {
          await upsertRedirect(req, prev, doc.path)
        }
        const paths = [doc.path, previousDoc?.path, typeof prev === 'string' ? prev : null]
        if (doc._status === 'published' || previousDoc?._status === 'published') invalidate(paths)
        // IndexNow (optional, off by default): published, moved and removed URLs.
        if (doc._status === 'published' && !doc.deletedAt) {
          await queueIndexNow(req, [doc.path, ...(typeof prev === 'string' && prev !== doc.path ? [prev] : [])], doc.seo?.robotsIndex === 'noindex' ? 'deleted' : 'updated')
        } else if (doc.deletedAt && previousDoc?._status === 'published') {
          await queueIndexNow(req, [doc.path], 'deleted')
        }
        return doc
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        invalidate([doc.path])
        if (doc._status === 'published') await queueIndexNow(req, [doc.path], 'deleted')
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true, access: { update: fieldPublisher }, hooks: { beforeDuplicate: [({ value }) => `${value ?? 'Page'} (copy)`] } },
    {
      name: 'openBuilder',
      type: 'ui',
      admin: { components: { Field: '/components/admin/pages/PagesAdmin#OpenBuilderField' } },
    },
    {
      name: 'role',
      label: 'Page role',
      type: 'select',
      defaultValue: 'standard',
      options: [...PAGE_ROLES],
      access: { update: fieldPublisher },
      index: true,
      admin: { position: 'sidebar', description: 'Home is served at /, Blog at /blog and Contact at /contact. Each role belongs to one page.' },
      hooks: { beforeDuplicate: [() => 'standard'] },
    },
    {
      name: 'slug',
      label: 'Permalink',
      type: 'text',
      index: true,
      access: { update: fieldPublisher },
      admin: { position: 'sidebar', description: 'The page address, e.g. "our-story" for /our-story. Changing it on a published page redirects the old address.' },
      hooks: { beforeDuplicate: [({ value }) => `${value || 'page'}-copy-${Math.random().toString(36).slice(2, 6)}`] },
    },
    { name: 'path', type: 'text', index: true, admin: { position: 'sidebar', readOnly: true, description: 'Public path (set from the role and permalink).' } },
    { name: 'layout', type: 'json', access: { update: fieldPublisher }, admin: { hidden: true } },
    {
      name: 'legacyContent',
      label: 'Original rich text',
      type: 'richText',
      admin: {
        condition: (data) => Boolean(data?.legacyContent),
        description: 'Content from before the visual builder. It is shown unchanged by the "Original rich text" block until you rebuild the page.',
      },
      access: { update: fieldPublisher },
    },
    seoGroup({ writers: seoWriters }),
    pageSchemaGroup(seoWriters),
    {
      name: 'seoScore',
      label: 'SEO readiness',
      type: 'number',
      admin: { position: 'sidebar', readOnly: true, components: { Cell: '/components/admin/pages/PagesAdmin#SeoScoreCell' }, description: 'Weighted share of applicable SEO checks that pass.' },
    },
    { name: 'lastEditor', label: 'Last editor', type: 'relationship', relationTo: 'users', admin: { position: 'sidebar', readOnly: true } },
    { name: 'publishedAt', type: 'date', admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'usedForms', type: 'relationship', relationTo: 'forms', hasMany: true, admin: { hidden: true } },
    { name: 'editRev', type: 'number', defaultValue: 0, admin: { hidden: true } },
    { name: 'rowActions', label: 'Actions', type: 'ui', admin: { components: { Cell: '/components/admin/pages/PagesAdmin#RowActionsCell', Field: '/components/admin/pages/PagesAdmin#Nothing' } } },
  ],
}
