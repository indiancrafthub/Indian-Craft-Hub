/**
 * Authentication policy. Every limit here is enforced on the server, and the
 * counters behind them live in PostgreSQL, so they survive restarts.
 */
import { SERVER_URL } from '@/lib/env'

const minutes = (n: number) => n * 60_000
const hours = (n: number) => n * 3_600_000

export const AUTH = {
  // Email one-time codes
  otpTtlMs: minutes(5),
  otpMaxAttempts: 5,
  otpResendCooldownMs: 60_000,
  otpSendsPerEmailPerHour: 5,
  otpSendsPerIpPerHour: 20,
  // Aggregate guess limits, separate from each challenge, so resending never resets them
  otpFailuresPerSubjectPerHour: 15,
  otpFailuresPerIpPerHour: 50,

  // Passwords and login
  passwordMinLength: 15,
  passwordMaxLength: 128,
  loginFailuresPerAccountPer15m: 10,
  loginFailuresPerIpPer15m: 50,
  mfaFailuresPerUserPer15m: 10,
  mfaFailuresPerSession: 5,

  // Lifetimes
  setupLinkTtlMs: minutes(30),
  registrationTtlMs: hours(24),
  pendingMfaTtlMs: hours(24),
  inviteTtlMs: hours(72),
  sessionAbsoluteMs: hours(12),
  sessionIdleMs: hours(2),
  mfaStageTtlMs: minutes(10),
  enrolStageTtlMs: minutes(30),
  reauthWindowMs: minutes(10),
  reauthPendingTtlMs: minutes(5),
  webauthnChallengeTtlMs: minutes(5),

  recoveryCodeCount: 10,
} as const

export const ROLES = ['owner', 'admin', 'editor', 'author', 'seo_helper'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  author: 'Author',
  seo_helper: 'SEO Helper',
}

/** Which roles each role may invite or assign. Owners are protected; admins manage content staff only. */
export const ASSIGNABLE_ROLES: Record<Role, readonly Role[]> = {
  owner: ['owner', 'admin', 'editor', 'author', 'seo_helper'],
  admin: ['editor', 'author', 'seo_helper'],
  editor: [],
  author: [],
  seo_helper: [],
}

export const USER_STATUSES = ['pending_mfa', 'active', 'disabled'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

const secureCookies = SERVER_URL.startsWith('https://')

export const COOKIES = {
  secure: secureCookies,
  // __Host- needs Secure, so the prefix is only used when the site is served over HTTPS.
  session: secureCookies ? '__Host-ich_session' : 'ich_session',
  registration: secureCookies ? '__Host-ich_reg' : 'ich_reg',
  csrf: secureCookies ? '__Host-ich_csrf' : 'ich_csrf',
} as const

export const CSRF_HEADER = 'x-ich-csrf'

export const SITE_ORIGIN = new URL(SERVER_URL).origin

export const WEBAUTHN = {
  rpID: process.env.WEBAUTHN_RP_ID || new URL(SERVER_URL).hostname,
  rpName: process.env.WEBAUTHN_RP_NAME || 'Indian Craft Hub',
  origin: SITE_ORIGIN,
}

export function requireSecret(name: 'AUTH_SECRET' | 'MFA_ENCRYPTION_KEY'): Buffer {
  const value = process.env[name]
  if (!value || !/^[0-9a-f]{64}$/i.test(value)) {
    throw new Error(`${name} must be set in .env to 64 hex characters (32 random bytes). See README.`)
  }
  return Buffer.from(value, 'hex')
}
