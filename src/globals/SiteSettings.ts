import type { GlobalConfig } from 'payload'

import { anyone, isManager } from '../access'
import { DATE_FORMATS, TIME_FORMATS } from '../lib/format'

const TIMEZONES = [
  ['Asia/Kolkata', 'India (Kolkata, UTC+5:30)'],
  ['UTC', 'UTC'],
  ['Asia/Dubai', 'Dubai (UTC+4)'],
  ['Asia/Kathmandu', 'Kathmandu (UTC+5:45)'],
  ['Asia/Dhaka', 'Dhaka (UTC+6)'],
  ['Asia/Singapore', 'Singapore (UTC+8)'],
  ['Asia/Tokyo', 'Tokyo (UTC+9)'],
  ['Australia/Sydney', 'Sydney'],
  ['Europe/London', 'London'],
  ['Europe/Berlin', 'Berlin / Paris'],
  ['America/New_York', 'New York'],
  ['America/Chicago', 'Chicago'],
  ['America/Los_Angeles', 'Los Angeles'],
].map(([value, label]) => ({ value, label }))

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => ({ label: d, value: String(i) }))

/** "General" in the admin's Settings menu (like WordPress → Settings → General). */
export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'General settings',
  access: {
    read: anyone,
    update: isManager,
  },
  admin: {
    // Reached from the Settings menu (General), not listed separately.
    group: false,
    description: 'Site title, logo, colours, contact email, language and date/time formats.',
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'General',
          fields: [
            {
              name: 'siteName',
              label: 'Site title (business name)',
              type: 'text',
              required: true,
              maxLength: 80,
              admin: { description: 'Shown on the website, sign-in screens, emails and the top of the admin menu.' },
            },
            {
              name: 'tagline',
              type: 'text',
              maxLength: 140,
              admin: { description: 'In a few words, explain what this site is about. Shown on the sign-in screen and in the website footer.' },
            },
            {
              name: 'siteAddress',
              type: 'ui',
              admin: { components: { Field: '/components/admin/SettingsFields#SiteAddressField' } },
            },
            {
              name: 'adminEmail',
              label: 'Administration email address',
              type: 'email',
              admin: { description: 'Replies to emails sent by the site (verification codes, invitations) go to this address.' },
            },
            {
              name: 'membership',
              type: 'ui',
              admin: { components: { Field: '/components/admin/SettingsFields#MembershipNote' } },
            },
            {
              name: 'defaultRole',
              label: 'New user default role',
              type: 'select',
              required: true,
              defaultValue: 'author',
              options: [
                { label: 'Author', value: 'author' },
                { label: 'Editor', value: 'editor' },
                { label: 'SEO Helper', value: 'seo_helper' },
                { label: 'Admin', value: 'admin' },
              ],
              admin: { description: 'Pre-selected role when the Super Admin invites someone (can be changed per invitation).' },
            },
          ],
        },
        {
          label: 'Logo & colours',
          fields: [
            {
              name: 'logo',
              type: 'upload',
              relationTo: 'media',
              admin: {
                description:
                  'Shown on the sign-in, register and forgot-password screens, at the top of the admin menu and in the website header. Its colours can theme the whole site (below). Saved as WebP automatically.',
              },
            },
            {
              name: 'siteIcon',
              label: 'Site icon',
              type: 'upload',
              relationTo: 'media',
              admin: { description: 'Browser-tab icon. Square, at least 512 × 512 px. If empty, the logo is used.' },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'logoHeightWebsite',
                  label: 'Logo height: website header (px)',
                  type: 'number',
                  defaultValue: 40,
                  min: 24,
                  max: 96,
                  admin: { width: '33%', step: 2, description: '24–96. On phones the logo is never taller than 44 px.' },
                },
                {
                  name: 'logoHeightAdmin',
                  label: 'Logo height: admin menu (px)',
                  type: 'number',
                  defaultValue: 48,
                  min: 24,
                  max: 96,
                  admin: { width: '33%', step: 2, description: '24–96. The width follows the logo’s shape.' },
                },
                {
                  name: 'logoHeightSignIn',
                  label: 'Logo height: sign-in screens (px)',
                  type: 'number',
                  defaultValue: 44,
                  min: 24,
                  max: 120,
                  admin: { width: '33%', step: 2, description: '24–120. Sign-in, register and password screens.' },
                },
              ],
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
              admin: { components: { Field: '/components/admin/ColorModeField#ColorModeField' } },
            },
          ],
        },
        {
          label: 'Language & time',
          fields: [
            {
              name: 'language',
              label: 'Site language',
              type: 'select',
              required: true,
              defaultValue: 'en-IN',
              options: [
                { label: 'English (India)', value: 'en-IN' },
                { label: 'English (United States)', value: 'en-US' },
                { label: 'English (United Kingdom)', value: 'en-GB' },
                { label: 'हिन्दी (Hindi)', value: 'hi-IN' },
              ],
              admin: { description: 'Language of the website (used by browsers, screen readers and search engines).' },
            },
            {
              name: 'timezone',
              type: 'select',
              required: true,
              defaultValue: 'Asia/Kolkata',
              options: TIMEZONES,
              admin: { description: 'Dates on the website are shown in this time zone.' },
            },
            {
              name: 'dateFormat',
              type: 'radio',
              required: true,
              defaultValue: 'long-in',
              options: DATE_FORMATS.map((f) => ({ label: f.example, value: f.value })),
              admin: { description: 'How post dates appear on the website.' },
            },
            {
              name: 'timeFormat',
              type: 'radio',
              required: true,
              defaultValue: '12',
              options: TIME_FORMATS.map((f) => ({ label: f.example, value: f.value })),
            },
            {
              name: 'weekStartsOn',
              label: 'Week starts on',
              type: 'select',
              required: true,
              defaultValue: '1',
              options: WEEKDAYS,
            },
          ],
        },
        {
          label: 'Reading',
          fields: [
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
            {
              name: 'defaultMetaDescription',
              label: 'Search engine description',
              type: 'textarea',
              maxLength: 170,
              admin: { description: 'Default description for search results and social shares.' },
            },
          ],
        },
      ],
    },
  ],
}
