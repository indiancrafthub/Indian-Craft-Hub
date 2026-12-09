/**
 * Live (and private preview) rendering of a page layout on the server. It walks the stored tree
 * and calls the same component config the editor uses, so preview and live HTML match. Only
 * interactive blocks (forms, video, "Load more") hydrate on the client.
 */
import type { ComponentConfig } from '@puckeditor/core'
import { RichText } from '@payloadcms/richtext-lexical/react'
import { Fragment, type ReactNode } from 'react'

import { FormEmbed } from '@/components/forms/FormEmbed'
import { toCardData } from '@/lib/cards'
import { getPayloadClient, getPublishedPosts, getSiteSettings } from '@/lib/payload'
import { type LayoutData, type LayoutNode, mediaIds, SLOT_PROPS } from '@/site-pages/layout'
import { sanitizeAdvanced, sanitizeRich } from '@/site-pages/sanitize'

import { type BlockAdapters, buildConfig } from './config'
import type { MediaInfo, RenderMeta } from './types'
import { FormFrame, PostGridView, PROSE } from './ui'

async function LatestPostsServer({ heading, count, showAll }: { heading?: string; count: number; showAll?: boolean }) {
  const [settings, posts] = await Promise.all([getSiteSettings(), getPublishedPosts(1, count)])
  const dateOpts = { dateFormat: settings.dateFormat, timezone: settings.timezone }
  return <PostGridView heading={heading} cards={posts.docs.map((p) => toCardData(p, dateOpts))} showAll={showAll} />
}

type ServerExtras = {
  /** The blog archive listing (Blog page only); rendered at the first listing block. */
  listing?: ReactNode
  /** The page's original Lexical rich text, for pages created before the builder. */
  legacy?: unknown
  /** Staff preview: forms render with submission switched off (no entries, no mail). */
  preview?: boolean
}

function serverAdapters(extras: ServerExtras): BlockAdapters {
  let listingShown = false
  return {
    LatestPosts: ({ heading, count, showAll, meta }) =>
      // The Blog page already has the full listing; a second post list there would duplicate it.
      meta.role === 'blog' ? null : <LatestPostsServer heading={heading} count={count ?? 3} showAll={showAll} />,
    Form: ({ formId, heading, description, width, meta }) =>
      formId ? (
        <FormFrame heading={heading} description={description} width={width}>
          <FormEmbed formId={formId} sourcePath={meta.sourcePath} pageTitle={meta.pageTitle} showUnavailable preview={extras.preview} />
        </FormFrame>
      ) : null,
    PostListing: () => {
      if (listingShown || !extras.listing) return null
      listingShown = true
      return extras.listing
    },
    LegacyContent: () =>
      extras.legacy && typeof extras.legacy === 'object' ? (
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        <RichText data={extras.legacy as any} className={`${PROSE} prose-lg mb-6`} />
      ) : null,
  }
}

/** Fresh media records for every image in the layout (one query). */
export async function loadMedia(data: LayoutData): Promise<Record<number, MediaInfo>> {
  const ids = mediaIds(data)
  if (!ids.length) return {}
  const payload = await getPayloadClient()
  const { docs } = await payload.find({ collection: 'media', where: { id: { in: ids } }, limit: ids.length, depth: 0, pagination: false })
  return Object.fromEntries(
    docs.map((m) => [
      m.id,
      { id: m.id, url: m.url, alt: m.alt, width: m.width, height: m.height, sizes: { card: m.sizes?.card ?? null, hero: m.sizes?.hero ?? null } } satisfies MediaInfo,
    ]),
  )
}

export function RenderLayout({ data, meta, extras = {} }: { data: LayoutData; meta: RenderMeta; extras?: ServerExtras }) {
  const config = buildConfig(serverAdapters(extras))
  const components = config.components as Record<string, ComponentConfig<Record<string, unknown>>>
  const puck = { metadata: meta, isEditing: false, dragRef: null, renderDropZone: () => null }

  const renderNodes = (nodes: unknown): ReactNode[] =>
    (Array.isArray(nodes) ? (nodes as LayoutNode[]) : []).map((node) => {
      const comp = components[node.type]
      if (!comp) return null
      const props: Record<string, unknown> = { ...(comp.defaultProps ?? {}), ...node.props, id: node.props.id, puck, editMode: false }
      // Defence in depth: stored HTML was sanitised on save; sanitise again before output.
      if (node.type === 'RichText') props.content = sanitizeRich(props.content)
      if (node.type === 'Html') props.html = sanitizeAdvanced(props.html)
      for (const slot of SLOT_PROPS[node.type] ?? []) {
        const children = node.props[slot]
        props[slot] = function Slot({ className, style, as: As = 'div' }: { className?: string; style?: React.CSSProperties; as?: React.ElementType }) {
          return (
            <As className={className} style={style}>
              {renderNodes(children)}
            </As>
          )
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return <Fragment key={node.props.id}>{(comp.render as any)(props)}</Fragment>
    })

  return <>{renderNodes(data.content)}</>
}
