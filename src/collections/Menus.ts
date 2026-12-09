import type { CollectionConfig, Field } from 'payload'

import { anyone } from '../access'
import { isManager } from '../auth/roles'
import { invalidateAll } from '../site-pages/revalidate'

/** Where a menu can appear on the site (WordPress "Menu locations"). */
export const MENU_LOCATIONS = [
  { label: 'Main Menu (header)', value: 'main' },
  { label: 'Mobile Side Menu', value: 'mobile' },
  { label: 'Footer Menu', value: 'footer' },
  { label: 'Footer Bottom (legal links)', value: 'legal' },
] as const
export type MenuLocation = (typeof MENU_LOCATIONS)[number]['value']

export const SITE_PAGES = [
  { label: 'Home', value: 'home' },
  { label: 'Blog (all posts)', value: 'blog' },
] as const

const ITEM_TYPES = [
  { label: 'Custom Link', value: 'custom' },
  { label: 'Page', value: 'cmsPage' },
  { label: 'Site page (Home / Blog)', value: 'page' },
  { label: 'Post', value: 'post' },
  { label: 'Category', value: 'category' },
]

const ROW_LABEL = '/components/admin/MenuItemLabel#MenuItemLabel'

/** One menu item. `depth` levels of sub items below it (WordPress-style nesting). */
function itemFields(depth: number): Field[] {
  const fields: Field[] = [
    {
      type: 'row',
      fields: [
        { name: 'type', label: 'Item type', type: 'select', required: true, defaultValue: 'custom', options: ITEM_TYPES, admin: { width: '30%' } },
        {
          name: 'label',
          label: 'Navigation Label',
          type: 'text',
          admin: { width: '70%', description: 'Text shown in the menu. Leave empty to use the page, post or category name.' },
          validate: (value: unknown, { siblingData }: { siblingData: Record<string, unknown> }) =>
            siblingData?.type === 'custom' && !String(value ?? '').trim() ? 'A custom link needs a navigation label.' : true,
        },
      ],
    },
    {
      name: 'url',
      label: 'URL',
      type: 'text',
      admin: { condition: (_, s) => s?.type === 'custom', placeholder: 'https:// or /path or #section' },
      validate: (value: unknown, { siblingData }: { siblingData: Record<string, unknown> }) => {
        if (siblingData?.type !== 'custom') return true
        const v = String(value ?? '').trim()
        if (!v) return 'Enter a URL.'
        if (/^(javascript|data|vbscript):/i.test(v)) return 'That kind of link is not allowed.'
        return /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(v) ? true : 'Start with https://, /, #, mailto: or tel:'
      },
    },
    { name: 'page', label: 'Page', type: 'select', options: [...SITE_PAGES], admin: { condition: (_, s) => s?.type === 'page' } },
    // A page from Pages: the link follows the page if its permalink changes.
    { name: 'cmsPage', label: 'Page', type: 'relationship', relationTo: 'pages', admin: { condition: (_, s) => s?.type === 'cmsPage' } },
    { name: 'post', label: 'Post', type: 'relationship', relationTo: 'posts', admin: { condition: (_, s) => s?.type === 'post' } },
    { name: 'category', label: 'Category', type: 'relationship', relationTo: 'categories', admin: { condition: (_, s) => s?.type === 'category' } },
    {
      type: 'collapsible',
      label: 'More options',
      admin: { initCollapsed: true },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'titleAttr', label: 'Title Attribute', type: 'text', admin: { width: '50%', description: 'Tooltip shown on hover.' } },
            { name: 'cssClasses', label: 'CSS Classes (optional)', type: 'text', admin: { width: '50%' } },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'rel', label: 'Link Relationship (XFN)', type: 'text', admin: { width: '50%', placeholder: 'nofollow, sponsored…' } },
            { name: 'newTab', label: 'Open link in a new tab', type: 'checkbox', defaultValue: false, admin: { width: '50%', style: { alignSelf: 'center' } } },
          ],
        },
        { name: 'description', label: 'Description', type: 'textarea', admin: { description: 'Shown under the link where the design supports it.' } },
      ],
    },
  ]
  if (depth > 0) {
    fields.push({
      // Each level needs its own field name (database table names).
      name: depth === 2 ? 'submenu' : 'nested',
      label: 'Sub items',
      labels: { singular: 'Sub item', plural: 'Sub items' },
      type: 'array',
      admin: { initCollapsed: true, components: { RowLabel: ROW_LABEL } },
      fields: itemFields(depth - 1),
    })
  }
  return fields
}

export const Menus: CollectionConfig = {
  slug: 'menus',
  labels: { singular: 'Menu', plural: 'Menus' },
  admin: {
    group: 'Appearance',
    useAsTitle: 'name',
    defaultColumns: ['name', 'locations', 'updatedAt'],
    description: 'Build menus from pages, posts, categories and custom links, drag to reorder, nest sub items, then choose where each menu appears.',
    components: { beforeListTable: ['/components/admin/MenuAdmin#MenuLocationsPanel'] },
  },
  access: { read: anyone, create: isManager, update: isManager, delete: isManager },
  hooks: {
    // A location holds one menu: giving it to this menu takes it away from the others.
    afterChange: [
      async ({ doc, req, context }) => {
        // Menus appear on every page.
        invalidateAll()
        if (context?.menuLocationSync) return doc
        const locs = (doc.locations ?? []) as string[]
        if (!locs.length) return doc
        const others = await req.payload.find({
          collection: 'menus',
          where: { and: [{ id: { not_equals: doc.id } }, { locations: { in: locs } }] },
          limit: 100,
          depth: 0,
          req,
          overrideAccess: true,
        })
        for (const m of others.docs) {
          await req.payload.update({
            collection: 'menus',
            id: m.id,
            data: { locations: ((m.locations ?? []) as string[]).filter((l) => !locs.includes(l)) as MenuLocation[] },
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
    { name: 'name', label: 'Menu Name', type: 'text', required: true },
    { name: 'addItems', type: 'ui', admin: { components: { Field: '/components/admin/MenuItemPicker#MenuItemPicker' } } },
    {
      name: 'items',
      label: 'Menu structure',
      labels: { singular: 'Menu item', plural: 'Menu items' },
      type: 'array',
      admin: {
        description: 'Drag the items into the order you prefer. Open an item to change its settings; add Sub items inside it for a dropdown.',
        components: { RowLabel: ROW_LABEL },
      },
      fields: itemFields(2),
    },
    {
      name: 'locations',
      label: 'Display location',
      type: 'select',
      hasMany: true,
      options: [...MENU_LOCATIONS],
      admin: { position: 'sidebar', description: 'A location shows one menu. Choosing it here removes it from any other menu.' },
    },
    {
      name: 'autoAddCategories',
      label: 'Auto add categories',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar', description: 'Automatically add new categories to this menu.' },
    },
  ],
}
