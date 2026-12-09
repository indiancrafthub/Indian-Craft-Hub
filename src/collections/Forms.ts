import { randomBytes } from 'node:crypto'

import { APIError, type CollectionConfig, type Field, type FieldAccess } from 'payload'

import { hasRole, staffUser } from '../auth/roles'
import { can } from '../forms/permissions'
import { templateData, TEMPLATES, type TemplateKey } from '../forms/templates'
import { CHOICE_TYPES, FIELD_TYPES, FILE_KINDS, isInternalPath, LAYOUT_TYPES, MERGE_SYSTEM_TAGS, toKey } from '../forms/types'
import { SERVER_URL } from '../lib/env'
import { invalidate } from '../site-pages/revalidate'

const manager: FieldAccess = ({ req }) => can(req, 'manageForms')
const newUid = () => `frm_${randomBytes(6).toString('hex')}`
const isType = (...types: string[]) => (_: unknown, s: Record<string, unknown> | undefined) => types.includes(String(s?.type ?? ''))
const emailList = (value: unknown) => {
  const list = Array.isArray(value) ? value : []
  const bad = list.find((v) => !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(String(v)))
  return bad ? `"${bad}" is not a valid email address.` : true
}

const STATUSES = [
  { label: 'Draft', value: 'draft' },
  { label: 'Published', value: 'published' },
  { label: 'Paused', value: 'paused' },
  { label: 'Archived', value: 'archived' },
]

/** One field of the form builder. Its key is fixed after the first save. */
const fieldRow: Field[] = [
  {
    type: 'row',
    fields: [
      { name: 'type', label: 'Field type', type: 'select', required: true, defaultValue: 'text', options: [...FIELD_TYPES], admin: { width: '30%' } },
      { name: 'label', type: 'text', required: true, admin: { width: '40%', description: 'Shown to visitors. Safe to rename at any time.' } },
      {
        name: 'key',
        label: 'Field key',
        type: 'text',
        admin: {
          width: '30%',
          description: 'Merge tag {{key}}. Filled from the label on first save, then locked so templates and old entries keep working.',
        },
        validate: (v: unknown) => !v || /^[a-z][a-z0-9_]{0,39}$/.test(String(v)) || 'Lower-case letters, digits and _ only; start with a letter.',
      },
    ],
  },
  {
    type: 'row',
    admin: { condition: (_, s) => !LAYOUT_TYPES.includes(s?.type) && s?.type !== 'hidden' },
    fields: [
      { name: 'required', type: 'checkbox', defaultValue: false, admin: { width: '25%', style: { alignSelf: 'center' } } },
      {
        name: 'width',
        type: 'select',
        defaultValue: 'full',
        options: [
          { label: 'Full width', value: 'full' },
          { label: 'Half width (desktop)', value: 'half' },
        ],
        admin: { width: '35%' },
      },
      {
        name: 'sensitive',
        label: 'Sensitive (keep out of the visitor acknowledgement)',
        type: 'checkbox',
        defaultValue: false,
        admin: { width: '40%', style: { alignSelf: 'center' } },
      },
    ],
  },
  {
    name: 'helpText',
    label: 'Help text',
    type: 'text',
    admin: { condition: (_, s) => !['submit', 'hidden'].includes(s?.type), description: 'For section headings this is the text under the heading.' },
  },
  {
    type: 'row',
    admin: { condition: (_, s) => !LAYOUT_TYPES.includes(s?.type) && !['consent', 'file'].includes(s?.type) },
    fields: [
      { name: 'placeholder', type: 'text', admin: { width: '50%', condition: isType('text', 'email', 'tel', 'url', 'number', 'textarea', 'select', 'multiselect') } },
      {
        name: 'defaultValue',
        label: 'Default value',
        type: 'text',
        admin: { width: '50%', description: 'For multiple choices, separate values with commas. Hidden "static" fields send this value.' },
      },
    ],
  },
  {
    name: 'choices',
    type: 'array',
    labels: { singular: 'Choice', plural: 'Choices' },
    admin: { condition: (_, s) => CHOICE_TYPES.includes(s?.type), initCollapsed: false },
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'label', type: 'text', required: true, admin: { width: '60%' } },
          { name: 'value', type: 'text', admin: { width: '40%', description: 'Stored value; defaults to the label.' } },
        ],
      },
    ],
  },
  {
    type: 'row',
    admin: { condition: isType('text', 'textarea', 'number', 'date') },
    fields: [
      { name: 'minLength', label: 'Min length', type: 'number', min: 0, admin: { width: '25%', condition: isType('text', 'textarea') } },
      { name: 'maxLength', label: 'Max length', type: 'number', min: 1, max: 20000, admin: { width: '25%', condition: isType('text', 'textarea') } },
      { name: 'min', label: 'Minimum', type: 'text', admin: { width: '25%', condition: isType('number', 'date'), description: 'Number, or date as YYYY-MM-DD.' } },
      { name: 'max', label: 'Maximum', type: 'text', admin: { width: '25%', condition: isType('number', 'date') } },
    ],
  },
  {
    name: 'consentText',
    label: 'Consent statement',
    type: 'textarea',
    admin: { condition: isType('consent'), description: 'The exact text the visitor agrees to. It is saved with each entry and subscription.' },
  },
  {
    type: 'row',
    admin: { condition: isType('file') },
    fields: [
      { name: 'fileKinds', label: 'Allowed file types', type: 'select', hasMany: true, options: [...FILE_KINDS], admin: { width: '50%' } },
      { name: 'maxFileMb', label: 'Max size per file (MB)', type: 'number', min: 1, max: 10, defaultValue: 5, admin: { width: '25%' } },
      { name: 'maxFiles', label: 'Max files', type: 'number', min: 1, max: 5, defaultValue: 1, admin: { width: '25%' } },
    ],
  },
  {
    type: 'row',
    admin: { condition: isType('hidden') },
    fields: [
      {
        name: 'hiddenSource',
        label: 'Value comes from',
        type: 'select',
        defaultValue: 'page_url',
        options: [
          { label: 'Page URL (where the form is placed)', value: 'page_url' },
          { label: 'Page title', value: 'page_title' },
          { label: 'URL query parameter', value: 'query_param' },
          { label: 'Fixed value (default value)', value: 'static' },
        ],
        admin: { width: '50%' },
      },
      { name: 'paramName', label: 'Query parameter name', type: 'text', admin: { width: '50%', condition: (_, s) => s?.hiddenSource === 'query_param', placeholder: 'utm_source' } },
    ],
  },
  {
    type: 'collapsible',
    label: 'Conditional display',
    admin: { initCollapsed: true, condition: (_, s) => s?.type !== 'submit' },
    fields: [
      {
        name: 'showLogic',
        label: 'Show this field when',
        type: 'select',
        defaultValue: 'all',
        options: [
          { label: 'All rules match', value: 'all' },
          { label: 'Any rule matches', value: 'any' },
        ],
      },
      {
        name: 'rules',
        type: 'array',
        labels: { singular: 'Rule', plural: 'Rules' },
        admin: { description: 'No rules = always shown. Rules can only use fields placed above this one. The server applies the same rules.' },
        fields: [
          {
            type: 'row',
            fields: [
              { name: 'field', label: 'Field key', type: 'text', required: true, admin: { width: '35%', placeholder: 'enquiry_type' } },
              {
                name: 'operator',
                type: 'select',
                required: true,
                defaultValue: 'equals',
                options: [
                  { label: 'equals', value: 'equals' },
                  { label: 'does not equal', value: 'not_equals' },
                  { label: 'contains', value: 'contains' },
                  { label: 'is filled', value: 'filled' },
                  { label: 'is empty', value: 'empty' },
                ],
                admin: { width: '30%' },
              },
              { name: 'value', type: 'text', admin: { width: '35%', placeholder: 'wholesale' } },
            ],
          },
        ],
      },
    ],
  },
]

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val).filter(([, x]) => x !== null && x !== undefined && x !== '').sort(([a], [b]) => a.localeCompare(b)))
      : val,
  )
const definitionOf = (d: Record<string, unknown> | undefined) =>
  stable({ fields: d?.fields, messages: d?.messages, afterSubmit: d?.afterSubmit, formType: d?.formType, captcha: d?.captcha })

type Row = { id?: string; key?: string | null; label?: string; type?: string; rules?: { field?: string }[] | null }

export const Forms: CollectionConfig = {
  slug: 'forms',
  labels: { singular: 'Form', plural: 'Forms' },
  admin: {
    // Listed in the custom "Forms" menu group (All forms, Submissions, Email settings).
    group: false,
    useAsTitle: 'name',
    defaultColumns: ['name', 'status', 'submissionCount', 'lastSubmissionAt', 'updatedAt'],
    listSearchableFields: ['name', 'slug', 'uid'],
    description: 'Contact, enquiry, newsletter and custom forms. Publish a form, then add it to any post with the "Form" block.',
    preview: (doc) => (doc?.id ? `${SERVER_URL}/forms/preview/${doc.id}` : null),
    components: { beforeListTable: ['/components/admin/forms/FormsAdmin#FormsListPanel'] },
  },
  access: {
    create: ({ req }) => can(req, 'manageForms'),
    update: ({ req }) => can(req, 'manageForms'),
    delete: ({ req }) => hasRole(req, 'owner'),
    // Visitors never read forms through the API (pages render them on the server).
    read: ({ req }) => {
      if (can(req, 'manageForms')) return true
      if (staffUser(req)) return { status: { in: ['published', 'paused'] } }
      return false
    },
  },
  hooks: {
    // Pages that place this form are cached: refresh them whenever the form changes.
    afterChange: [
      async ({ doc, req }) => {
        const { docs } = await req.payload.find({ collection: 'pages', where: { usedForms: { contains: doc.id } }, draft: false, pagination: false, depth: 0, overrideAccess: true, select: { path: true }, req })
        invalidate(docs.map((d) => d.path))
        return doc
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        const { docs } = await req.payload.find({ collection: 'pages', where: { usedForms: { contains: doc.id } }, draft: false, pagination: false, depth: 0, overrideAccess: true, select: { path: true }, req })
        invalidate(docs.map((d) => d.path))
      },
    ],
    beforeValidate: [
      ({ data, operation }) => {
        if (!data || operation !== 'create') return data
        const rows = (data.fields ?? []) as unknown[]
        if (!rows.length) {
          // Default values are already filled in at this point, so the template wins over them;
          // only lists the creator actually filled (e.g. notification recipients) are kept.
          const t = templateData((data.template as TemplateKey) || 'blank')
          for (const [k, v] of Object.entries(t)) {
            const current = data[k]
            if (current && typeof current === 'object' && !Array.isArray(current) && v && typeof v === 'object' && !Array.isArray(v)) {
              const keep = Object.fromEntries(Object.entries(current).filter(([, x]) => Array.isArray(x) && x.length))
              data[k] = { ...current, ...v, ...keep }
            } else data[k] = v
          }
        }
        return data
      },
    ],
    beforeChange: [
      async ({ data, originalDoc, operation, req }) => {
        if (operation === 'create' || !data.uid) data.uid = originalDoc?.uid || newUid()
        if (!data.slug && data.name) data.slug = toKey(String(data.name)).replace(/_/g, '-')

        // Field keys: filled from the label once, unique, then immutable.
        const oldRows = new Map(((originalDoc?.fields ?? []) as Row[]).map((r) => [r.id, r]))
        const seen = new Set<string>()
        const reserved = new Set<string>([...MERGE_SYSTEM_TAGS, 'confirm_url', 'unsubscribe_url', 'first_name_or_there'])
        for (const row of (data.fields ?? []) as Row[]) {
          const old = row.id ? oldRows.get(row.id) : undefined
          if (old?.key) {
            if (row.key && row.key !== old.key) {
              throw new APIError(`The key of "${row.label}" is locked as "${old.key}". Add a new field instead of renaming a key.`, 400)
            }
            row.key = old.key
          } else {
            let key = row.key || toKey(String(row.label || row.type || 'field'))
            if (reserved.has(key)) key = `field_${key}`
            let n = 2
            const base = key.slice(0, 36)
            while (seen.has(key)) key = `${base}_${n++}`
            row.key = key
          }
          if (seen.has(row.key!)) throw new APIError(`Two fields use the key "${row.key}". Keys must be unique.`, 400)
          seen.add(row.key!)
        }
        // Rules may only point at fields above them.
        const above = new Set<string>()
        for (const row of (data.fields ?? []) as Row[]) {
          for (const r of row.rules ?? []) {
            if (r.field && !above.has(r.field)) {
              throw new APIError(`"${row.label}": a rule uses "${r.field}", which is not a field above it.`, 400)
            }
          }
          above.add(row.key!)
        }

        const after = data.afterSubmit as { mode?: string; redirectPath?: string } | undefined
        if (after?.mode === 'redirect' && !isInternalPath(after.redirectPath)) {
          throw new APIError('The thank-you page must be a path on this site, such as /thank-you.', 400)
        }

        const rows = (data.fields ?? []) as Row[]
        const inputs = rows.filter((r) => !LAYOUT_TYPES.includes(r.type as never))
        if (data.status === 'published' && !inputs.length) throw new APIError('Add at least one field before publishing.', 400)
        if (data.formType === 'newsletter') {
          if (!rows.some((r) => r.type === 'email')) throw new APIError('A newsletter form needs an Email field.', 400)
          if (!rows.some((r) => r.type === 'consent')) throw new APIError('A newsletter form needs a Consent checkbox.', 400)
        }
        const ack = data.acknowledgement as { enabled?: boolean; emailField?: string } | undefined
        if (ack?.enabled && !rows.some((r) => r.key === ack.emailField && r.type === 'email')) {
          throw new APIError('Visitor acknowledgement: choose the key of an Email field to send it to.', 400)
        }

        // Routing targets must come from the owner's inbox allowlist (Email settings).
        const routes = ((data.notification as { routes?: { inbox?: string }[] } | undefined)?.routes ?? []).filter((r) => r.inbox)
        if (routes.length) {
          const settings = await req.payload.findGlobal({ slug: 'form-email-settings', depth: 0, overrideAccess: true, req })
          const allowed = new Set((settings.inboxes ?? []).map((i) => i.key))
          const bad = routes.find((r) => !allowed.has(String(r.inbox)))
          if (bad) throw new APIError(`Routing inbox "${bad.inbox}" is not in Forms → Email settings → Inboxes.`, 400)
        }

        // Version: bumps whenever what visitors see or submit changes.
        if (operation === 'create') data.version = 1
        else if (definitionOf(data) !== definitionOf(originalDoc)) data.version = Number(originalDoc?.version || 1) + 1
        else data.version = originalDoc?.version || 1
        return data
      },
    ],
  },
  fields: [
    {
      name: 'name',
      label: 'Form name',
      type: 'text',
      required: true,
      maxLength: 120,
      hooks: { beforeDuplicate: [({ value }) => (value ? `${String(value).slice(0, 110)} (copy)` : value)] },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Builder',
          description: 'Add, reorder (drag), duplicate and remove fields. Half-width fields sit side by side on desktop and stack on mobile.',
          fields: [
            {
              name: 'fields',
              label: 'Fields',
              labels: { singular: 'Field', plural: 'Fields' },
              type: 'array',
              admin: { initCollapsed: true, components: { RowLabel: '/components/admin/forms/FormsAdmin#FieldRowLabel' } },
              fields: fieldRow,
            },
          ],
        },
        {
          label: 'Emails',
          description: 'Two independent emails. Neither is sent until the entry has passed validation and spam checks and is saved.',
          fields: [
            { name: 'emailTags', type: 'ui', admin: { components: { Field: '/components/admin/forms/FormsAdmin#EmailTagsHelper' } } },
            {
              name: 'notification',
              label: 'A. Team notification',
              type: 'group',
              access: { read: manager },
              fields: [
                { name: 'enabled', label: 'Send a notification to the team', type: 'checkbox', defaultValue: true },
                {
                  name: 'recipients',
                  type: 'text',
                  hasMany: true,
                  validate: emailList,
                  admin: { description: 'Leave empty to use the default recipient from Email settings.' },
                },
                {
                  type: 'row',
                  fields: [
                    { name: 'cc', label: 'CC', type: 'text', hasMany: true, validate: emailList, admin: { width: '50%' } },
                    { name: 'bcc', label: 'BCC', type: 'text', hasMany: true, validate: emailList, admin: { width: '50%' } },
                  ],
                },
                { name: 'subject', type: 'text', maxLength: 200 },
                { name: 'body', type: 'textarea', admin: { rows: 8, description: 'Plain text with merge tags such as {{name}}, {{all_fields}}, {{form_name}}.' } },
                {
                  type: 'collapsible',
                  label: 'Routing by answer (optional)',
                  admin: { initCollapsed: true },
                  fields: [
                    {
                      name: 'routeField',
                      label: 'Route by the answer to field',
                      type: 'text',
                      admin: { description: 'Key of a dropdown or radio field, e.g. enquiry_type.' },
                    },
                    {
                      name: 'routes',
                      type: 'array',
                      labels: { singular: 'Route', plural: 'Routes' },
                      admin: { description: 'Inboxes come from the allowlist in Email settings. Visitors can never choose an address.' },
                      fields: [
                        {
                          type: 'row',
                          fields: [
                            { name: 'match', label: 'When the answer is', type: 'text', required: true, admin: { width: '50%' } },
                            { name: 'inbox', label: 'Send to inbox (key)', type: 'text', required: true, admin: { width: '50%' } },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              name: 'acknowledgement',
              label: 'B. Visitor acknowledgement',
              type: 'group',
              access: { read: manager },
              fields: [
                { name: 'enabled', label: 'Send the visitor an acknowledgement', type: 'checkbox', defaultValue: false },
                { name: 'emailField', label: 'Send to the address in field (key)', type: 'text', admin: { placeholder: 'email' } },
                { name: 'subject', type: 'text', maxLength: 200 },
                { name: 'body', type: 'textarea', admin: { rows: 8 } },
                { name: 'signature', type: 'textarea', admin: { rows: 3 } },
              ],
            },
          ],
        },
        {
          label: 'Messages',
          fields: [
            { name: 'aiCopy', type: 'ui', admin: { components: { Field: { path: '/components/admin/ai/DocAi#DocAi', clientProps: { features: ['form_copy'] } } } } },
            {
              name: 'messages',
              type: 'group',
              fields: [
                { name: 'success', label: 'Success message', type: 'textarea', defaultValue: 'Thank you! Your message has been sent.' },
                { name: 'error', label: 'Error message', type: 'text', defaultValue: 'Please check the highlighted fields and try again.' },
                { name: 'required', label: 'Required field message', type: 'text', defaultValue: 'This field is required.' },
                {
                  name: 'unavailable',
                  label: 'Unavailable message (paused form)',
                  type: 'textarea',
                  defaultValue: 'This form is not accepting responses right now. Please try again later.',
                },
              ],
            },
            {
              name: 'afterSubmit',
              label: 'After submit',
              type: 'group',
              fields: [
                {
                  name: 'mode',
                  type: 'select',
                  defaultValue: 'message',
                  options: [
                    { label: 'Show the success message', value: 'message' },
                    { label: 'Go to a thank-you page on this site', value: 'redirect' },
                  ],
                },
                { name: 'redirectPath', label: 'Thank-you page path', type: 'text', admin: { condition: (_, s) => s?.mode === 'redirect', placeholder: '/thank-you' } },
              ],
            },
          ],
        },
        {
          label: 'Settings',
          fields: [
            {
              name: 'formType',
              type: 'select',
              defaultValue: 'custom',
              options: [
                { label: 'Contact', value: 'contact' },
                { label: 'Enquiry', value: 'enquiry' },
                { label: 'Newsletter subscription', value: 'newsletter' },
                { label: 'Custom', value: 'custom' },
              ],
              admin: { description: 'Newsletter forms create subscriptions (double opt-in) instead of enquiries.' },
            },
            {
              name: 'captcha',
              label: 'Require CAPTCHA (Cloudflare Turnstile)',
              type: 'checkbox',
              defaultValue: false,
              admin: { description: 'Needs TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY in .env. A honeypot and rate limits are always on.' },
            },
            {
              name: 'newsletter',
              type: 'group',
              access: { read: manager },
              admin: { condition: (d) => d?.formType === 'newsletter' },
              fields: [
                {
                  type: 'row',
                  fields: [
                    { name: 'list', label: 'List', type: 'text', defaultValue: 'main', admin: { width: '50%' } },
                    { name: 'consentVersion', label: 'Consent version', type: 'text', defaultValue: 'v1', admin: { width: '50%', description: 'Change it when you change the consent text.' } },
                  ],
                },
                { name: 'confirmSubject', label: 'Confirmation email subject', type: 'text' },
                { name: 'confirmBody', label: 'Confirmation email body', type: 'textarea', admin: { rows: 6, description: 'Must contain {{confirm_url}}. An unsubscribe link is added automatically.' } },
                { name: 'welcomeEnabled', label: 'Send a welcome email after confirmation', type: 'checkbox', defaultValue: true },
                { name: 'welcomeSubject', label: 'Welcome email subject', type: 'text', admin: { condition: (_, s) => Boolean(s?.welcomeEnabled) } },
                { name: 'welcomeBody', label: 'Welcome email body', type: 'textarea', admin: { rows: 5, condition: (_, s) => Boolean(s?.welcomeEnabled) } },
              ],
            },
            {
              name: 'retentionDays',
              label: 'Keep entries for (days)',
              type: 'number',
              min: 0,
              admin: { description: 'Empty = use the default from Email settings. 0 = keep until deleted.' },
            },
            { name: 'internalNotes', label: 'Internal notes', type: 'textarea', access: { read: manager } },
          ],
        },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: STATUSES,
      index: true,
      admin: { position: 'sidebar', description: 'Only Published forms accept entries. Paused forms show the unavailable message.' },
      hooks: { beforeDuplicate: [() => 'draft'] },
    },
    {
      name: 'template',
      label: 'Start from template',
      type: 'select',
      defaultValue: 'contact',
      options: [...TEMPLATES],
      admin: { position: 'sidebar', condition: (data) => !data?.id, description: 'Used once, when the form is created.' },
    },
    {
      name: 'slug',
      type: 'text',
      unique: true,
      index: true,
      admin: { position: 'sidebar', description: 'Used for hosted pages, e.g. the form with slug "contact" appears on /contact.' },
      validate: (v: unknown) => !v || /^[a-z0-9][a-z0-9-]{0,60}$/.test(String(v)) || 'Lower-case letters, digits and hyphens.',
      hooks: { beforeDuplicate: [({ value }) => (value ? `${value}-copy-${randomBytes(2).toString('hex')}` : value)] },
    },
    {
      name: 'uid',
      label: 'Form ID',
      type: 'text',
      unique: true,
      index: true,
      admin: { position: 'sidebar', readOnly: true, description: 'Stable ID. Never changes.' },
      hooks: { beforeDuplicate: [() => newUid()] },
    },
    { name: 'version', type: 'number', defaultValue: 1, admin: { position: 'sidebar', readOnly: true }, hooks: { beforeDuplicate: [() => 1] } },
    {
      name: 'submissionCount',
      label: 'Submissions',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', readOnly: true },
      hooks: { beforeDuplicate: [() => 0] },
    },
    {
      name: 'lastSubmissionAt',
      label: 'Last submission',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
      hooks: { beforeDuplicate: [() => null] },
    },
    { name: 'embedHelp', type: 'ui', admin: { position: 'sidebar', components: { Field: '/components/admin/forms/FormsAdmin#EmbedHelp' } } },
    { name: 'usedOnPages', type: 'ui', admin: { position: 'sidebar', components: { Field: '/components/admin/pages/FormUsage#FormUsage' } } },
  ],
}
