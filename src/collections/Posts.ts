import { APIError, type CollectionConfig, type FieldAccess } from 'payload'

import { fieldPublisher, hasRole, isStaff, ownAnd, PUBLISHERS, staffUser } from '../auth/roles'
import { auditIndexingChange, pageSchemaGroup, seoGroup } from '../fields/seo'
import { slugField } from '../fields/slug'
import { capturePublishedSlug, createSlugRedirect } from '../hooks/postSlugRedirect'
import { invalidateAll } from '../site-pages/revalidate'

const REVIEW_OPTIONS = [
  { label: 'Draft', value: 'draft' },
  { label: 'Submitted for review', value: 'in_review' },
  { label: 'Changes requested', value: 'changes_requested' },
  { label: 'Approved', value: 'approved' },
]

/** Authors may write SEO title/description on their drafts; only publishers touch indexing controls. */
const postSeoWriters: FieldAccess = ({ req }) => hasRole(req, ...PUBLISHERS, 'author', 'seo_helper')
const contentWriters: FieldAccess = ({ req }) => hasRole(req, ...PUBLISHERS, 'author')

/**
 * Roles:
 *  - Owner / Admin / Editor: create, edit and publish any post.
 *  - Author: create posts, edit/delete only their own unpublished drafts, submit for review; can't publish.
 *  - SEO Helper: read everything; changes go through SEO suggestions (no direct post edits).
 *  - Visitors: published posts only.
 */
export const Posts: CollectionConfig = {
  slug: 'posts',
  admin: {
    group: 'Content',
    useAsTitle: 'title',
    defaultColumns: ['title', 'category', '_status', 'reviewStatus', 'author', 'updatedAt'],
    description: 'Blog posts. Authors: save drafts and set "Submitted for review". Editors publish.',
  },
  defaultSort: '-publishedAt',
  access: {
    read: ({ req }) => (staffUser(req) ? true : { _status: { equals: 'published' } }),
    readVersions: isStaff,
    create: ({ req }) => hasRole(req, ...PUBLISHERS, 'author'),
    update: ({ req }) => {
      const u = staffUser(req)
      if (!u) return false
      if (PUBLISHERS.includes(u.role)) return true
      if (u.role === 'author') return ownAnd('author', u.id, { _status: { not_equals: 'published' } })
      return false
    },
    delete: ({ req }) => {
      const u = staffUser(req)
      if (!u) return false
      if (PUBLISHERS.includes(u.role)) return true
      if (u.role === 'author') return ownAnd('author', u.id, { _status: { not_equals: 'published' } })
      return false
    },
  },
  versions: {
    drafts: true,
    maxPerDoc: 50,
  },
  hooks: {
    beforeChange: [
      ({ data, req }) => {
        const u = staffUser(req)
        if (u?.role === 'author') {
          // Server-side enforcement, whatever the UI or API sends.
          if (data._status === 'published') {
            throw new APIError('Authors cannot publish. Set the review status to "Submitted for review" and an editor will publish it.', 403)
          }
          data.author = u.id
          if (data.reviewStatus && !['draft', 'in_review'].includes(data.reviewStatus)) {
            throw new APIError('Authors can only mark a post as Draft or Submitted for review.', 403)
          }
        }
        return data
      },
      capturePublishedSlug,
      ({ data }) => {
        if (data?._status === 'published' && !data.publishedAt) data.publishedAt = new Date().toISOString()
        return data
      },
    ],
    afterChange: [
      auditIndexingChange('posts'),
      createSlugRedirect,
      // "Latest posts" blocks on cached pages: refresh when a post goes live, changes or is unpublished.
      ({ doc, previousDoc }) => {
        if (doc._status === 'published' || previousDoc?._status === 'published') invalidateAll()
        return doc
      },
    ],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'excerpt',
      type: 'textarea',
      maxLength: 300,
      admin: { description: 'Short summary shown on listing cards (max 300 characters).' },
    },
    { name: 'content', type: 'richText', required: true },
    { name: 'coverImage', type: 'upload', relationTo: 'media' },
    slugField('title'),
    { name: 'slugHelp', type: 'ui', admin: { position: 'sidebar', components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'slug' } } } } },
    {
      name: 'reviewStatus',
      type: 'select',
      defaultValue: 'draft',
      options: REVIEW_OPTIONS,
      admin: { position: 'sidebar' },
    },
    {
      name: 'publishedAt',
      type: 'date',
      index: true,
      access: { update: fieldPublisher },
      admin: {
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime' },
        description: 'Set automatically on first publish.',
      },
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'categories',
      index: true,
      admin: { position: 'sidebar' },
    },
    { name: 'tags', type: 'text', hasMany: true, admin: { position: 'sidebar' } },
    {
      name: 'author',
      type: 'relationship',
      relationTo: 'users',
      access: { update: fieldPublisher },
      admin: { position: 'sidebar' },
      defaultValue: ({ user }: { user?: { id?: number | string } | null }) => user?.id,
    },
    { name: 'aiTools', type: 'ui', admin: { components: { Field: { path: '/components/admin/ai/DocAi#DocAi', clientProps: { features: ['seo_meta', 'post_excerpt'] } } } } },
    seoGroup({ writers: postSeoWriters, legacyNoindex: true }),
    pageSchemaGroup(postSeoWriters),
    { name: 'speed', type: 'ui', admin: { components: { Field: '/components/admin/analytics/DocSpeed#DocSpeed' } } },
  ],
}
