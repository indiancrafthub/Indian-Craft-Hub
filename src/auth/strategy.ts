import type { AuthStrategy } from 'payload'

import { getSession } from './sessions'

/**
 * Payload auth strategy: the CMS (admin UI, REST, GraphQL) sees a user only when the request carries
 * a live, fully MFA-verified server-side session for an active staff account. Pending, enrolling,
 * disabled or half-logged-in sessions are anonymous to Payload.
 */
export const sessionStrategy: AuthStrategy = {
  name: 'ich-session',
  authenticate: async ({ headers, payload }) => {
    try {
      const session = await getSession(headers, ['full'])
      if (!session) return { user: null }

      const user = await payload.findByID({
        collection: 'users',
        id: session.user_id,
        depth: 0,
        overrideAccess: true,
        disableErrors: true,
      })
      if (!user || user.status !== 'active') return { user: null }

      return {
        user: {
          ...user,
          collection: 'users',
          _strategy: 'ich-session',
          _session: { id: session.id, reauthAt: session.reauth_at ? new Date(session.reauth_at).toISOString() : null },
        },
      }
    } catch (error) {
      payload.logger.error(`[auth] session strategy error: ${(error as Error).message}`)
      return { user: null }
    }
  },
}
