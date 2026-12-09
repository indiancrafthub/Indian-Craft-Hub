import { randomBytes } from 'node:crypto'

import type { GlobalConfig } from 'payload'

import { fieldManager, isManager, isStaff } from '../auth/roles'
import { INDEXNOW_ENDPOINTS } from '../site-pages/indexnow'

/**
 * Search discovery settings. Verification tokens (proving site ownership) are kept apart from any
 * API authorisation. Search Console API access is not connected in this installation, so the page
 * Analytics view says so instead of showing numbers.
 */
export const SeoSettings: GlobalConfig = {
  slug: 'seo-settings',
  label: 'SEO & indexing',
  admin: { group: false, description: 'Site verification and optional IndexNow notifications.' },
  access: { read: isStaff, update: isManager },
  hooks: {
    beforeChange: [
      ({ data }) => {
        // A 32-character hex key, generated once and kept.
        if (data.indexNow?.enabled && !data.indexNow?.key) data.indexNow = { ...data.indexNow, key: randomBytes(16).toString('hex') }
        return data
      },
    ],
  },
  fields: [
    {
      name: 'defaults',
      label: 'Site defaults',
      type: 'group',
      admin: { description: 'Used by every page and post set to “Inherit”. Local, preview and staging hosts are always noindex regardless.' },
      fields: [
        { name: 'indexing', label: 'Default indexing', type: 'select', defaultValue: 'index', options: [{ label: 'Index', value: 'index' }, { label: 'Noindex', value: 'noindex' }], access: { update: fieldManager } },
        { name: 'following', label: 'Default link following', type: 'select', defaultValue: 'follow', options: [{ label: 'Follow', value: 'follow' }, { label: 'Nofollow', value: 'nofollow' }], access: { update: fieldManager } },
        { name: 'twitterCard', label: 'Default Twitter/X card', type: 'select', defaultValue: 'summary_large_image', options: [{ label: 'summary', value: 'summary' }, { label: 'summary_large_image', value: 'summary_large_image' }], access: { update: fieldManager } },
        { name: 'twitterSite', label: 'Twitter/X @username of the site', type: 'text', access: { update: fieldManager }, validate: (v: unknown) => !v || /^@?\w{1,15}$/.test(String(v)) || 'Use a handle like @indiancrafthub.' },
        { name: 'shareImage', label: 'Default share image', type: 'upload', relationTo: 'media', access: { update: fieldManager }, admin: { description: 'Used when a page has no image of its own.' } },
      ],
    },
    {
      type: 'collapsible',
      label: 'Site verification',
      fields: [
        { name: 'googleVerificationHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'googleVerification' } } } } },
        {
          name: 'googleVerification',
          label: 'Google Search Console verification token',
          type: 'text',
          access: { update: fieldManager },
          admin: { description: 'Only the content value of the google-site-verification meta tag. It is added to the Home page head. It does not give this site access to Search Console data.' },
          validate: (v: unknown) => !v || /^[\w-]{10,100}$/.test(String(v)) || 'Paste only the token (letters, numbers, - and _).',
        },
        {
          name: 'searchConsoleStatus',
          type: 'ui',
          admin: { components: { Field: '/components/admin/pages/PagesAdmin#SearchConsoleStatus' } },
        },
      ],
    },
    {
      name: 'indexNow',
      label: 'IndexNow',
      type: 'group',
      admin: { description: 'Optional. Tells participating search engines (not Google) when a published page is added, changed or removed. Off by default, and never sent from localhost, staging or noindex sites.' },
      fields: [
        { name: 'enabled', label: 'Send IndexNow notifications', type: 'checkbox', defaultValue: false, access: { update: fieldManager } },
        { name: 'endpoint', type: 'select', defaultValue: INDEXNOW_ENDPOINTS[0].value, options: INDEXNOW_ENDPOINTS, access: { update: fieldManager } },
        {
          name: 'key',
          label: 'Key (generated)',
          type: 'text',
          admin: { readOnly: true, description: 'Served at /<key>.txt so search engines can verify this host.' },
        },
      ],
    },
  ],
}
