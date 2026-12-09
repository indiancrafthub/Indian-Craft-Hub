import { h1Plan, type LayoutData, walk } from '@/site-pages/layout'

import type { MediaInfo, RenderMeta, TocItem } from './types'

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, 60) || 'section'

/** Stable, unique anchors for H2/H3 Heading blocks (an explicit anchor wins). */
export function headingAnchors(data: LayoutData | null | undefined) {
  const anchors: Record<string, string> = {}
  const toc: TocItem[] = []
  const used = new Set<string>()
  walk(data, (n) => {
    if (n.type !== 'Heading') return
    const text = String(n.props.text ?? '').trim()
    if (!text) return
    let a = slug(String(n.props.anchor || text))
    let i = 2
    while (used.has(a)) a = `${slug(String(n.props.anchor || text))}-${i++}`
    used.add(a)
    anchors[n.props.id] = a
    const level = Number(n.props.level) || 2
    if (level === 2 || level === 3) toc.push({ level, text, anchor: a })
  })
  return { anchors, toc }
}

/** First image-bearing block among the first few top-level blocks: the likely LCP element. */
export function lcpBlock(data: LayoutData | null | undefined): string | null {
  let found: string | null = null
  let topSeen = 0
  walk(data, (n, info) => {
    if (found) return
    if (info.depth === 0) topSeen++
    if (topSeen > 2) return
    if (n.type === 'Hero' && n.props.image) found = n.props.id
    else if ((n.type === 'Image' || n.type === 'Figure') && n.props.image) found = n.props.id
  })
  return found
}

export function buildMeta(data: LayoutData, base: Omit<RenderMeta, 'demote' | 'anchors' | 'toc' | 'lcpBlock' | 'media'> & { media?: Record<number, MediaInfo> }): RenderMeta {
  const { anchors, toc } = headingAnchors(data)
  return { ...base, media: base.media ?? {}, demote: h1Plan(data).demote, anchors, toc, lcpBlock: lcpBlock(data) }
}
