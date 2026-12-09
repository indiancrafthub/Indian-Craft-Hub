import { APIError, type CollectionConfig, type FieldAccess } from 'payload'

import { fieldPublisher, hasRole, isStaff, ownAnd, PUBLISHERS, staffUser } from '../auth/roles'
import { slugField } from '../fields/slug'
import { capturePublishedSlug, createSlugRedirect } from '../hooks/postSlugRedirect'

const REVIEW_OPTIONS = [
  { label: 'Draft', value: 'draft' },
  { label: 'Submitted for review', value: 'in_review' },
  { label: 'Changes requested', value: 'changes_requested' },
  { label: 'Approved', value: 'approved' },
]

/** Authors may write SEO title/description on their drafts; only publishers touch indexing controls. */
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
    afterChange: [createSlugRedirect],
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
    {
      name: 'seo',
      label: 'SEO',
      type: 'group',
      fields: [
        {
          name: 'metaTitle',
          type: 'text',
          access: { create: contentWriters, update: contentWriters },
          admin: { description: 'Defaults to the post title.' },
        },
        {
          name: 'metaDescription',
          type: 'textarea',
          maxLength: 170,
          access: { create: contentWriters, update: contentWriters },
          admin: { description: 'Defaults to the excerpt. Aim for 120–160 characters.' },
        },
        {
          name: 'ogImage',
          type: 'upload',
          relationTo: 'media',
          access: { create: contentWriters, update: contentWriters },
          admin: { description: 'Social sharing image. Defaults to the cover image.' },
        },
        {
          name: 'noindex',
          type: 'checkbox',
          defaultValue: false,
          access: { create: fieldPublisher, update: fieldPublisher },
          admin: { description: 'Hide this post from search engines (also removes it from the sitemap). Editors only.' },
        },
        {
          name: 'canonicalUrl',
          type: 'text',
          access: { create: fieldPublisher, update: fieldPublisher },
          admin: { description: 'Optional canonical override: absolute URL or path starting with /. Editors only.' },
          validate: (value: unknown) => !value || /^(https?:\/\/[^\s]+|\/[^\s]*)$/.test(String(value)) || 'Use an absolute URL or a path starting with /.',
        },
      ],
    },
  ],
}
