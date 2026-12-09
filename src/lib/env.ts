export const SERVER_URL = (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')

/** Local, preview and staging hosts are never indexable, whatever ROBOTS_NOINDEX says. */
export const NON_PRODUCTION_HOST = (() => {
  try {
    const host = new URL(SERVER_URL).hostname.toLowerCase()
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      /\.(localhost|test|local|internal)$/.test(host) ||
      /(^|[.-])(staging|stage|preview|dev|qa|test|sandbox)([.-]|$)/.test(host)
    )
  } catch {
    return true
  }
})()

export const NOINDEX = process.env.ROBOTS_NOINDEX === 'true' || NON_PRODUCTION_HOST

export const absoluteUrl = (path = '/') => `${SERVER_URL}${path.startsWith('/') ? path : `/${path}`}`
