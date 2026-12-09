/**
 * The page layout model: Puck data (root props + a tree of components whose slot props hold child
 * components). One versioned format is used by the editor, the preview and the live renderer.
 *
 * v1: Section → Row → Column → content blocks (content blocks may also sit directly in a Section
 * or at the top level).
 */
export const LAYOUT_VERSION = 1

export type LayoutNode = { type: string; props: { id: string; [key: string]: unknown } }
export type RootProps = {
  /** "template": the page title is the visible H1. "block": a Heading or Hero block provides it. */
  titleDisplay?: 'template' | 'block'
  /** Show the visible breadcrumb trail (and BreadcrumbList schema). */
  breadcrumbs?: boolean
  [key: string]: unknown
}
export type LayoutData = { root: { props: RootProps }; content: LayoutNode[]; zones?: Record<string, LayoutNode[]>; v?: number }

/** Component types and the props that hold child components. */
export const SLOT_PROPS: Record<string, string[]> = { Section: ['content'], Row: ['columns'], Column: ['content'] }

export const isNode = (v: unknown): v is LayoutNode =>
  Boolean(v && typeof v === 'object' && typeof (v as LayoutNode).type === 'string' && (v as LayoutNode).props && typeof (v as LayoutNode).props === 'object')

const nodesIn = (v: unknown): LayoutNode[] => (Array.isArray(v) ? v.filter(isNode) : [])

export type WalkInfo = { parent: LayoutNode | null; depth: number; index: number; path: string[] }

/** Depth-first walk over every component, in visual order. */
export function walk(data: LayoutData | null | undefined, fn: (node: LayoutNode, info: WalkInfo) => void) {
  const visit = (nodes: LayoutNode[], parent: LayoutNode | null, depth: number, path: string[]) => {
    nodes.forEach((node, index) => {
      fn(node, { parent, depth, index, path })
      for (const slot of SLOT_PROPS[node.type] ?? []) visit(nodesIn(node.props[slot]), node, depth + 1, [...path, node.type])
    })
  }
  visit(nodesIn(data?.content), null, 0, [])
}

/** A copy of the tree with every node passed through `fn` (children first). */
export function mapNodes(nodes: LayoutNode[], fn: (node: LayoutNode) => LayoutNode): LayoutNode[] {
  return nodes.map((node) => {
    const props = { ...node.props }
    for (const slot of SLOT_PROPS[node.type] ?? []) props[slot] = mapNodes(nodesIn(props[slot]), fn)
    return fn({ ...node, props })
  })
}

const newId = (type: string) =>
  `${type}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)}`

/** Independent copy of a template: same content, fresh ids, so nothing is shared with the source. */
export const cloneWithNewIds = (nodes: LayoutNode[]) => mapNodes(structuredClone(nodes), (n) => ({ ...n, props: { ...n.props, id: newId(n.type) } }))

export const defaultRoot = (role?: string | null): RootProps => ({
  titleDisplay: role === 'home' ? 'block' : 'template',
  breadcrumbs: role !== 'home',
})

export const emptyLayout = (role?: string | null): LayoutData => ({ v: LAYOUT_VERSION, root: { props: defaultRoot(role) }, content: [], zones: {} })

/** Bring stored data (any older version, or nothing) up to the current version. Never drops content. */
export function migrateLayout(raw: unknown, role?: string | null): LayoutData {
  if (!raw || typeof raw !== 'object') return emptyLayout(role)
  const d = raw as Partial<LayoutData>
  const root = d.root && typeof d.root === 'object' ? d.root : { props: {} }
  const props = { ...defaultRoot(role), ...((root as { props?: RootProps }).props ?? {}) }
  return { v: LAYOUT_VERSION, root: { props }, content: nodesIn(d.content), zones: d.zones && typeof d.zones === 'object' ? d.zones : {} }
}

export const hasContent = (data: LayoutData | null | undefined) => nodesIn(data?.content).length > 0

const numId = (v: unknown): number | null => {
  const n = typeof v === 'object' && v ? Number((v as { id?: unknown }).id) : Number(v)
  return Number.isInteger(n) && n > 0 ? n : null
}

/** Forms placed on the page, with the block that holds each one. */
export function formPlacements(data: LayoutData | null | undefined) {
  const out: { formId: number; blockId: string; heading: string }[] = []
  walk(data, (n) => {
    if (n.type !== 'Form') return
    const id = numId(n.props.formId)
    if (id) out.push({ formId: id, blockId: n.props.id, heading: String(n.props.heading ?? '') })
  })
  return out
}

/** Media ids referenced anywhere in the layout (images, galleries, posters, backgrounds). */
export function mediaIds(data: LayoutData | null | undefined): number[] {
  const ids = new Set<number>()
  const add = (v: unknown) => {
    const id = numId(v)
    if (id) ids.add(id)
  }
  walk(data, (n) => {
    for (const key of ['image', 'poster', 'backgroundImage']) if (n.props[key]) add(n.props[key])
    if (Array.isArray(n.props.images)) for (const it of n.props.images as { image?: unknown }[]) add(it?.image)
  })
  return [...ids]
}

/**
 * Which blocks render the page's single H1. When the template shows the page title, every H1
 * block is shown as H2; otherwise the first H1 block wins and later ones become H2.
 */
export function h1Plan(data: LayoutData | null | undefined) {
  const templateH1 = (data?.root?.props?.titleDisplay ?? 'template') === 'template'
  const h1Blocks: string[] = []
  walk(data, (n) => {
    if ((n.type === 'Heading' && String(n.props.level) === '1') || (n.type === 'Hero' && String(n.props.headingLevel ?? '1') === '1')) h1Blocks.push(n.props.id)
  })
  const demote = templateH1 ? h1Blocks : h1Blocks.slice(1)
  const h1Count = (templateH1 ? 1 : 0) + h1Blocks.length
  return { templateH1, h1Blocks, demote, effectiveH1s: Math.min(1, h1Count), duplicates: Math.max(0, h1Count - 1) }
}
