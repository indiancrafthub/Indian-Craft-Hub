/**
 * What a visitor actually reads on a page, pulled from the layout for SEO analysis. Runs the same
 * in the editor and on the server. Navigation, footer, form-field labels and editor-only text are
 * never part of the layout, so they are never counted.
 */
import { h1Plan, type LayoutData, type LayoutNode, walk } from './layout'

export type Extracted = {
  headings: { level: number; text: string; blockId: string | null }[]
  paragraphs: { text: string; words: number; blockId: string }[]
  links: { href: string; text: string; blockId: string }[]
  images: { alt: string; decorative: boolean; blockId: string; label: string }[]
  text: string
  words: number
  intro: string
  lists: number
  tables: number
  media: number
  hasToc: boolean
  listingBlocks: number
  h1Duplicates: number
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }
export const stripTags = (html: string) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|li|h[1-6]|div|tr|td|th|blockquote)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e] ?? (e.startsWith('#') ? String.fromCharCode(Number(e.slice(1)) || 32) : m))
    .replace(/\s+/g, ' ')
    .trim()

export const wordCount = (s: string) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))

export function extractContent(data: LayoutData | null | undefined, opts: { title: string; legacyText?: string; siteName?: string; tagline?: string }): Extracted {
  const plan = h1Plan(data)
  const demoted = new Set(plan.demote)
  const out: Extracted = { headings: [], paragraphs: [], links: [], images: [], text: '', words: 0, intro: '', lists: 0, tables: 0, media: 0, hasToc: false, listingBlocks: 0, h1Duplicates: plan.duplicates }
  const chunks: string[] = []

  if (plan.templateH1 && opts.title) out.headings.push({ level: 1, text: opts.title, blockId: null })

  const para = (text: string, blockId: string) => {
    const t = text.trim()
    if (!t) return
    out.paragraphs.push({ text: t, words: wordCount(t), blockId })
    chunks.push(t)
  }
  const heading = (level: number, text: string, blockId: string) => {
    const t = text.trim()
    if (!t) return
    out.headings.push({ level, text: t, blockId })
    chunks.push(t)
  }
  const fromHtml = (html: string, blockId: string) => {
    for (const m of html.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi)) heading(Math.max(2, Number(m[1])), stripTags(m[2]), blockId)
    for (const m of html.matchAll(/<(p|li|blockquote|td|th|dd)[^>]*>([\s\S]*?)<\/\1>/gi)) {
      if (/<(p|li)[\s>]/i.test(m[2])) continue
      para(stripTags(m[2]), blockId)
    }
    if (/<(ul|ol)[\s>]/i.test(html)) out.lists++
    if (/<table[\s>]/i.test(html)) out.tables++
    for (const m of html.matchAll(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) out.links.push({ href: m[1], text: stripTags(m[2]), blockId })
    for (const m of html.matchAll(/<img\s[^>]*>/gi)) {
      const alt = /alt="([^"]*)"/i.exec(m[0])
      out.images.push({ alt: alt?.[1] ?? '', decorative: alt !== null && alt[1] === '', blockId, label: 'Image in HTML block' })
      out.media++
    }
  }
  const image = (n: LayoutNode, ref: unknown, altOverride: unknown, decorative: unknown, label: string) => {
    if (!ref) return
    const mediaAlt = typeof ref === 'object' && ref ? str((ref as { alt?: unknown }).alt) : ''
    out.images.push({ alt: str(altOverride) || mediaAlt, decorative: Boolean(decorative), blockId: n.props.id, label })
    out.media++
  }

  walk(data, (n) => {
    const p = n.props
    const id = p.id
    switch (n.type) {
      case 'Heading':
        heading(demoted.has(id) ? 2 : Number(p.level) || 2, str(p.text), id)
        break
      case 'Paragraph':
        para(str(p.text), id)
        break
      case 'RichText':
      case 'Html':
        fromHtml(str(p.content ?? p.html), id)
        break
      case 'Link':
        out.links.push({ href: str(p.href), text: str(p.label), blockId: id })
        break
      case 'Button':
        out.links.push({ href: str(p.href), text: str(p.label), blockId: id })
        break
      case 'List': {
        out.lists++
        const items = Array.isArray(p.items) ? (p.items as { text?: string }[]) : []
        items.forEach((it) => para(str(it?.text), id))
        break
      }
      case 'Quote':
        para(str(p.quote), id)
        break
      case 'Image':
        image(n, p.image, p.alt, p.decorative, 'Image')
        if (p.caption) para(str(p.caption), id)
        break
      case 'Figure':
        image(n, p.image, p.alt, false, 'Figure')
        para(str(p.caption), id)
        break
      case 'Gallery': {
        const items = Array.isArray(p.images) ? (p.images as { image?: unknown; alt?: string; caption?: string }[]) : []
        items.forEach((it, i) => {
          image(n, it?.image, it?.alt, false, `Gallery image ${i + 1}`)
          if (it?.caption) para(str(it.caption), id)
        })
        break
      }
      case 'Video':
        out.media++
        if (p.title) chunks.push(str(p.title))
        break
      case 'Table': {
        out.tables++
        if (p.caption) para(str(p.caption), id)
        str(p.data)
          .split('\n')
          .forEach((row) => para(row.split('|').join(' '), id))
        break
      }
      case 'Accordion': {
        const items = Array.isArray(p.items) ? (p.items as { question?: string; answer?: string }[]) : []
        if (p.heading) heading(2, str(p.heading), id)
        items.forEach((it) => {
          para(str(it?.question), id)
          para(str(it?.answer), id)
        })
        break
      }
      case 'Hero':
        heading(demoted.has(id) ? 2 : Number(p.headingLevel ?? 1) || 1, p.useSiteName ? (opts.siteName ?? '') : str(p.heading), id)
        para(p.useTagline ? (opts.tagline ?? '') : str(p.subheading), id)
        if (p.buttonHref) out.links.push({ href: str(p.buttonHref), text: str(p.buttonLabel), blockId: id })
        if (p.secondaryHref) out.links.push({ href: str(p.secondaryHref), text: str(p.secondaryLabel), blockId: id })
        image(n, p.image, p.imageAlt, p.imageDecorative, 'Hero image')
        break
      case 'CTA':
        heading(2, str(p.heading), id)
        para(str(p.text), id)
        if (p.buttonHref) out.links.push({ href: str(p.buttonHref), text: str(p.buttonLabel), blockId: id })
        break
      case 'LatestPosts':
        if (p.heading) heading(2, str(p.heading), id)
        break
      case 'Form':
        // The form's own fields and labels are not article content; its heading and intro are.
        if (p.heading) heading(2, str(p.heading), id)
        para(str(p.description), id)
        break
      case 'PostListing':
        out.listingBlocks++
        break
      case 'TableOfContents':
        out.hasToc = true
        break
      case 'LegacyContent':
        if (opts.legacyText) para(opts.legacyText, id)
        break
    }
  })

  out.text = chunks.join(' ')
  out.words = wordCount(out.text)
  out.intro = out.paragraphs.slice(0, 2).map((p) => p.text).join(' ').split(/\s+/).slice(0, 120).join(' ')
  return out
}
