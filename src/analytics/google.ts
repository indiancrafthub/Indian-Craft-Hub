/**
 * Google connection (server only). OAuth 2.0 with read-only scopes; the refresh token is encrypted
 * at rest and never sent to the browser or written to logs/audit. Every provider call has a hard
 * timeout so a slow Google API can never hold up anything else.
 */
import { q } from '@/auth/db'
import { decrypt, encrypt, hmac, randomToken } from '@/auth/crypto'
import { SERVER_URL } from '@/lib/env'

export const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/webmasters.readonly', 'https://www.googleapis.com/auth/analytics.readonly']
const TIMEOUT_MS = 15_000

export class ProviderError extends Error {
  constructor(
    message: string,
    public kind: 'not_configured' | 'disconnected' | 'permission' | 'quota' | 'not_found' | 'timeout' | 'provider' | 'invalid',
    public status = 0,
  ) {
    super(message)
  }
}

export const oauthConfigured = () => Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET)
export const apiKeyConfigured = () => Boolean(process.env.GOOGLE_API_KEY)
export const redirectUri = () => `${SERVER_URL}/analytics-api/oauth-callback`

/** Signed state: random nonce (also stored in a cookie) + user id. */
export function oauthStart(userId: number) {
  const nonce = randomToken(16)
  const state = `${nonce}.${userId}.${hmac('google-oauth', `${nonce}.${userId}`).slice(0, 32)}`
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', process.env.GOOGLE_OAUTH_CLIENT_ID!)
  url.searchParams.set('redirect_uri', redirectUri())
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', GOOGLE_SCOPES.join(' '))
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('include_granted_scopes', 'false')
  url.searchParams.set('state', state)
  return { url: url.toString(), nonce }
}

export function verifyState(state: string, cookieNonce: string | null): number | null {
  const [nonce, uid, sig] = String(state).split('.')
  if (!nonce || !uid || !sig || nonce !== cookieNonce) return null
  return hmac('google-oauth', `${nonce}.${uid}`).slice(0, 32) === sig ? Number(uid) : null
}

async function timedFetch(url: string, init: RequestInit = {}) {
  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: ac.signal, cache: 'no-store' })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new ProviderError('Google did not answer within 15 seconds. Cached data is shown; try again later.', 'timeout')
    throw new ProviderError(`Could not reach Google: ${(e as Error).message}`, 'provider')
  } finally {
    clearTimeout(t)
  }
}

export async function exchangeCode(code: string, userId: number) {
  const res = await timedFetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!, redirect_uri: redirectUri(), grant_type: 'authorization_code' }),
  })
  const body = (await res.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; expires_in?: number; scope?: string; id_token?: string; error_description?: string }
  if (!res.ok || !body.refresh_token) throw new ProviderError(body.error_description || 'Google did not return a refresh token. Remove the app’s access in your Google account and connect again.', 'provider', res.status)
  const granted = String(body.scope ?? '').split(' ')
  const write = granted.filter((s) => /googleapis\.com\/auth\//.test(s) && !/\.readonly$/.test(s) && !/userinfo/.test(s))
  if (write.length) throw new ProviderError('Google granted more than read-only access. Connection refused; please try again.', 'invalid')
  let email: string | null = null
  try {
    email = JSON.parse(Buffer.from(String(body.id_token).split('.')[1], 'base64url').toString()).email ?? null
  } catch {
    email = null
  }
  await q(
    `INSERT INTO ich_analytics_connections (provider, account_email, scopes, refresh_token_enc, access_token_enc, access_expires_at, connected_by, connected_at, last_error)
     VALUES ('google', $1, $2, $3, $4, now() + ($5 || ' seconds')::interval, $6, now(), NULL)
     ON CONFLICT (provider) DO UPDATE SET account_email = EXCLUDED.account_email, scopes = EXCLUDED.scopes, refresh_token_enc = EXCLUDED.refresh_token_enc,
       access_token_enc = EXCLUDED.access_token_enc, access_expires_at = EXCLUDED.access_expires_at, connected_by = EXCLUDED.connected_by, connected_at = now(), last_error = NULL`,
    [email, granted.join(' '), encrypt(body.refresh_token), body.access_token ? encrypt(body.access_token) : null, String(body.expires_in ?? 0), userId],
  )
  return { email, scopes: granted }
}

export type Connection = { account_email: string | null; scopes: string; gsc_site: string | null; ga4_property: string | null; connected_at: Date; last_sync_at: Date | null; last_error: string | null }

export async function getConnection(): Promise<Connection | null> {
  const r = await q<Connection>(`SELECT account_email, scopes, gsc_site, ga4_property, connected_at, last_sync_at, last_error FROM ich_analytics_connections WHERE provider = 'google'`)
  return r.rows[0] ?? null
}

export async function setConnectionTargets(t: { gscSite?: string | null; ga4Property?: string | null }) {
  await q(`UPDATE ich_analytics_connections SET gsc_site = COALESCE($1, gsc_site), ga4_property = COALESCE($2, ga4_property) WHERE provider = 'google'`, [t.gscSite ?? null, t.ga4Property ?? null])
}

export async function disconnect() {
  const r = await q<{ refresh_token_enc: string }>(`SELECT refresh_token_enc FROM ich_analytics_connections WHERE provider = 'google'`)
  if (r.rows[0]) {
    // Best effort: revoke at Google, then forget locally either way.
    await timedFetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(r.rows[0].refresh_token_enc))}`, { method: 'POST' }).catch(() => null)
  }
  await q(`DELETE FROM ich_analytics_connections WHERE provider = 'google'`)
  await q(`DELETE FROM ich_analytics_reports WHERE provider IN ('gsc', 'ga4', 'inspection', 'sitemaps')`)
}

async function accessToken(): Promise<string> {
  if (!oauthConfigured()) throw new ProviderError('Google OAuth client is not configured on the server (GOOGLE_OAUTH_CLIENT_ID / SECRET).', 'not_configured')
  const r = await q<{ refresh_token_enc: string; access_token_enc: string | null; access_expires_at: Date | null }>(`SELECT refresh_token_enc, access_token_enc, access_expires_at FROM ich_analytics_connections WHERE provider = 'google'`)
  const row = r.rows[0]
  if (!row) throw new ProviderError('Google is not connected.', 'disconnected')
  if (row.access_token_enc && row.access_expires_at && new Date(row.access_expires_at).getTime() > Date.now() + 60_000) return decrypt(row.access_token_enc)
  const res = await timedFetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token: decrypt(row.refresh_token_enc), client_id: process.env.GOOGLE_OAUTH_CLIENT_ID!, client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET!, grant_type: 'refresh_token' }),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !body.access_token) {
    const msg = body.error === 'invalid_grant' ? 'Google access was revoked or expired. Connect again.' : 'Google refused to refresh the access token.'
    await q(`UPDATE ich_analytics_connections SET last_error = $1 WHERE provider = 'google'`, [msg])
    throw new ProviderError(msg, body.error === 'invalid_grant' ? 'disconnected' : 'provider', res.status)
  }
  await q(`UPDATE ich_analytics_connections SET access_token_enc = $1, access_expires_at = now() + ($2 || ' seconds')::interval WHERE provider = 'google'`, [encrypt(body.access_token), String(body.expires_in ?? 3000)])
  return body.access_token
}

/** Authorised JSON call to a Google API with clear, actionable errors. */
export async function googleApi<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = await accessToken()
  const res = await timedFetch(url, { method: init.method ?? 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: init.body ? JSON.stringify(init.body) : undefined })
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; status?: string } }
  if (!res.ok) {
    const m = body.error?.message ?? `HTTP ${res.status}`
    if (res.status === 403) throw new ProviderError(`Permission denied by Google: ${m}. The connected account needs at least read access to this property.`, 'permission', 403)
    if (res.status === 429) throw new ProviderError('Google quota reached for now. Cached data is shown; it refreshes automatically later.', 'quota', 429)
    if (res.status === 404) throw new ProviderError(`Not found at Google: ${m}`, 'not_found', 404)
    throw new ProviderError(`Google error: ${m}`, 'provider', res.status)
  }
  await q(`UPDATE ich_analytics_connections SET last_sync_at = now(), last_error = NULL WHERE provider = 'google'`)
  return body
}

/** Key-based public APIs (PageSpeed Insights, CrUX). The key stays on the server. */
export async function keyApi<T>(url: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!apiKeyConfigured()) throw new ProviderError('GOOGLE_API_KEY is not set on the server.', 'not_configured')
  const u = new URL(url)
  u.searchParams.set('key', process.env.GOOGLE_API_KEY!)
  const res = await timedFetch(u.toString(), { method: init.method ?? 'GET', headers: { 'content-type': 'application/json' }, body: init.body ? JSON.stringify(init.body) : undefined })
  const body = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } }
  if (!res.ok) {
    if (res.status === 404) throw new ProviderError('No data for this URL.', 'not_found', 404)
    if (res.status === 429) throw new ProviderError('Google quota reached for now; try again later.', 'quota', 429)
    throw new ProviderError(`Google error: ${(body.error?.message ?? `HTTP ${res.status}`).replace(/key=[\w-]+/g, 'key=[redacted]')}`, 'provider', res.status)
  }
  return body
}
