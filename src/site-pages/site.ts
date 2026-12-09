import type { Payload } from 'payload'

import type { SiteContext } from './analysis'
import { type LayoutData, walk } from './layout'

/** Every link target in a layout (blocks, rich text and HTML). */
export function layoutHrefs(data: LayoutData | null | undefined): string[] {
  const out: string[] = []
  walk(data, (n) => {
    for (const k of ['href', 'buttonHref', 'secondaryHref', 'link']) if (typeof n.props[k] === 'string' && n.props[k]) out.push(n.props[k] as string)
    for (const k of ['content', 'html']) {
      const v = n.props[k]
      if (typeof v === 'string') for (const m of v.matchAll(/href="([^"]+)"/g)) out.push(m[1])
    }
  })
  return out
}

const pathOf = (href: string) => {
  const p = href.split(/[?#]/)[0] || '/'
  return p.length > 1 ? p.replace(/\/+$/, '') : p
}

/**
 * Facts about the rest of the site for the analysis: other titles/descriptions (uniqueness),
 * public paths (broken links) and how many published pages, posts or menus link to `path`.
 */
export async function siteContext(payload: Payload, opts: { pageId?: number | string | null; path: string }): Promise<SiteContext> {
  const [pages, posts, categories, menus] = await Promise.all([
    payload.find({ collection: 'pages', where: { _status: { equals: 'published' } }, draft: false, pagination: false, depth: 0, overrideAccess: true, select: { title: true, path: true, seo: true, layout: true } }),
    payload.find({ collection: 'posts', where: { _status: { equals: 'published' } }, draft: false, pagination: false, depth: 0, overrideAccess: true, select: { title: true, slug: true, seo: true, excerpt: true, content: true } }),
    payload.find({ collection: 'categories', pagination: false, depth: 0, overrideAccess: true, select: { slug: true } }),
    payload.find({ collection: 'menus', pagination: false, depth: 0, overrideAccess: true }),
  ])
  const otherTitles: string[] = []
  const otherDescriptions: string[] = []
  const knownPaths = new Set<string>(['/', '/blog'])
  let inbound = 0
  const target = pathOf(opts.path)

  for (const p of pages.docs) {
    knownPaths.add(p.path ?? '')
    if (opts.pageId && String(p.id) === String(opts.pageId)) continue
    otherTitles.push(p.seo?.metaTitle || p.title)
    if (p.seo?.metaDescription) otherDescriptions.push(p.seo.metaDescription)
    if (layoutHrefs(p.layout as LayoutData).some((h) => pathOf(h) === target)) inbound++
  }
  for (const p of posts.docs) {
    knownPaths.add(`/blog/${p.slug}`)
    otherTitles.push(p.seo?.metaTitle || p.title)
    if (p.seo?.metaDescription) otherDescriptions.push(p.seo.metaDescription)
    const json = JSON.stringify(p.content ?? '')
    if (json.includes(`"url":"${target}"`) || json.includes(`"url":"${target}/"`)) inbound++
  }
  for (const c of categories.docs) knownPaths.add(`/category/${c.slug}`)
  for (const m of menus.docs) {
    const json = JSON.stringify(m.items ?? [])
    if (json.includes(`"url":"${target}"`) || (opts.pageId && new RegExp(`"cmsPage":${opts.pageId}[,}]`).test(json))) inbound++
  }
  return { otherTitles, otherDescriptions, knownPaths: [...knownPaths], inboundLinks: inbound }
}
