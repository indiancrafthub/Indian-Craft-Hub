import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

/** `{ and: [{ [ownerField]: { equals: id } }, extra] }`, typed as a Payload Where. */
export const ownAnd = (ownerField: string, id: number, extra: Where): Where => ({ and: [{ [ownerField]: { equals: id } }, extra] })

import type { Role } from './config'

/** The user object Payload sees on req.user (set by our session strategy). */
export type StaffUser = {
  id: number
  role: Role
  status: 'pending_mfa' | 'active' | 'disabled'
  email: string
  name: string
  _session?: { id: string; reauthAt: string | null }
}

export const staffUser = (req: Pick<PayloadRequest, 'user'> | { user?: unknown }): StaffUser | null => {
  const u = req.user as StaffUser | null | undefined
  return u && u.status === 'active' ? u : null
}

export const hasRole = (req: { user?: unknown }, ...roles: Role[]) => {
  const u = staffUser(req)
  return Boolean(u && roles.includes(u.role))
}

export const PUBLISHERS: Role[] = ['owner', 'admin', 'editor']
export const MANAGERS: Role[] = ['owner', 'admin']

/** Collection access helpers */
export const isStaff: Access = ({ req }) => Boolean(staffUser(req))
export const isPublisher: Access = ({ req }) => hasRole(req, ...PUBLISHERS)
export const isManager: Access = ({ req }) => hasRole(req, ...MANAGERS)
export const isOwner: Access = ({ req }) => hasRole(req, 'owner')
export const nobody: Access = () => false

/** Field access helpers */
export const fieldPublisher: FieldAccess = ({ req }) => hasRole(req, ...PUBLISHERS)
export const fieldManager: FieldAccess = ({ req }) => hasRole(req, ...MANAGERS)
export const fieldNobody: FieldAccess = () => false
