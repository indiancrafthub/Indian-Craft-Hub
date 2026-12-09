/**
 * Presentational blocks. No hooks and no data fetching, so they render the same in the editor
 * canvas and on the server; nothing here ships to visitors as JavaScript except the video facade.
 */
import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties, ElementType, ReactNode } from 'react'

import type { CardData } from '@/components/PostCard'
import { PostCard } from '@/components/PostCard'

import type { MediaInfo, MediaRef, RenderMeta, TocItem } from './types'
import { VideoFacade } from './VideoFacade'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/* ------------------------------------------------------------------ tokens */

export const TONES = {
  none: '',
  white: 'bg-white text-stone-800',
  ivory: 'bg-[#fbf7ee] text-stone-800',
  gold: 'bg-[#f2e6c9] text-stone-900',
  charcoal: 'bg-stone-900 text-stone-100',
  antique: 'bg-[#6f5320] text-white',
} as const
export type Tone = keyof typeof TONES

const WIDTHS = { narrow: 'max-w-3xl', default: 'max-w-6xl', wide: 'max-w-7xl', full: 'max-w-none' } as const
const PAD_Y = { none: 'py-0', sm: 'py-6', md: 'py-10', lg: 'py-16', xl: 'py-24' } as const
const PAD_X = { none: 'px-0', sm: 'px-4', md: 'px-6 sm:px-8', lg: 'px-8 sm:px-12' } as const
const MARGIN_Y = { none: 'my-0', sm: 'my-4', md: 'my-8', lg: 'my-14' } as const
const BORDER = { none: '', top: 'border-t border-stone-200', bottom: 'border-b border-stone-200', box: 'border border-stone-200' } as const
const GAP = { none: 'gap-0', sm: 'gap-4', md: 'gap-8', lg: 'gap-12' } as const
const ALIGN_ITEMS = { start: 'items-start', center: 'items-center', end: 'items-end', stretch: 'items-stretch' } as const
const TEXT_ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' } as const
const JUSTIFY = { left: 'justify-start', center: 'justify-center', right: 'justify-end' } as const

export const ROW_PRESETS = {
  '100': { label: '1 column', cols: '1fr', count: 1 },
  '50-50': { label: '50 / 50', cols: '1fr 1fr', count: 2 },
  '33-67': { label: '33 / 67', cols: '1fr 2fr', count: 2 },
  '67-33': { label: '67 / 33', cols: '2fr 1fr', count: 2 },
  '25-75': { label: '25 / 75', cols: '1fr 3fr', count: 2 },
  '75-25': { label: '75 / 25', cols: '3fr 1fr', count: 2 },
  '33-33-33': { label: '33 / 33 / 33', cols: '1fr 1fr 1fr', count: 3 },
  '25-50-25': { label: '25 / 50 / 25', cols: '1fr 2fr 1fr', count: 3 },
  '25-25-25-25': { label: '4 × 25', cols: '1fr 1fr 1fr 1fr', count: 4 },
} as const
export type RowPreset = keyof typeof ROW_PRESETS

/** Columns sit side by side from this breakpoint up and stack below it. */
const STACK = {
  sm: 'sm:[grid-template-columns:var(--cols)]',
  md: 'md:[grid-template-columns:var(--cols)]',
  lg: 'lg:[grid-template-columns:var(--cols)]',
  never: '[grid-template-columns:var(--cols)]',
} as const

const pick = <T extends Record<string, string>>(map: T, key: unknown, fallback: keyof T): string => map[(key as keyof T) in map ? (key as keyof T) : fallback]

/* ------------------------------------------------------------------ layout */

export type SlotLike = (props: { className?: string; style?: CSSProperties; as?: ElementType; minEmptyHeight?: number }) => ReactNode

export type SectionProps = {
  tone?: Tone
  width?: keyof typeof WIDTHS
  paddingY?: keyof typeof PAD_Y
  paddingX?: keyof typeof PAD_X
  marginY?: keyof typeof MARGIN_Y
  border?: keyof typeof BORDER
  rounded?: boolean
  fullBleed?: boolean
  anchor?: string
  backgroundImage?: MediaRef
  label?: string
}

export function SectionView({ p, content: Content, meta }: { p: SectionProps; content: SlotLike; meta: RenderMeta }) {
  const bg = mediaOf(p.backgroundImage, meta)
  const tone = pick(TONES, p.tone, 'none')
  return (
    <section
      id={p.anchor || undefined}
      aria-label={p.label || undefined}
      className={cx(
        'relative',
        p.fullBleed ? 'left-1/2 right-1/2 -mx-[50vw] w-screen' : '',
        pick(MARGIN_Y, p.marginY, 'md'),
        pick(BORDER, p.border, 'none'),
        p.rounded && !p.fullBleed ? 'overflow-hidden rounded-3xl' : '',
        tone,
      )}
    >
      {bg?.url ? (
        <>
          <Image src={bg.sizes?.hero?.url ?? bg.url} alt="" fill sizes="100vw" className="object-cover" />
          <span aria-hidden="true" className="absolute inset-0 bg-stone-950/55" />
        </>
      ) : null}
      <Content
        className={cx('relative mx-auto', pick(WIDTHS, p.width, 'default'), pick(PAD_Y, p.paddingY, tone ? 'lg' : 'none'), pick(PAD_X, p.paddingX, tone ? 'md' : 'none'), bg?.url ? 'text-white' : '')}
        minEmptyHeight={80}
      />
    </section>
  )
}

export type RowProps = { preset?: RowPreset; stackAt?: keyof typeof STACK; gap?: keyof typeof GAP; align?: keyof typeof ALIGN_ITEMS }

export function RowView({ p, columns: Columns }: { p: RowProps; columns: SlotLike }) {
  const preset = ROW_PRESETS[(p.preset ?? '50-50') as RowPreset] ?? ROW_PRESETS['50-50']
  return (
    <Columns
      className={cx('my-6 grid grid-cols-1', pick(STACK, p.stackAt, 'md'), pick(GAP, p.gap, 'md'), pick(ALIGN_ITEMS, p.align, 'start'))}
      style={{ '--cols': preset.cols } as CSSProperties}
      minEmptyHeight={60}
    />
  )
}

export type ColumnProps = { tone?: Tone; padding?: keyof typeof PAD_X; textAlign?: keyof typeof TEXT_ALIGN; border?: boolean; rounded?: boolean; verticalAlign?: 'start' | 'center' | 'end' }

export function ColumnView({ p, content: Content }: { p: ColumnProps; content: SlotLike }) {
  return (
    <Content
      className={cx(
      'flex h-full min-w-0 flex-col',
      p.verticalAlign === 'center' ? 'justify-center' : p.verticalAlign === 'end' ? 'justify-end' : 'justify-start',
      pick(TONES, p.tone, 'none'),
      pick(PAD_X, p.padding, 'none'),
      p.padding && p.padding !== 'none' ? 'py-6' : '',
      pick(TEXT_ALIGN, p.textAlign, 'left'),
      p.border ? 'border border-stone-200' : '',
      p.rounded ? 'rounded-2xl' : '',
      )}
      minEmptyHeight={60}
    />
  )
}

/* ------------------------------------------------------------------ text */

const HEADING_SIZE: Record<number, string> = {
  1: 'text-4xl leading-tight sm:text-5xl',
  2: 'text-3xl leading-tight',
  3: 'text-2xl leading-snug',
  4: 'text-xl',
  5: 'text-lg',
  6: 'text-base uppercase tracking-wide',
}

export function HeadingView({ id, text, level, align, anchor, meta }: { id: string; text?: string; level?: string | number; align?: keyof typeof TEXT_ALIGN; anchor?: string; meta: RenderMeta }) {
  const chosen = Math.min(6, Math.max(1, Number(level) || 2))
  const lvl = chosen === 1 && meta.demote.includes(id) ? 2 : chosen
  const Tag = `h${lvl}` as ElementType
  return (
    <Tag id={meta.anchors[id] ?? (anchor || undefined)} className={cx('mb-4 mt-6 scroll-mt-24 font-serif first:mt-0', HEADING_SIZE[chosen], pick(TEXT_ALIGN, align, 'left'))}>
      {text}
    </Tag>
  )
}

export function ParagraphView({ text, align, size }: { text?: string; align?: keyof typeof TEXT_ALIGN; size?: 'sm' | 'base' | 'lg' }) {
  if (!text) return null
  return <p className={cx('mb-4 whitespace-pre-line leading-relaxed', size === 'lg' ? 'text-lg' : size === 'sm' ? 'text-sm' : 'text-base', pick(TEXT_ALIGN, align, 'left'))}>{text}</p>
}

export const PROSE = 'prose prose-stone max-w-none prose-headings:font-serif prose-a:text-orange-800 [.text-white_&]:prose-invert [.text-stone-100_&]:prose-invert'

/** Rich text: a React node from the editor, or sanitised HTML from the database. */
export function RichTextView({ content }: { content?: ReactNode | string }) {
  if (typeof content === 'string') return content ? <div className={cx(PROSE, 'mb-4')} dangerouslySetInnerHTML={{ __html: content }} /> : null
  return <div className={cx(PROSE, 'mb-4')}>{content}</div>
}

const isExternal = (href: string) => /^https?:\/\//i.test(href)

/** Render-time guard (links are also checked on save): only http(s), mailto, tel, site paths and anchors. */
const SAFE_LINK = /^(https?:\/\/\S+|mailto:\S+|tel:[+\d\s()-]+|\/(?!\/)\S*|#[\w-]*)$/i

export function SmartLink({ href: raw, newTab, className, children }: { href: string; newTab?: boolean; className?: string; children: ReactNode }) {
  const href = SAFE_LINK.test(String(raw ?? '').trim()) ? String(raw).trim() : ''
  if (!href) return <span className={className}>{children}</span>
  if (newTab || isExternal(href) || /^(mailto|tel):/i.test(href) || href.startsWith('#')) {
    return (
      <a href={href} className={className} target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined}>
        {children}
      </a>
    )
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  )
}

export function LinkView({ label, href, newTab, arrow }: { label?: string; href?: string; newTab?: boolean; arrow?: boolean }) {
  return (
    <p className="mb-4">
      <SmartLink href={href ?? ''} newTab={newTab} className="font-medium text-orange-800 underline-offset-4 hover:underline">
        {label || href}
        {arrow ? ' →' : ''}
      </SmartLink>
    </p>
  )
}

const BUTTON = {
  primary: 'bg-orange-900 text-white hover:bg-orange-800',
  secondary: 'bg-stone-900 text-white hover:bg-stone-800',
  outline: 'border border-current bg-transparent hover:bg-stone-900/5',
  light: 'bg-white text-orange-900 hover:bg-orange-50',
} as const

export const buttonClass = (variant: unknown, size?: unknown) =>
  cx('inline-flex items-center justify-center rounded-full font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2', size === 'lg' ? 'px-7 py-3.5 text-base' : size === 'sm' ? 'px-4 py-2 text-sm' : 'px-6 py-3 text-sm', pick(BUTTON, variant, 'primary'))

export function ButtonView({ label, href, newTab, variant, size, align }: { label?: string; href?: string; newTab?: boolean; variant?: keyof typeof BUTTON; size?: 'sm' | 'md' | 'lg'; align?: keyof typeof JUSTIFY }) {
  return (
    <div className={cx('mb-4 flex', pick(JUSTIFY, align, 'left'))}>
      <SmartLink href={href ?? ''} newTab={newTab} className={buttonClass(variant, size)}>
        {label || 'Button'}
      </SmartLink>
    </div>
  )
}

export function ListView({ items, ordered, style }: { items?: { text?: string }[]; ordered?: boolean; style?: 'bullets' | 'checks' }) {
  const list = (items ?? []).filter((i) => i?.text)
  if (!list.length) return null
  const Tag = ordered ? 'ol' : 'ul'
  return (
    <Tag className={cx('mb-4 space-y-1.5 pl-6', ordered ? 'list-decimal' : style === 'checks' ? "list-none pl-0 [&>li]:before:mr-2 [&>li]:before:text-orange-800 [&>li]:before:content-['✓']" : 'list-disc')}>
      {list.map((it, i) => (
        <li key={i}>{it.text}</li>
      ))}
    </Tag>
  )
}

export function QuoteView({ quote, citation, source }: { quote?: string; citation?: string; source?: string }) {
  if (!quote) return null
  const safeCite = source && /^https?:\/\//i.test(source) ? source : undefined
  return (
    <figure className="my-6 border-l-4 border-[#b08d48] pl-5">
      <blockquote cite={safeCite} className="whitespace-pre-line font-serif text-xl italic leading-relaxed">
        {quote}
      </blockquote>
      {citation ? (
        <figcaption className="mt-2 text-sm opacity-80">
          — {safeCite ? <cite><a href={safeCite} className="underline">{citation}</a></cite> : <cite>{citation}</cite>}
        </figcaption>
      ) : null}
    </figure>
  )
}

export function DividerView({ style, spacing }: { style?: 'line' | 'dots' | 'ornament'; spacing?: 'sm' | 'md' | 'lg' }) {
  const my = spacing === 'sm' ? 'my-4' : spacing === 'lg' ? 'my-14' : 'my-8'
  if (style === 'ornament')
    return (
      <div role="separator" className={cx(my, 'flex items-center gap-4 text-[#b08d48]')}>
        <span className="h-px flex-1 bg-current opacity-50" />
        <span aria-hidden="true">✦</span>
        <span className="h-px flex-1 bg-current opacity-50" />
      </div>
    )
  return <hr className={cx(my, 'border-0', style === 'dots' ? 'h-1 bg-[radial-gradient(circle,currentColor_1px,transparent_1.5px)] bg-[length:10px_4px] opacity-40' : 'h-px bg-stone-300')} />
}

export function SpacerView({ size }: { size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' }) {
  const h = { xs: 'h-2', sm: 'h-4', md: 'h-8', lg: 'h-16', xl: 'h-24' }[size ?? 'md']
  return <div aria-hidden="true" className={h} />
}

/* ------------------------------------------------------------------ media */

export function mediaOf(ref: MediaRef | undefined, meta: RenderMeta): MediaInfo | null {
  if (!ref || typeof ref !== 'object' || !ref.id) return null
  return meta.media[ref.id] ?? (meta.editing ? ref : null)
}

const IMG_WIDTH = { small: 'max-w-sm', medium: 'max-w-2xl', wide: 'max-w-4xl', full: 'w-full' } as const
const IMG_SIZES = { small: '384px', medium: '(min-width: 768px) 672px, 100vw', wide: '(min-width: 1024px) 896px, 100vw', full: '(min-width: 1152px) 1152px, 100vw' } as const

export function Picture({ media, alt, size = 'full', priority, className, rounded = true, block }: { media: MediaInfo; alt: string; size?: keyof typeof IMG_WIDTH; priority?: boolean; className?: string; rounded?: boolean; block?: string }) {
  const src = media.sizes?.hero?.url ?? media.url
  if (!src) return null
  const width = media.sizes?.hero?.width ?? media.width ?? 1600
  const height = media.sizes?.hero?.height ?? media.height ?? 900
  return (
    <Image
      src={src}
      alt={alt}
      width={width}
      height={height}
      sizes={IMG_SIZES[size]}
      priority={priority}
      loading={priority ? undefined : 'lazy'}
      className={cx('h-auto w-full', rounded ? 'rounded-2xl' : '', className)}
      // Lets a performance finding (e.g. the LCP image) point back to the CMS block.
      data-block={block}
    />
  )
}

export function ImageView({ id, image, alt, decorative, caption, size, link, meta, figure }: { id: string; image?: MediaRef; alt?: string; decorative?: boolean; caption?: string; size?: keyof typeof IMG_WIDTH; link?: string; meta: RenderMeta; figure?: boolean }) {
  const m = mediaOf(image, meta)
  if (!m) return meta.editing ? <Placeholder>Choose an image</Placeholder> : null
  const text = decorative ? '' : alt || m.alt || ''
  const pic = <Picture media={m} alt={text} size={size} priority={meta.lcpBlock === id} block={id} />
  const body = link ? <SmartLink href={link}>{pic}</SmartLink> : pic
  if (!caption && !figure) return <div className={cx('mx-auto mb-6', pick(IMG_WIDTH, size, 'full'))}>{body}</div>
  return (
    <figure className={cx('mx-auto mb-6', pick(IMG_WIDTH, size, 'full'))}>
      {body}
      {caption ? <figcaption className="mt-2 text-center text-sm opacity-75">{caption}</figcaption> : null}
    </figure>
  )
}

export function GalleryView({ images, columns, meta }: { images?: { image?: MediaRef; alt?: string; caption?: string }[]; columns?: '2' | '3' | '4'; meta: RenderMeta }) {
  const items = (images ?? []).map((it) => ({ ...it, m: mediaOf(it?.image, meta) })).filter((it) => it.m)
  if (!items.length) return meta.editing ? <Placeholder>Add gallery images</Placeholder> : null
  const cols = { '2': 'sm:grid-cols-2', '3': 'sm:grid-cols-2 lg:grid-cols-3', '4': 'grid-cols-2 lg:grid-cols-4' }[columns ?? '3']
  return (
    <ul className={cx('mb-6 grid grid-cols-1 gap-4', cols)}>
      {items.map((it, i) => (
        <li key={i}>
          <figure>
            <Image
              src={it.m!.sizes?.card?.url ?? it.m!.url ?? ''}
              alt={it.alt || it.m!.alt || ''}
              width={it.m!.sizes?.card?.width ?? 640}
              height={it.m!.sizes?.card?.height ?? 400}
              sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
              loading="lazy"
              className="aspect-[16/10] w-full rounded-xl object-cover"
            />
            {it.caption ? <figcaption className="mt-1.5 text-sm opacity-75">{it.caption}</figcaption> : null}
          </figure>
        </li>
      ))}
    </ul>
  )
}

export function VideoView({ url, title, poster, meta }: { url?: string; title?: string; poster?: MediaRef; meta: RenderMeta }) {
  if (!url) return meta.editing ? <Placeholder>Add a YouTube, Vimeo or MP4 link</Placeholder> : null
  const m = mediaOf(poster, meta)
  return (
    <div className="mb-6">
      <VideoFacade url={url} title={title || 'Video'} poster={m ? (m.sizes?.hero?.url ?? m.url ?? null) : null} preview={meta.editing} />
    </div>
  )
}

/* ------------------------------------------------------------------ structured */

export function TableView({ caption, data, headerRow, headerColumn }: { caption?: string; data?: string; headerRow?: boolean; headerColumn?: boolean }) {
  const rows = String(data ?? '')
    .split('\n')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => r.split('|').map((c) => c.trim()))
  if (!rows.length) return null
  const head = headerRow ? rows[0] : null
  const body = headerRow ? rows.slice(1) : rows
  return (
    <div className="mb-6 overflow-x-auto rounded-xl border border-stone-200" role="region" aria-label={caption || 'Table'} tabIndex={0}>
      <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
        {caption ? <caption className="px-4 py-2 text-left font-medium">{caption}</caption> : null}
        {head ? (
          <thead className="bg-stone-100 text-stone-900">
            <tr>
              {head.map((c, i) => (
                <th key={i} scope="col" className="px-4 py-2.5 font-semibold">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {body.map((r, i) => (
            <tr key={i} className="border-t border-stone-200">
              {r.map((c, j) =>
                headerColumn && j === 0 ? (
                  <th key={j} scope="row" className="px-4 py-2.5 font-semibold">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="px-4 py-2.5">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Native <details>: keyboard and screen-reader friendly with no JavaScript. */
export function AccordionView({ heading, items, openFirst }: { heading?: string; items?: { question?: string; answer?: string }[]; openFirst?: boolean }) {
  const list = (items ?? []).filter((i) => i?.question)
  if (!list.length) return null
  return (
    <div className="mb-6">
      {heading ? <h2 className="mb-4 font-serif text-3xl">{heading}</h2> : null}
      <div className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white text-stone-800">
        {list.map((it, i) => (
          <details key={i} open={openFirst && i === 0} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
              {it.question}
              <span aria-hidden="true" className="text-orange-800 transition group-open:rotate-45">
                +
              </span>
            </summary>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-stone-600">{it.answer}</p>
          </details>
        ))}
      </div>
    </div>
  )
}

export type HeroProps = {
  eyebrow?: string
  heading?: string
  useSiteName?: boolean
  subheading?: string
  useTagline?: boolean
  headingLevel?: '1' | '2'
  tone?: 'gradient' | 'ivory' | 'charcoal'
  layout?: 'stacked' | 'split'
  image?: MediaRef
  imageAlt?: string
  imageDecorative?: boolean
  buttonLabel?: string
  buttonHref?: string
  secondaryLabel?: string
  secondaryHref?: string
}

const HERO_TONE = {
  gradient: 'bg-gradient-to-br from-orange-900 via-orange-800 to-rose-800 text-white',
  ivory: 'bg-[#fbf7ee] text-stone-900 border border-[#eadfc4]',
  charcoal: 'bg-stone-900 text-stone-50',
} as const

export function HeroView({ id, p, meta }: { id: string; p: HeroProps; meta: RenderMeta }) {
  const lvl = String(p.headingLevel ?? '1') === '1' && !meta.demote.includes(id) ? 1 : 2
  const Tag = `h${lvl}` as ElementType
  const heading = p.useSiteName ? meta.siteName : p.heading
  const sub = p.useTagline ? meta.tagline : p.subheading
  const tone = (p.tone ?? 'gradient') as keyof typeof HERO_TONE
  const dark = tone !== 'ivory'
  const m = mediaOf(p.image, meta)
  const split = p.layout === 'split' && m
  return (
    <section className={cx('my-6 overflow-hidden rounded-3xl px-6 py-14 sm:px-12', pick(HERO_TONE, tone, 'gradient'), split ? 'grid items-center gap-10 md:grid-cols-2' : '')}>
      <div>
        {p.eyebrow ? <p className={cx('mb-3 text-sm font-semibold uppercase tracking-widest', dark ? 'text-orange-100/90' : 'text-[#8a6a2f]')}>{p.eyebrow}</p> : null}
        <Tag className="max-w-3xl font-serif text-4xl leading-tight sm:text-5xl">{heading}</Tag>
        {sub ? <p className={cx('mt-4 max-w-2xl text-lg', dark ? 'text-orange-50/90' : 'text-stone-700')}>{sub}</p> : null}
        {p.buttonLabel || p.secondaryLabel ? (
          <div className="mt-8 flex flex-wrap gap-3">
            {p.buttonLabel ? (
              <SmartLink href={p.buttonHref ?? ''} className={buttonClass(dark ? 'light' : 'primary')}>
                {p.buttonLabel}
              </SmartLink>
            ) : null}
            {p.secondaryLabel ? (
              <SmartLink href={p.secondaryHref ?? ''} className={buttonClass('outline')}>
                {p.secondaryLabel}
              </SmartLink>
            ) : null}
          </div>
        ) : null}
      </div>
      {split && m ? <Picture media={m} alt={p.imageDecorative ? '' : p.imageAlt || m.alt || ''} size="medium" priority={meta.lcpBlock === id} block={id} /> : null}
    </section>
  )
}

export function CtaView({ heading, text, buttonLabel, buttonHref, tone }: { heading?: string; text?: string; buttonLabel?: string; buttonHref?: string; tone?: Tone }) {
  const t = (tone ?? 'gold') as Tone
  const dark = t === 'charcoal' || t === 'antique'
  return (
    <aside className={cx('my-8 flex flex-col items-start gap-5 rounded-3xl px-6 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-10', pick(TONES, t, 'gold'))}>
      <div>
        {heading ? <h2 className="font-serif text-3xl leading-tight">{heading}</h2> : null}
        {text ? <p className="mt-2 max-w-xl opacity-90">{text}</p> : null}
      </div>
      {buttonLabel ? (
        <SmartLink href={buttonHref ?? ''} className={buttonClass(dark ? 'light' : 'primary', 'lg')}>
          {buttonLabel}
        </SmartLink>
      ) : null}
    </aside>
  )
}

export function PostGridView({ heading, cards, showAll, editingNote }: { heading?: string; cards: CardData[]; showAll?: boolean; editingNote?: string }) {
  return (
    <section className="my-10" aria-label={heading || 'Latest stories'}>
      {heading || showAll ? (
        <div className="mb-6 flex items-baseline justify-between gap-4">
          {heading ? <h2 className="font-serif text-3xl">{heading}</h2> : <span />}
          {showAll ? (
            <Link href="/blog" className="text-sm font-medium text-orange-800 hover:underline">
              All posts →
            </Link>
          ) : null}
        </div>
      ) : null}
      {editingNote ? <Placeholder>{editingNote}</Placeholder> : null}
      {cards.length ? (
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <PostCard key={c.id} post={c} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-stone-300 p-10 text-center text-stone-500">No posts published yet.</p>
      )}
    </section>
  )
}

const FORM_WIDTH = { narrow: 'max-w-xl', medium: 'max-w-3xl', full: 'max-w-none' } as const

/** Section heading, intro and width around a form; the form itself comes from the Forms module. */
export function FormFrame({ heading, description, width, children }: { heading?: string; description?: string; width?: keyof typeof FORM_WIDTH; children: ReactNode }) {
  return (
    <div className={cx('mx-auto my-6 w-full', pick(FORM_WIDTH, width, 'full'))}>
      {heading ? <h2 className="mb-2 font-serif text-3xl">{heading}</h2> : null}
      {description ? <p className="mb-4 whitespace-pre-line opacity-90">{description}</p> : null}
      {children}
    </div>
  )
}

export function TocView({ title, toc }: { title?: string; toc: TocItem[] }) {
  if (!toc.length) return null
  return (
    <nav aria-label={title || 'On this page'} className="my-6 rounded-2xl border border-stone-200 bg-white p-5 text-stone-800">
      <p className="mb-2 font-semibold">{title || 'On this page'}</p>
      <ol className="space-y-1 text-sm">
        {toc.map((t) => (
          <li key={t.anchor} className={t.level === 3 ? 'pl-4' : ''}>
            <a href={`#${t.anchor}`} className="text-orange-800 hover:underline">
              {t.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Sanitised on save and again before render (see site-pages/sanitize). */
export function HtmlView({ html }: { html?: string }) {
  return html ? <div className={cx(PROSE, 'mb-4')} dangerouslySetInnerHTML={{ __html: html }} /> : null
}

export function Placeholder({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'warn' }) {
  return (
    <div className={cx('my-2 rounded-xl border border-dashed px-4 py-6 text-center text-sm', tone === 'warn' ? 'border-amber-500 bg-amber-50 text-amber-900' : 'border-stone-300 text-stone-500')}>
      {children}
    </div>
  )
}

export function Breadcrumbs({ items }: { items: { name: string; href: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-6 text-sm text-stone-500">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={it.href} className="flex items-center gap-1.5">
            {i > 0 ? <span aria-hidden="true">›</span> : null}
            {i === items.length - 1 ? (
              <span aria-current="page" className="text-stone-700">
                {it.name}
              </span>
            ) : (
              <Link href={it.href} className="hover:text-orange-800 hover:underline">
                {it.name}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
