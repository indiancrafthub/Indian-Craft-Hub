import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'

/**
 * Old URL → new URL. Rows are created automatically when a published post's slug changes
 * (see hooks/postSlugRedirect.ts) and can also be added by hand.
 */
export const Redirects: CollectionConfig = {
  slug: 'redirects',
  admin: {
    useAsTitle: 'from',
    defaultColumns: ['from', 'to', 'type'],
    description: 'Created automatically when a published post slug changes. Paths start with "/".',
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'from', type: 'text', required: true, unique: true, index: true },
    { name: 'to', type: 'text', required: true },
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: '308',
      options: [
        { label: 'Permanent (308)', value: '308' },
        { label: 'Permanent (301)', value: '301' },
      ],
    },
  ],
}
