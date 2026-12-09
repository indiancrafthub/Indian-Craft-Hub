import type { CollectionConfig, FieldAccess } from 'payload'

import { ROLE_LABELS, ROLES, USER_STATUSES } from '../auth/config'
import { fieldNobody, hasRole, isStaff, nobody, staffUser } from '../auth/roles'
import { sessionStrategy } from '../auth/strategy'

/** Managers and the person themself can see a mobile number. */
const selfOrManager: FieldAccess = ({ req, doc }) => {
  const u = staffUser(req)
  return Boolean(u && (u.role === 'owner' || u.role === 'admin' || u.id === doc?.id))
}

/**
 * Staff accounts. Payload's own password login, first-user screen and reset flow are disabled
 * (disableLocalStrategy); sign-in, MFA and invitations live under /auth and the CMS trusts only the
 * server-side session strategy. Nobody can create users, or change email, role, status or
 * verification flags through the admin UI, REST or GraphQL: those are server-only operations.
 */
export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'email', 'role', 'status'],
    description: 'Staff accounts. Invite people and change roles at /auth/staff (owners and admins).',
    group: 'Security',
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [sessionStrategy],
  },
  access: {
    admin: ({ req }) => Boolean(staffUser(req)),
    read: isStaff,
    create: nobody,
    delete: nobody,
    // People may edit their own display name; everything sensitive is field-locked below.
    update: ({ req }) => {
      const u = staffUser(req)
      return u ? { id: { equals: u.id } } : false
    },
    unlock: nobody,
  },
  fields: [
    { name: 'name', type: 'text', required: true },
    {
      name: 'email',
      type: 'email',
      required: true,
      unique: true,
      index: true,
      access: { create: fieldNobody, update: fieldNobody },
      admin: { description: 'Change it from Account security (/auth/account): needs re-authentication and a code sent to the new address.' },
    },
    {
      name: 'mobile',
      type: 'text',
      access: { read: selfOrManager, create: fieldNobody, update: fieldNobody },
      admin: { description: 'E.164 format. Not verified.' },
    },
    {
      name: 'mobileVerified',
      type: 'checkbox',
      defaultValue: false,
      access: { create: fieldNobody, update: fieldNobody },
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'author',
      options: ROLES.map((value) => ({ value, label: ROLE_LABELS[value] })),
      saveToJWT: false,
      access: { create: fieldNobody, update: fieldNobody },
      admin: { position: 'sidebar', description: 'Changed by owners/admins at /auth/staff (re-authentication required).' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending_mfa',
      options: USER_STATUSES.map((value) => ({ value, label: value.replace('_', ' ') })),
      access: { create: fieldNobody, update: fieldNobody, read: ({ req }) => hasRole(req, 'owner', 'admin') || Boolean(staffUser(req)) },
      admin: { position: 'sidebar' },
    },
    {
      name: 'emailVerifiedAt',
      type: 'date',
      access: { create: fieldNobody, update: fieldNobody },
      admin: { position: 'sidebar', readOnly: true },
    },
  ],
}
