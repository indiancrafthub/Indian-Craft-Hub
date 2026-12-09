import type { CollectionConfig } from 'payload'

import { hasRole, isManager, nobody } from '../auth/roles'

/**
 * Append-only security log. Written only by server code (overrideAccess); nobody can create, edit
 * or delete entries through the admin UI or API. Owners and admins can read it.
 * Passwords, OTPs, tokens and recovery codes are never recorded (see src/auth/audit.ts).
 */
export const AuditLogs: CollectionConfig = {
  slug: 'audit-logs',
  admin: {
    useAsTitle: 'event',
    defaultColumns: ['createdAt', 'event', 'outcome', 'email', 'ip'],
    group: 'Security',
    hidden: ({ user }) => !hasRole({ user }, 'owner', 'admin'),
  },
  defaultSort: '-createdAt',
  access: {
    read: isManager,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  fields: [
    { name: 'event', type: 'text', required: true, index: true },
    {
      name: 'outcome',
      type: 'select',
      required: true,
      options: [
        { label: 'Success', value: 'success' },
        { label: 'Failure', value: 'failure' },
        { label: 'Info', value: 'info' },
      ],
    },
    { name: 'actor', type: 'relationship', relationTo: 'users' },
    { name: 'subjectUser', type: 'relationship', relationTo: 'users' },
    { name: 'email', type: 'text', index: true },
    { name: 'ip', type: 'text' },
    { name: 'userAgent', type: 'text' },
    { name: 'details', type: 'json' },
  ],
}
