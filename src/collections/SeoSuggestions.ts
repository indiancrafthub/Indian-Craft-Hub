import { APIError, type CollectionConfig } from 'payload'

import { audit } from '../auth/audit'
import { fieldPublisher, hasRole, isStaff, ownAnd, PUBLISHERS, staffUser } from '../auth/roles'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const reviewedNow = (originalDoc: any, siblingData: any) =>
  Boolean(siblingData?.status && siblingData.status !== 'pending' && siblingData.status !== (originalDoc?.status ?? 'pending'))

/**
 * SEO Helpers propose metadata changes here; an Editor, Admin or Owner approves them, and only then
 * are they applied to the live post. SEO Helpers can never change a post's noindex or canonical directly.
 */
export const SeoSuggestions: CollectionConfig = {
  slug: 'seo-suggestions',
  labels: { singular: 'SEO suggestion', plural: 'SEO suggestions' },
  admin: {
    group: 'SEO',
    useAsTitle: 'post',
    defaultColumns: ['post', 'status', 'suggestedBy', 'createdAt'],
    description: 'Proposed SEO changes. Editors approve to apply them to the post.',
  },
  access: {
    read: isStaff,
    create: ({ req }) => hasRole(req, ...PUBLISHERS, 'seo_helper'),
    update: ({ req }) => {
      const u = staffUser(req)
      if (!u) return false
      if (PUBLISHERS.includes(u.role)) return true
      if (u.role === 'seo_helper') return ownAnd('suggestedBy', u.id, { status: { equals: 'pending' } })
      return false
    },
    delete: ({ req }) => {
      const u = staffUser(req)
      if (!u) return false
      if (PUBLISHERS.includes(u.role)) return true
      if (u.role === 'seo_helper') return ownAnd('suggestedBy', u.id, { status: { equals: 'pending' } })
      return false
    },
  },
  hooks: {
    beforeChange: [
      ({ data, originalDoc, req, operation }) => {
        // Every suggestion starts pending, whatever the client sent; review happens as a separate update.
        if (operation === 'create') {
          if (Boolean(data.post) === Boolean(data.page)) throw new APIError('Choose exactly one post or page for the suggestion.', 400)
          data.status = 'pending'
          return data
        }
        const u = staffUser(req)
        const from = originalDoc?.status ?? 'pending'
        if (data.status && data.status !== from) {
          if (!u || !PUBLISHERS.includes(u.role)) throw new APIError('Only editors can approve or reject SEO suggestions.', 403)
          if (from !== 'pending') throw new APIError('This suggestion has already been reviewed.', 400)
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req, operation }) => {
        if (doc.status !== 'approved' || (operation === 'update' && previousDoc?.status === 'approved')) return doc
        const collection = doc.page ? 'pages' : 'posts'
        const ref = doc.page ?? doc.post
        const targetId = typeof ref === 'object' ? ref.id : ref
        const target = await req.payload.findByID({ collection, id: targetId, depth: 0, draft: true, req })
        const before = { ...(target.seo ?? {}) } as Record<string, unknown>
        const seo = { ...before }
        if (doc.proposedMetaTitle) seo.metaTitle = doc.proposedMetaTitle
        if (doc.proposedMetaDescription) seo.metaDescription = doc.proposedMetaDescription
        if (doc.proposedNoindex === 'noindex' || doc.proposedNoindex === 'index' || doc.proposedNoindex === 'inherit') {
          seo.robotsIndex = doc.proposedNoindex
          if (collection === 'posts') seo.noindex = doc.proposedNoindex === 'noindex'
        }
        if (doc.proposedFollow && doc.proposedFollow !== 'no_change') seo.robotsFollow = doc.proposedFollow
        if (doc.proposedCanonicalUrl !== undefined && doc.proposedCanonicalUrl !== null && doc.proposedCanonicalUrl !== '') {
          seo.canonicalUrl = doc.proposedCanonicalUrl
        }
        // Applied with the approving editor's own permissions (overrideAccess: false).
        await req.payload.update({ collection, id: targetId, data: { seo } as never, req, overrideAccess: false, user: req.user, ...(collection === 'pages' ? { draft: true, context: { studio: true } } : {}) })
        const changed = Object.keys(seo).filter((k) => JSON.stringify(seo[k]) !== JSON.stringify(before[k]))
        await audit({ event: 'seo.suggestion_applied', outcome: 'success', actorId: staffUser(req)?.id, details: { collection, id: Number(targetId), suggestion: Number(doc.id), changed: changed.join(','), from: JSON.stringify(Object.fromEntries(changed.map((k) => [k, before[k] ?? null]))), to: JSON.stringify(Object.fromEntries(changed.map((k) => [k, seo[k] ?? null]))) } })
        return doc
      },
    ],
  },
  fields: [
    { name: 'post', type: 'relationship', relationTo: 'posts', admin: { condition: (d) => !d?.page } },
    { name: 'page', type: 'relationship', relationTo: 'pages', admin: { condition: (d) => !d?.post } },
    { name: 'proposedMetaTitle', type: 'text', maxLength: 70 },
    { name: 'proposedMetaDescription', type: 'textarea', maxLength: 170 },
    {
      name: 'proposedNoindex',
      type: 'select',
      defaultValue: 'no_change',
      options: [
        { label: 'No change', value: 'no_change' },
        { label: 'Inherit site default', value: 'inherit' },
        { label: 'Index', value: 'index' },
        { label: 'Noindex', value: 'noindex' },
      ],
    },
    {
      name: 'proposedFollow',
      type: 'select',
      defaultValue: 'no_change',
      options: [
        { label: 'No change', value: 'no_change' },
        { label: 'Inherit site default', value: 'inherit' },
        { label: 'Follow', value: 'follow' },
        { label: 'Nofollow', value: 'nofollow' },
      ],
    },
    {
      name: 'proposedCanonicalUrl',
      type: 'text',
      admin: { description: 'Absolute URL (https://…) or a path starting with /.' },
      validate: (value: unknown) => !value || /^(https?:\/\/[^\s]+|\/[^\s]*)$/.test(String(value)) || 'Use an absolute URL or a path starting with /.',
    },
    { name: 'note', type: 'textarea' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending review', value: 'pending' },
        { label: 'Approved (applied)', value: 'approved' },
        { label: 'Rejected', value: 'rejected' },
      ],
      access: { update: fieldPublisher },
      admin: { position: 'sidebar' },
      // New suggestions always start pending, whoever creates them.
      hooks: { beforeChange: [({ operation, value }) => (operation === 'create' ? 'pending' : value)] },
    },
    // System fields: always computed on the server, whatever the client sends.
    {
      name: 'suggestedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: { position: 'sidebar', readOnly: true },
      hooks: { beforeChange: [({ operation, req, originalDoc }) => (operation === 'create' ? staffUser(req)?.id : originalDoc?.suggestedBy)] },
    },
    {
      name: 'reviewedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: { position: 'sidebar', readOnly: true },
      hooks: { beforeChange: [({ req, originalDoc, siblingData }) => (reviewedNow(originalDoc, siblingData) ? staffUser(req)?.id : originalDoc?.reviewedBy)] },
    },
    {
      name: 'reviewedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true },
      hooks: { beforeChange: [({ originalDoc, siblingData }) => (reviewedNow(originalDoc, siblingData) ? new Date().toISOString() : originalDoc?.reviewedAt)] },
    },
  ],
}
