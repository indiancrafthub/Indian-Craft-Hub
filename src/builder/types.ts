/** Shapes shared by the editor and the live renderer. */
export type MediaSize = { url?: string | null; width?: number | null; height?: number | null }
export type MediaInfo = {
  id: number
  url?: string | null
  alt?: string | null
  width?: number | null
  height?: number | null
  sizes?: { card?: MediaSize | null; hero?: MediaSize | null } | null
}
/** What an image field stores: the media id plus a snapshot for the editor canvas. */
export type MediaRef = MediaInfo | null

export type TocItem = { level: number; text: string; anchor: string }

/** Passed to every block as `puck.metadata`, in the editor and on the server alike. */
export type RenderMeta = {
  editing: boolean
  role: string
  pageTitle: string
  sourcePath: string
  siteName: string
  tagline: string
  /** Heading/Hero blocks whose H1 is shown as H2 (one H1 per page). */
  demote: string[]
  anchors: Record<string, string>
  toc: TocItem[]
  /** Fresh media records by id (server); the editor falls back to the field snapshot. */
  media: Record<number, MediaInfo>
  /** The block holding the first image near the top: it loads eagerly with high priority. */
  lcpBlock: string | null
}

export const emptyMeta = (partial: Partial<RenderMeta> = {}): RenderMeta => ({
  editing: false,
  role: 'standard',
  pageTitle: '',
  sourcePath: '/',
  siteName: '',
  tagline: '',
  demote: [],
  anchors: {},
  toc: [],
  media: {},
  lcpBlock: null,
  ...partial,
})
