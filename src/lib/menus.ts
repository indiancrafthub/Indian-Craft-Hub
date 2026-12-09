import { cache } from 'react'

import type { MenuLocation } from '@/collections/Menus'

import { getPayloadClient } from './payload'

export type NavLink = {
  label: string
  href: string
  newTab: boolean
  title?: string
  rel?: string
  className?: string
  description?: string
  children: NavLink[]
}

type RawItem = {
  type?: string | null
  label?: string | null
  url?: string | null
  page?: string | null
  cmsPage?: unknown
  post?: unknown
  category?: unknown
  titleAttr?: string | null
  cssClasses?: string | null
  rel?: string | null
  newTab?: boolean | null
  description?: string | null
  submenu?: RawItem[] | null
  nested?: RawItem[] | null
}

const SAFE_URL = /^(https?:\/\/|\/|#|mailto:|tel:)/i

function resolve(item: RawItem): NavLink | null {
  let href = ''
  let name = ''
  if (item.type === 'page') {
    href = item.page === 'blog' ? '/blog' : '/'
    name = item.page === 'blog' ? 'Blog' : 'Home'
  } else if (item.type === 'cmsPage') {
    const p = item.cmsPage as { path?: string; title?: string; _status?: string; deletedAt?: string | null } | null
    if (!p || typeof p !== 'object' || !p.path || p._status !== 'published' || p.deletedAt) return null
    href = p.path
    name = p.title ?? ''
  } else if (item.type === 'post') {
    const p = item.post as { slug?: string; title?: string; _status?: string } | null
    if (!p || typeof p !== 'object' || !p.slug || p._status !== 'published') return null
    href = `/blog/${p.slug}`
    name = p.title ?? ''
  } else if (item.type === 'category') {
    const c = item.category as { slug?: string; name?: string } | null
    if (!c || typeof c !== 'object' || !c.slug) return null
    href = `/category/${c.slug}`
    name = c.name ?? ''
  } else {
    href = (item.url ?? '').trim()
    if (!SAFE_URL.test(href)) return null
  }
  const rel = [item.rel?.trim(), item.newTab ? 'noopener' : ''].filter(Boolean).join(' ') || undefined
  return {
    label: item.label?.trim() || name || href,
    href,
    newTab: Boolean(item.newTab),
    title: item.titleAttr?.trim() || undefined,
    rel,
    className: item.cssClasses?.trim() || undefined,
    description: item.description?.trim() || undefined,
    children: (item.submenu ?? item.nested ?? []).map(resolve).filter((x): x is NavLink => x !== null),
  }
}

/** The menu assigned to a location in Appearance → Menus, or null when none is set. */
export const getMenu = cache(async (location: MenuLocation): Promise<NavLink[] | null> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'menus',
    where: { locations: { contains: location } },
    limit: 1,
    depth: 1,
    overrideAccess: false,
  })
  if (!docs[0]) return null
  return ((docs[0].items ?? []) as RawItem[]).map(resolve).filter((x): x is NavLink => x !== null)
})
