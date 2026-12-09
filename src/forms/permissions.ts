import type { Role } from '@/auth/config'
import { hasRole, staffUser } from '@/auth/roles'

/**
 * Explicit server-side permissions for the Forms module. Every admin endpoint and collection
 * access function checks one of these; nothing relies on the UI hiding a button.
 */
export const FORM_PERMISSIONS = {
  /** Create, edit, publish, pause, archive and duplicate forms. */
  manageForms: ['owner', 'admin'],
  /** Pick published forms in the content editor and preview drafts. */
  embedForms: ['owner', 'admin', 'editor'],
  /** Read entries, add notes, mark handled/read/spam. */
  viewSubmissions: ['owner', 'admin'],
  exportSubmissions: ['owner', 'admin'],
  retryEmails: ['owner', 'admin'],
  downloadFiles: ['owner', 'admin'],
  /** Permanent deletion of entries and subscribers. */
  deleteSubmissions: ['owner'],
  /** Sender, default recipient, routing inboxes, retention. */
  emailSettings: ['owner'],
} as const satisfies Record<string, readonly Role[]>

export type FormPermission = keyof typeof FORM_PERMISSIONS

export const can = (req: { user?: unknown }, permission: FormPermission) => hasRole(req, ...FORM_PERMISSIONS[permission])

export const canUser = (user: unknown, permission: FormPermission) => can({ user }, permission)

export { staffUser }
