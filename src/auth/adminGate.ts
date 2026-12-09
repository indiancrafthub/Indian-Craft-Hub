import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { getSession } from './sessions'
import { findUserById } from './users'

/**
 * Server-side gate in front of every /admin page. Payload would otherwise render its "Unauthorized"
 * shell for visitors without a session; we send each person to the step they still need instead.
 * Data access is separately enforced by the session strategy and collection access control.
 */
export async function requireAdminSession() {
  const session = await getSession(await headers())
  if (!session) redirect('/auth/login')
  if (session.stage === 'enrol') redirect('/auth/mfa/setup')
  if (session.stage === 'mfa') redirect('/auth/mfa')
  const user = await findUserById(session.user_id)
  if (!user || user.status !== 'active') redirect('/auth/login')
}
