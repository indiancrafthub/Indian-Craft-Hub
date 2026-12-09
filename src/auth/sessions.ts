import { AUTH, COOKIES } from './config'
import { randomToken, sha256 } from './crypto'
import { q } from './db'
import type { ReqInfo } from './request'
import { readCookie } from './request'

/**
 * Server-side sessions (table ich_auth_sessions). The cookie holds a random 256-bit token;
 * the database stores only its SHA-256, so a database leak doesn't hand out live sessions.
 *
 * Stages:
 *  - 'mfa'   password checked, second factor still required (no CMS access)
 *  - 'enrol' new account that must set up MFA before anything else (no CMS access)
 *  - 'full'  password + MFA done: CMS access according to role
 */
export type Stage = 'mfa' | 'enrol' | 'full'

export type Session = {
  id: string
  user_id: number
  stage: Stage
  created_at: Date
  reauth_at: Date | null
  reauth_pending_at: Date | null
  mfa_failures: number
}

/** Cookies to add to the response; route handlers apply them. */
export type CookieJar = {
  set: (name: string, value: string, maxAgeMs: number) => void
  clear: (name: string) => void
}

const stageTtl = (stage: Stage) =>
  stage === 'full' ? AUTH.sessionAbsoluteMs : stage === 'mfa' ? AUTH.mfaStageTtlMs : AUTH.enrolStageTtlMs

export async function createSession(
  jar: CookieJar,
  userId: number,
  stage: Stage,
  info: ReqInfo,
  opts: { reauth?: boolean } = {},
): Promise<string> {
  const token = randomToken()
  const ttl = stageTtl(stage)
  const idle = stage === 'full' ? AUTH.sessionIdleMs : ttl
  const { rows } = await q<{ id: string }>(
    `INSERT INTO ich_auth_sessions (token_hash, user_id, stage, expires_at, idle_expires_at, reauth_at, ip, user_agent)
     VALUES ($1, $2, $3, now() + ($4::bigint * interval '1 millisecond'), now() + ($5::bigint * interval '1 millisecond'),
             CASE WHEN $6 THEN now() ELSE NULL END, $7, $8)
     RETURNING id`,
    [sha256(token), userId, stage, ttl, idle, Boolean(opts.reauth), info.ip, info.userAgent],
  )
  jar.set(COOKIES.session, token, ttl)
  return rows[0].id
}

/** Replace the current session with a new one (new token): used after login, verification and privilege changes. */
export async function rotateSession(
  jar: CookieJar,
  current: Session | null,
  userId: number,
  stage: Stage,
  info: ReqInfo,
  opts: { reauth?: boolean } = {},
): Promise<string> {
  if (current) await revokeSession(current.id, 'rotated')
  return createSession(jar, userId, stage, info, opts)
}

export async function revokeSession(id: string, reason: string) {
  await q(`UPDATE ich_auth_sessions SET revoked_at = now(), revoke_reason = $2 WHERE id = $1 AND revoked_at IS NULL`, [id, reason])
}

export async function revokeAllForUser(userId: number, reason: string, exceptSessionId?: string) {
  const { rowCount } = await q(
    `UPDATE ich_auth_sessions SET revoked_at = now(), revoke_reason = $2
      WHERE user_id = $1 AND revoked_at IS NULL AND ($3::uuid IS NULL OR id <> $3::uuid)`,
    [userId, reason, exceptSessionId ?? null],
  )
  return rowCount ?? 0
}

/** Look up the session from the request cookie. Expired, idle or revoked sessions return null. */
export async function getSession(headers: Headers, stages?: Stage[]): Promise<Session | null> {
  const token = readCookie(headers, COOKIES.session)
  if (!token || token.length > 100) return null
  const { rows } = await q<Session & { last_seen_at: Date }>(
    `SELECT id, user_id, stage, created_at, reauth_at, reauth_pending_at, mfa_failures, last_seen_at
       FROM ich_auth_sessions
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now() AND idle_expires_at > now()`,
    [sha256(token)],
  )
  const session = rows[0]
  if (!session) return null
  if (stages && !stages.includes(session.stage)) return null

  // Sliding idle timeout for full sessions, written at most once a minute.
  if (session.stage === 'full' && Date.now() - new Date(session.last_seen_at).getTime() > 60_000) {
    await q(
      `UPDATE ich_auth_sessions SET last_seen_at = now(),
              idle_expires_at = LEAST(expires_at, now() + ($2::bigint * interval '1 millisecond'))
        WHERE id = $1`,
      [session.id, AUTH.sessionIdleMs],
    )
  }
  return session
}

export const hasRecentReauth = (session: Pick<Session, 'reauth_at'> | null | undefined) =>
  Boolean(session?.reauth_at && Date.now() - new Date(session.reauth_at).getTime() < AUTH.reauthWindowMs)

export async function markReauthPending(sessionId: string) {
  await q(`UPDATE ich_auth_sessions SET reauth_pending_at = now() WHERE id = $1`, [sessionId])
}

export const reauthPendingValid = (session: Session) =>
  Boolean(session.reauth_pending_at && Date.now() - new Date(session.reauth_pending_at).getTime() < AUTH.reauthPendingTtlMs)

/** Count a failed second-factor attempt on this session; revoke it after too many. Returns true if revoked. */
export async function recordSessionMfaFailure(sessionId: string): Promise<boolean> {
  const { rows } = await q<{ mfa_failures: number }>(
    `UPDATE ich_auth_sessions SET mfa_failures = mfa_failures + 1 WHERE id = $1 RETURNING mfa_failures`,
    [sessionId],
  )
  if ((rows[0]?.mfa_failures ?? 0) >= AUTH.mfaFailuresPerSession) {
    await revokeSession(sessionId, 'too_many_mfa_failures')
    return true
  }
  return false
}
