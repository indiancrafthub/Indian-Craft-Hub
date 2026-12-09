/**
 * Page roles and public paths. Home lives at "/", the blog archive at "/blog" and Contact at
 * "/contact"; every other page is a single segment such as "/our-story".
 */
export const PAGE_ROLES = [
  { label: 'Standard page', value: 'standard' },
  { label: 'Home (/)', value: 'home' },
  { label: 'Blog archive (/blog)', value: 'blog' },
  { label: 'Contact (/contact)', value: 'contact' },
  { label: 'About', value: 'about' },
] as const
export type PageRole = (typeof PAGE_ROLES)[number]['value']

/** Roles that may belong to one page only. */
export const SINGLE_ROLES: PageRole[] = ['home', 'blog', 'contact', 'about']

/** Paths fixed by role; other roles use the slug. */
export const FIXED_PATHS: Partial<Record<PageRole, string>> = { home: '/', blog: '/blog', contact: '/contact' }

/**
 * First path segments a page may never take: app routes, CMS endpoints and well-known files.
 * "contact" and "blog" are only available through their page roles.
 */
export const RESERVED_SLUGS = new Set([
  'admin', 'api', 'auth', 'setup', 'studio', 'preview', 'blog', 'category', 'contact', 'forms', 'form-api',
  'page-api', 'newsletter', 'media', 'sitemap.xml', 'robots.txt', 'favicon.ico', 'indexnow-key', '_next',
  'static', 'feed', 'rss', 'search', 'login', 'logout', 'home', 'index', 'graphql', 'wp-admin', 'wp-login.php',
])

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function pagePath(role: string | null | undefined, slug: string | null | undefined): string {
  const fixed = FIXED_PATHS[(role ?? 'standard') as PageRole]
  if (fixed) return fixed
  return `/${slug ?? ''}`
}

/** Error message for a slug that can't be used, or null when it is fine. */
export function slugProblem(role: string | null | undefined, slug: string | null | undefined): string | null {
  if (FIXED_PATHS[(role ?? 'standard') as PageRole]) return null
  const s = String(slug ?? '')
  if (!s) return 'Enter a permalink (slug).'
  if (s.length > 80) return 'Keep the permalink under 80 characters.'
  if (!SLUG_RE.test(s)) return 'Use lower-case letters, numbers and single hyphens only.'
  if (RESERVED_SLUGS.has(s)) return `"/${s}" is reserved by the site. Choose another permalink.`
  if (/^[0-9a-f]{32}$/.test(s)) return 'That permalink looks like a verification key. Choose another.'
  return null
}

export const isInternalHref = (href: string) => /^\/(?!\/)/.test(href)

/** Path part of an internal link, without query or hash ("/our-story?x#y" → "/our-story"). */
export const hrefPath = (href: string) => {
  const p = href.split(/[?#]/)[0] || '/'
  return p.length > 1 ? p.replace(/\/+$/, '') : p
}
