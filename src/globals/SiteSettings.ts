import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '../access'

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Site Settings',
  access: {
    read: anyone,
    update: authenticated,
  },
  fields: [
    { name: 'siteName', type: 'text', required: true, defaultValue: 'Indian Craft Hub' },
    {
      name: 'tagline',
      type: 'text',
      defaultValue: 'Stories of the hands, homes and histories behind India’s crafts',
    },
    {
      name: 'defaultMetaDescription',
      type: 'textarea',
      maxLength: 170,
      defaultValue:
        'Indian Craft Hub explores India’s living craft traditions: textiles, pottery, block printing, metalwork and the artisans who keep them alive.',
    },
    {
      name: 'listingMode',
      label: 'Listing mode',
      type: 'radio',
      required: true,
      defaultValue: 'pagination',
      options: [
        { label: 'Numbered pagination', value: 'pagination' },
        { label: 'Load more button', value: 'load-more' },
      ],
      admin: {
        description:
          'How /blog and category pages list posts. Both modes use real ?page=N links, so they work without JavaScript and for search engines. Takes effect immediately.',
      },
    },
    {
      name: 'postsPerPage',
      type: 'number',
      required: true,
      defaultValue: 6,
      min: 1,
      max: 48,
    },
  ],
}
