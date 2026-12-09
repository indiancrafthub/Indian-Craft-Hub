import type { CollectionConfig } from 'payload'

import { anyone, isPublisher } from '../access'
import { hasRole, PUBLISHERS } from '../auth/roles'
import { extractPalette } from '../lib/extractPalette'

/** Every raster upload (JPEG, PNG, GIF, AVIF, TIFF, WebP…) is stored as WebP; so are all generated sizes. */
const WEBP = { format: 'webp' as const, options: { quality: 82, effort: 4 } }

export const Media: CollectionConfig = {
  slug: 'media',
  admin: { group: 'Content' },
  access: {
    read: anyone,
    create: ({ req }) => hasRole(req, ...PUBLISHERS, 'author'),
    update: isPublisher,
    delete: isPublisher,
  },
  hooks: {
    beforeChange: [
      // Remember each image's main colours, so a logo can theme the whole site.
      // The palette is always computed here, never taken from the request.
      async ({ data, req, operation, originalDoc }) => {
        const file = req.file
        if (file?.data && file.mimetype?.startsWith('image/')) {
          try {
            data.palette = await extractPalette(file.data)
          } catch {
            data.palette = null
          }
        } else {
          data.palette = operation === 'update' ? (originalDoc?.palette ?? null) : null
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'aiAlt', type: 'ui', admin: { components: { Field: { path: '/components/admin/ai/DocAi#DocAi', clientProps: { features: ['media_alt'] } } } } },
    {
      name: 'alt',
      type: 'text',
      required: true,
      admin: { description: 'Describe the image for screen readers and search engines.' },
    },
    {
      name: 'palette',
      type: 'json',
      admin: { hidden: true, readOnly: true },
    },
  ],
  upload: {
    staticDir: 'media',
    mimeTypes: ['image/*'],
    // Very large originals are scaled down before being saved as WebP.
    resizeOptions: { width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true },
    formatOptions: WEBP,
    imageSizes: [
      { name: 'card', width: 640, height: 400, position: 'centre', formatOptions: WEBP },
      { name: 'hero', width: 1600, height: undefined, formatOptions: WEBP },
      { name: 'logo', width: 512, height: 512, fit: 'inside', withoutEnlargement: true, formatOptions: WEBP },
    ],
    adminThumbnail: 'card',
  },
}
