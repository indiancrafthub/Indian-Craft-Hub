import type { CollectionConfig } from 'payload'

import { anyone, isPublisher } from '../access'
import { slugField } from '../fields/slug'

export const Categories: CollectionConfig = {
  slug: 'categories',
  admin: {
    group: 'Content',
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug'],
  },
  access: {
    read: anyone,
    create: isPublisher,
    update: isPublisher,
    delete: isPublisher,
  },
  hooks: {
    // Menus with "Auto add categories" get every new category appended.
    afterChange: [
      async ({ doc, operation, req }) => {
        if (operation !== 'create') return doc
        const { docs } = await req.payload.find({ collection: 'menus', where: { autoAddCategories: { equals: true } }, limit: 50, depth: 0, req, overrideAccess: true })
        for (const m of docs) {
          await req.payload.update({
            collection: 'menus',
            id: m.id,
            data: { items: [...(m.items ?? []), { type: 'category', category: doc.id }] },
            req,
            overrideAccess: true,
            context: { menuLocationSync: true },
          })
        }
        return doc
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    slugField('name'),
    { name: 'description', type: 'textarea' },
  ],
}
