export const SERVER_URL = (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')
export const NOINDEX = process.env.ROBOTS_NOINDEX === 'true'

export const absoluteUrl = (path = '/') => `${SERVER_URL}${path.startsWith('/') ? path : `/${path}`}`
