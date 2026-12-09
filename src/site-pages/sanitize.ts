
import sanitizeHtml from 'sanitize-html'

import { isNode, type LayoutData, type LayoutNode, mapNodes, walk } from './layout'

const SAFE_SCHEMES = ['http', 'https', 'mailto', 'tel']

/** Inline and block formatting produced by the rich-text editor. */
const RICH: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'br', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'sup', 'sub', 'mark', 'a', 'ul', 'ol', 'li', 'blockquote', 'hr', 'span'],
  allowedAttributes: { a: ['href', 'target', 'rel', 'title'], '*': ['style'] },
  allowedStyles: { '*': { 'text-align': [/^(left|right|center|justify)$/] } },
  allowedSchemes: SAFE_SCHEMES,
  allowProtocolRelative: false,
  transformTags: {
    // An H1 inside rich text would compete with the page H1.
    h1: 'h2',
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.target === '_blank' ? { ...attribs, rel: 'noopener noreferrer' } : { ...attribs, target: '' },
    }),
  },
  exclusiveFilter: (frame) => frame.tag === 'a' && !frame.attribs.href,
}

/**
 * The advanced HTML block (Owner/Admin only): semantic markup with an explicit allowlist. Scripts,
 * event handlers, styles, iframes, objects, forms and SVG never survive; use the Form and Video
 * blocks instead.
 */
const ADVANCED: sanitizeHtml.IOptions = {
  allowedTags: [
    'div', 'span', 'p', 'br', 'hr', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'aside', 'header', 'footer', 'nav', 'figure', 'figcaption',
    'img', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col', 'blockquote', 'q', 'cite',
    'a', 'strong', 'b', 'em', 'i', 'u', 's', 'small', 'mark', 'abbr', 'time', 'code', 'pre', 'kbd', 'samp', 'var', 'sup', 'sub', 'details', 'summary', 'address',
  ],
  allowedAttributes: {
    '*': ['id', 'class', 'title', 'lang', 'dir', 'role', 'aria-*'],
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
    th: ['scope', 'colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
    col: ['span'],
    time: ['datetime'],
    blockquote: ['cite'],
    q: ['cite'],
    details: ['open'],
    abbr: ['title'],
  },
  allowedSchemes: SAFE_SCHEMES,
  allowedSchemesByTag: { img: ['https', 'http'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    h1: 'h2',
    img: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: 'lazy', decoding: 'async' } }),
    a: (tagName, attribs) => ({ tagName, attribs: attribs.target === '_blank' ? { ...attribs, rel: 'noopener noreferrer' } : attribs }),
  },
}

export const sanitizeRich = (html: unknown) => sanitizeHtml(String(html ?? ''), RICH)
export const sanitizeAdvanced = (html: unknown) => sanitizeHtml(String(html ?? ''), ADVANCED)

/** Links in buttons, heroes etc.: http(s), mailto, tel, site paths and #anchors only. */
export const safeHref = (v: unknown) => {
  const s = String(v ?? '').trim()
  return /^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d\s()-]+|\/(?!\/)[^\s]*|#[\w-]*)$/i.test(s) ? s : ''
}

const VIDEO_URL = /^https:\/\/((www\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|player\.vimeo\.com)\/\S+|\S+\.(mp4|webm)(\?\S*)?)$/i

export const ALLOWED_BLOCKS = new Set([
  'Section', 'Row', 'Column', 'Heading', 'Paragraph', 'RichText', 'Link', 'Button', 'List', 'Quote', 'Divider', 'Spacer', 'Image', 'Figure',
  'Gallery', 'Video', 'Table', 'Accordion', 'Hero', 'CTA', 'LatestPosts', 'Form', 'PostListing', 'TableOfContents', 'Html', 'LegacyContent',
])

const HREF_PROPS = ['href', 'buttonHref', 'secondaryHref', 'linkHref']

export class LayoutError extends Error {}

/**
 * Clean a layout before it is stored: unknown blocks dropped, rich text and HTML sanitised, links
 * and video sources restricted to safe schemes. Only Owner/Admin may add or change HTML blocks.
 */
export function sanitizeLayout(data: LayoutData, opts: { canEditHtml: boolean; previous?: LayoutData | null }): LayoutData {
  const previousHtml = new Map<string, string>()
  walk(opts.previous ?? null, (n) => {
    if (n.type === 'Html') previousHtml.set(n.props.id, String(n.props.html ?? ''))
  })

  const prune = (nodes: unknown): LayoutNode[] => (Array.isArray(nodes) ? nodes.filter((n) => isNode(n) && ALLOWED_BLOCKS.has(n.type)) : [])

  const clean = (n: LayoutNode): LayoutNode => {
    const p: Record<string, unknown> = { ...n.props }
    for (const key of Object.keys(p)) {
      if (key === 'id') continue
      if (typeof p[key] === 'string' && (p[key] as string).length > 20000) p[key] = (p[key] as string).slice(0, 20000)
    }
    for (const key of HREF_PROPS) if (key in p) p[key] = safeHref(p[key])
    if (n.type === 'RichText') p.content = sanitizeRich(p.content)
    if (n.type === 'Accordion' && Array.isArray(p.items)) {
      p.items = (p.items as Record<string, unknown>[]).slice(0, 50).map((it) => ({ question: String(it?.question ?? ''), answer: String(it?.answer ?? '') }))
    }
    if (n.type === 'Video') p.url = VIDEO_URL.test(String(p.url ?? '')) ? String(p.url) : ''
    if (n.type === 'Html') {
      const html = String(p.html ?? '')
      const before = previousHtml.get(n.props.id)
      if (!opts.canEditHtml && html !== (before ?? '') && sanitizeAdvanced(html) !== sanitizeAdvanced(before ?? '')) {
        throw new LayoutError('Only an Owner or Admin can add or change an HTML block.')
      }
      p.html = sanitizeAdvanced(html)
    }
    return { type: n.type, props: p as LayoutNode['props'] }
  }

  // Drop disallowed blocks at every level, then clean what is left.
  const pruneDeep = (nodes: LayoutNode[]): LayoutNode[] =>
    prune(nodes).map((n) => {
      const props = { ...n.props }
      for (const slot of ['content', 'columns']) if (slot in props) props[slot] = pruneDeep(props[slot] as LayoutNode[])
      return { ...n, props }
    })

  return { ...data, content: mapNodes(pruneDeep(data.content), clean) }
}
