import type { CollectionConfig } from 'payload'

import { anyone, isPublisher } from '../access'
import { hasRole, PUBLISHERS } from '../auth/roles'

export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read: anyone,
    create: ({ req }) => hasRole(req, ...PUBLISHERS, 'author'),
    update: isPublisher,
    delete: isPublisher,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
      admin: { description: 'Describe the image for screen readers and search engines.' },
    },
  ],
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/*'],
    imageSizes: [
      { name: 'card', width: 640, height: 400, position: 'centre' },
      { name: 'hero', width: 1600, height: undefined },
    ],
    adminThumbnail: 'card',
  },
}
