import type { CollectionConfig } from 'payload'

import { hasRole, isStaff, PUBLISHERS, staffUser } from '../auth/roles'
import { isNode } from '../site-pages/layout'

/**
 * Saved sections and full layouts. Inserting one copies its blocks into the page with new ids:
 * an independent copy, so later changes to the template never alter pages that used it.
 */
export const PageTemplates: CollectionConfig = {
  slug: 'page-templates',
  labels: { singular: 'Page template', plural: 'Page templates' },
  admin: { useAsTitle: 'name', group: false, defaultColumns: ['name', 'kind', 'createdBy', 'updatedAt'], description: 'Saved from the Page Studio. Inserting a template creates an independent copy.' },
  access: {
    read: isStaff,
    create: ({ req }) => hasRole(req, ...PUBLISHERS),
    update: ({ req }) => hasRole(req, ...PUBLISHERS),
    delete: ({ req }) => hasRole(req, ...PUBLISHERS),
  },
  hooks: {
    beforeChange: [
      ({ data, req, operation }) => {
        const nodes = Array.isArray(data.content) ? data.content.filter(isNode) : []
        if (!nodes.length) throw new Error('A template needs at least one block.')
        data.content = nodes
        if (operation === 'create') data.createdBy = staffUser(req)?.id ?? null
        return data
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true, maxLength: 80 },
    { name: 'description', type: 'textarea', maxLength: 300 },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'section',
      options: [
        { label: 'Section', value: 'section' },
        { label: 'Full layout', value: 'layout' },
      ],
    },
    { name: 'content', type: 'json', required: true, admin: { description: 'Builder blocks (copied on insert).' } },
    { name: 'rootProps', type: 'json', admin: { hidden: true } },
    { name: 'createdBy', type: 'relationship', relationTo: 'users', admin: { readOnly: true, position: 'sidebar' } },
  ],
}
