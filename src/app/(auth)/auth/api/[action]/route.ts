import { NextResponse } from 'next/server'

import { cleanupAbandoned } from '@/auth/cleanup'
import { COOKIES, CSRF_HEADER, SITE_ORIGIN } from '@/auth/config'
import { randomToken } from '@/auth/crypto'
import { AuthError } from '@/auth/errors'
import * as flows from '@/auth/flows'
import {
  changeRegistrationEmail,
  checkInviteToken,
  checkSetupToken,
  registrationStatus,
  resendRegistrationCode,
  startRegistration,
  verifyRegistrationEmail,
} from '@/auth/registration'
import { readCookie, reqInfo } from '@/auth/request'
import type { CookieJar } from '@/auth/sessions'
import * as staff from '@/auth/staff'
import { ROLE_LABELS } from '@/auth/config'

export const dynamic = 'force-dynamic'

type Handler = (ctx: flows.Ctx, body: Record<string, unknown>) => Promise<unknown>

const handlers: Record<string, Handler> = {
  // owner setup + invitations
  'setup-check': async (_ctx, body) => {
    await cleanupAbandoned()
    return checkSetupToken(body.token)
  },
  'invite-check': async (_ctx, body) => {
    const invite = await checkInviteToken(body.token)
    return invite ? { ok: true, email: invite.email, role: invite.role, roleLabel: ROLE_LABELS[invite.role], expiresAt: invite.expires_at } : { ok: false }
  },
  'register-owner': async (ctx, body) => {
    await cleanupAbandoned()
    return startRegistration({ kind: 'owner', body, info: ctx.info, jar: ctx.jar })
  },
  'register-invite': (ctx, body) => startRegistration({ kind: 'invite', body, info: ctx.info, jar: ctx.jar }),
  'registration-status': (ctx) => registrationStatus(ctx.headers),
  'registration-resend': (ctx) => resendRegistrationCode(ctx.headers, ctx.info),
  'registration-change-email': (ctx, body) => changeRegistrationEmail(ctx.headers, body.email, ctx.info),
  'registration-verify': (ctx, body) => verifyRegistrationEmail(ctx.headers, body.code, ctx.info, ctx.jar),

  // sessions
  login: async (ctx, body) => {
    await cleanupAbandoned()
    return flows.login(ctx, body)
  },
  logout: (ctx) => flows.logout(ctx),
  'logout-everywhere': (ctx) => flows.logoutEverywhere(ctx),
  me: (ctx) => flows.me(ctx),

  // second factor (login or re-auth)
  'mfa-totp': flows.mfaWithTotp,
  'mfa-recovery': flows.mfaWithRecoveryCode,
  'mfa-passkey-options': (ctx) => flows.mfaPasskeyOptions(ctx),
  'mfa-passkey-verify': flows.mfaPasskeyVerify,
  'reauth-password': flows.reauthPassword,

  // enrolment & factor management
  'totp-start': (ctx) => flows.totpStart(ctx),
  'totp-confirm': flows.totpConfirm,
  'passkey-register-options': (ctx) => flows.passkeyRegisterOptions(ctx),
  'passkey-register-verify': flows.passkeyRegisterVerify,
  'passkey-remove': flows.passkeyRemove,
  'recovery-regenerate': (ctx) => flows.regenerateRecoveryCodes(ctx),

  // password + email
  'forgot-password': flows.forgotPassword,
  'reset-password': flows.resetPassword,
  'email-change-start': flows.emailChangeStart,
  'email-change-confirm': flows.emailChangeConfirm,

  // staff
  'staff-list': (ctx) => staff.listStaff(ctx),
  'invite-create': staff.createInvitation,
  'invite-revoke': staff.revokeInvitation,
  'user-create-start': staff.createUserStart,
  'user-create-resend': staff.createUserResend,
  'user-create-verify': staff.createUserVerify,
  'role-change': staff.changeRole,
  'user-disable': staff.setDisabled,
}

const NO_STORE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }

function cookieJar(): { jar: CookieJar; apply: (res: NextResponse) => NextResponse } {
  const ops: Array<(res: NextResponse) => void> = []
  const base = { httpOnly: true, secure: COOKIES.secure, sameSite: 'lax' as const, path: '/' }
  return {
    jar: {
      set: (name, value, maxAgeMs) => ops.push((res) => res.cookies.set(name, value, { ...base, maxAge: Math.floor(maxAgeMs / 1000) })),
      clear: (name) => ops.push((res) => res.cookies.set(name, '', { ...base, maxAge: 0 })),
    },
    apply: (res) => {
      ops.forEach((op) => op(res))
      return res
    },
  }
}

/** GET /auth/api/csrf: issue the double-submit CSRF token (HttpOnly cookie + same value in the body). */
export async function GET(_request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  if (action !== 'csrf') return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE })
  const token = randomToken(24)
  const res = NextResponse.json({ token }, { headers: NO_STORE })
  res.cookies.set(COOKIES.csrf, token, { httpOnly: true, secure: COOKIES.secure, sameSite: 'strict', path: '/', maxAge: 60 * 60 * 12 })
  return res
}

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  const handler = Object.hasOwn(handlers, action) ? handlers[action] : undefined
  if (!handler) return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE })

  // CSRF: same-origin requests only, plus a double-submit token in a custom header.
  const origin = request.headers.get('origin')
  const csrfCookie = readCookie(request.headers, COOKIES.csrf)
  const csrfHeader = request.headers.get(CSRF_HEADER)
  if (origin !== SITE_ORIGIN || !csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    return NextResponse.json({ error: 'Security check failed. Reload the page and try again.', code: 'csrf' }, { status: 403, headers: NO_STORE })
  }

  let body: Record<string, unknown> = {}
  const raw = await request.text()
  if (raw.length > 32_000) return NextResponse.json({ error: 'Request too large.' }, { status: 413, headers: NO_STORE })
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape')
      body = parsed
    } catch {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: NO_STORE })
    }
  }

  const { jar, apply } = cookieJar()
  const ctx: flows.Ctx = { headers: request.headers, info: reqInfo(request.headers), jar }
  try {
    const result = await handler(ctx, body)
    return apply(NextResponse.json(result ?? { ok: true }, { headers: NO_STORE }))
  } catch (error) {
    if (error instanceof AuthError) {
      const headers: Record<string, string> = { ...NO_STORE }
      if (typeof error.extra.retryAfterSeconds === 'number') headers['Retry-After'] = String(error.extra.retryAfterSeconds)
      return apply(NextResponse.json({ error: error.message, code: error.code, ...error.extra }, { status: error.status, headers }))
    }
    console.error(`[auth] ${action} failed: ${(error as Error).message}`)
    return NextResponse.json({ error: 'Something went wrong. Please try again.', code: 'server_error' }, { status: 500, headers: NO_STORE })
  }
}
