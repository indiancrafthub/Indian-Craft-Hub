import { APIError, type CollectionConfig } from 'payload'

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
        const postId = typeof doc.post === 'object' ? doc.post.id : doc.post
        const post = await req.payload.findByID({ collection: 'posts', id: postId, depth: 0, req })
        const seo = { ...(post.seo ?? {}) }
        if (doc.proposedMetaTitle) seo.metaTitle = doc.proposedMetaTitle
        if (doc.proposedMetaDescription) seo.metaDescription = doc.proposedMetaDescription
        if (doc.proposedNoindex === 'noindex') seo.noindex = true
        if (doc.proposedNoindex === 'index') seo.noindex = false
        if (doc.proposedCanonicalUrl !== undefined && doc.proposedCanonicalUrl !== null && doc.proposedCanonicalUrl !== '') {
          seo.canonicalUrl = doc.proposedCanonicalUrl
        }
        // Applied with the approving editor's own permissions (overrideAccess: false).
        await req.payload.update({ collection: 'posts', id: postId, data: { seo }, req, overrideAccess: false, user: req.user })
        return doc
      },
    ],
  },
  fields: [
    { name: 'post', type: 'relationship', relationTo: 'posts', required: true },
    { name: 'proposedMetaTitle', type: 'text', maxLength: 70 },
    { name: 'proposedMetaDescription', type: 'textarea', maxLength: 170 },
    {
      name: 'proposedNoindex',
      type: 'select',
      defaultValue: 'no_change',
      options: [
        { label: 'No change', value: 'no_change' },
        { label: 'Allow indexing', value: 'index' },
        { label: 'Noindex', value: 'noindex' },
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
