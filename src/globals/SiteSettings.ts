import type { GlobalConfig } from 'payload'

import { anyone, isManager } from '../access'

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Site Settings',
  access: {
    read: anyone,
    update: isManager,
  },
  fields: [
    {
      type: 'collapsible',
      label: 'Brand',
      fields: [
        {
          name: 'siteName',
          label: 'Business name',
          type: 'text',
          required: true,
          maxLength: 80,
          admin: { description: 'Shown everywhere: website header and footer, sign-in screens, emails, authenticator apps.' },
        },
        {
          name: 'logo',
          type: 'upload',
          relationTo: 'media',
          admin: { description: 'Its colours become the site’s colour set (choose below). Saved as WebP automatically.' },
        },
        {
          name: 'colorMode',
          label: 'Colour set',
          type: 'radio',
          required: true,
          defaultValue: 'logo',
          options: [
            { label: 'Logo colours', value: 'logo' },
            { label: 'Default colours', value: 'default' },
          ],
          admin: {
            components: { Field: '/components/admin/ColorModeField#ColorModeField' },
          },
        },
        { name: 'tagline', type: 'text', maxLength: 140 },
      ],
    },
    {
      name: 'defaultMetaDescription',
      type: 'textarea',
      maxLength: 170,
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
