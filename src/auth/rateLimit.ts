import { hmac } from './crypto'
import { q } from './db'
import { tooMany } from './errors'

/**
 * Persistent sliding-window counters in PostgreSQL (table ich_auth_rate_events).
 * Keys are HMAC'd so raw emails and IPs are not stored here.
 */
export type Bucket =
  | 'otp_send_email'
  | 'otp_send_ip'
  | 'otp_fail_subject'
  | 'otp_fail_ip'
  | 'login_fail_account'
  | 'login_fail_ip'
  | 'mfa_fail_user'
  | 'register_ip'
  | 'invite_user'
  | 'reset_ip'
  // Forms module (public submissions, visitor emails, newsletter confirmations)
  | 'form_submit_ip'
  | 'form_ack_email'
  | 'newsletter_email'

const keyOf = (bucket: Bucket, key: string) => hmac(`rate:${bucket}`, key.toLowerCase())

export async function countEvents(bucket: Bucket, key: string, windowMs: number): Promise<number> {
  const { rows } = await q<{ n: string }>(
    `SELECT count(*)::text AS n FROM ich_auth_rate_events
      WHERE bucket = $1 AND key_hash = $2 AND created_at > now() - ($3::bigint * interval '1 millisecond')`,
    [bucket, keyOf(bucket, key), windowMs],
  )
  return Number(rows[0]?.n ?? 0)
}

export async function recordEvent(bucket: Bucket, key: string): Promise<void> {
  await q(`INSERT INTO ich_auth_rate_events (bucket, key_hash) VALUES ($1, $2)`, [bucket, keyOf(bucket, key)])
}

/** Throw 429 if `bucket:key` already has `limit` events in the window. */
export async function enforce(bucket: Bucket, key: string, limit: number, windowMs: number, message?: string) {
  if ((await countEvents(bucket, key, windowMs)) >= limit) {
    throw tooMany(message, Math.ceil(windowMs / 1000))
  }
}

/** Housekeeping: drop events older than a day. */
export const pruneRateEvents = () => q(`DELETE FROM ich_auth_rate_events WHERE created_at < now() - interval '1 day'`)
