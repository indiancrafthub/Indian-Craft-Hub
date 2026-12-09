import { type NextRequest, NextResponse } from 'next/server'

/**
 * Edge guard in front of every request (Next.js 16 "proxy").
 *  1. Payload's built-in password-auth endpoints and screens are unreachable: sign-in, first-user
 *     creation, password reset and logout all go through /auth/* instead.
 *  2. Cross-site state-changing requests to the CMS (REST, GraphQL, admin server actions) are rejected
 *     by Origin, which protects the cookie-based session from CSRF.
 *  3. Auth and admin pages are never cached and can't be framed.
 * Real authorisation is still enforced server-side by the session strategy and access control.
 */

const SITE_ORIGIN = new URL(process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').origin

const BLOCKED_API = /^\/api\/users\/(login|logout|first-register|forgot-password|reset-password|refresh-token|unlock|verify)(\/|$)/
const ADMIN_TO_LOGIN = /^\/admin\/(login|create-first-user|forgot|reset)(\/|$)/
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (BLOCKED_API.test(pathname)) {
    return NextResponse.json({ errors: [{ message: 'Not found' }] }, { status: 404 })
  }
  if (ADMIN_TO_LOGIN.test(pathname)) {
    return NextResponse.redirect(new URL('/auth', request.url), 307)
  }
  if (/^\/admin\/logout(\/|$)/.test(pathname)) {
    return NextResponse.redirect(new URL('/auth/logout', request.url), 307)
  }

  const isCms = pathname.startsWith('/api/') || pathname === '/api' || pathname.startsWith('/admin')
  if (isCms && UNSAFE.has(request.method)) {
    const origin = request.headers.get('origin')
    // Browsers always send Origin on cross-site POST/PUT/PATCH/DELETE; reject any that isn't ours.
    if (origin !== null && origin !== SITE_ORIGIN) {
      return NextResponse.json({ errors: [{ message: 'Cross-site request blocked' }] }, { status: 403 })
    }
  }

  const res = NextResponse.next()
  // Page Studio and draft previews: private, never cached, never indexed.
  if (pathname.startsWith('/studio') || pathname.startsWith('/preview')) {
    res.headers.set('Cache-Control', 'private, no-store')
    res.headers.set('X-Robots-Tag', 'noindex, nofollow')
    res.headers.set('X-Frame-Options', 'SAMEORIGIN')
    res.headers.set('Referrer-Policy', 'same-origin')
    res.headers.set('X-Content-Type-Options', 'nosniff')
    return res
  }
  if (pathname.startsWith('/auth') || pathname.startsWith('/setup') || pathname.startsWith('/admin')) {
    res.headers.set('Cache-Control', 'no-store')
    res.headers.set('X-Frame-Options', 'DENY')
    res.headers.set('Referrer-Policy', 'no-referrer')
    res.headers.set('X-Content-Type-Options', 'nosniff')
  }
  return res
}

export const config = {
  matcher: ['/api/:path*', '/admin/:path*', '/admin', '/auth/:path*', '/setup', '/studio/:path*', '/preview/:path*'],
}
