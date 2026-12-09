import type { GlobalConfig } from 'payload'

import { can } from '../forms/permissions'
import { verifiedSenders } from '../forms/senders'

/** Forms → Email settings. Owner only. SMTP host, user and password stay in .env. */
export const FormEmailSettings: GlobalConfig = {
  slug: 'form-email-settings',
  label: 'Form email settings',
  admin: {
    group: false,
    description: 'Who form emails come from and where they go. SMTP credentials are read from environment variables, never stored here.',
  },
  access: {
    // Admins can read it (to see inbox keys for routing); only the Super Admin changes it.
    read: ({ req }) => can(req, 'manageForms'),
    update: ({ req }) => can(req, 'emailSettings'),
  },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'senderName', label: 'Sender name', type: 'text', maxLength: 80, admin: { width: '50%', description: 'Defaults to the site title.' } },
        {
          name: 'senderAddress',
          label: 'Verified sender address',
          type: 'email',
          admin: { width: '50%', description: 'Must be the SMTP account or an alias it is allowed to send as (MAIL_FROM / FORMS_VERIFIED_SENDERS in .env).' },
          validate: (value: unknown) => {
            if (!value) return true
            const list = verifiedSenders()
            return list.includes(String(value).toLowerCase()) || `Not a verified sender. Allowed: ${list.join(', ') || '(set MAIL_FROM in .env)'}`
          },
        },
      ],
    },
    {
      name: 'defaultRecipient',
      label: 'Default notification recipient',
      type: 'email',
      admin: { description: 'Used when a form has no recipients of its own.' },
    },
    {
      name: 'inboxes',
      label: 'Routing inboxes (allowlist)',
      type: 'array',
      labels: { singular: 'Inbox', plural: 'Inboxes' },
      admin: { description: 'Forms can route a notification to one of these by key (e.g. wholesale → sales@…). Visitors never supply addresses.' },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'key',
              type: 'text',
              required: true,
              admin: { width: '25%' },
              validate: (v: unknown) => /^[a-z0-9_-]{1,40}$/.test(String(v ?? '')) || 'Lower-case letters, digits, - and _.',
            },
            { name: 'label', type: 'text', admin: { width: '30%' } },
            { name: 'email', type: 'email', required: true, admin: { width: '45%' } },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'retentionDays',
          label: 'Keep entries for (days)',
          type: 'number',
          min: 0,
          defaultValue: 365,
          admin: { width: '50%', description: '0 = keep until deleted. Older entries and their files are removed by the mail worker.' },
        },
        {
          name: 'ackPerAddressPerHour',
          label: 'Max acknowledgements per address per hour',
          type: 'number',
          min: 1,
          max: 50,
          defaultValue: 3,
          admin: { width: '50%' },
        },
      ],
    },
    { name: 'testEmail', type: 'ui', admin: { components: { Field: '/components/admin/forms/FormsAdmin#TestEmailPanel' } } },
  ],
}
