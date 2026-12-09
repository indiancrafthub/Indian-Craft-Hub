/**
 * The page-builder component config, shared by the editor (Puck) and the live renderer. Blocks
 * that need data (latest posts, forms, the blog listing, legacy rich text) get it through
 * adapters: the server passes data-fetching components, the editor passes client previews.
 */
import type { ComponentConfig, Config, Field } from '@puckeditor/core'
import type { ReactNode } from 'react'

import { ROW_PRESETS } from './ui'
import * as UI from './ui'
import { emptyMeta, type MediaRef, type RenderMeta } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */
type P = Record<string, any>
type RenderArgs = P & { id: string; puck: { metadata: Partial<RenderMeta>; isEditing: boolean } }

export type BlockAdapters = {
  LatestPosts: (p: { id: string; heading?: string; count?: number; showAll?: boolean; meta: RenderMeta }) => ReactNode
  Form: (p: { id: string; formId?: number | null; heading?: string; description?: string; width?: 'narrow' | 'medium' | 'full'; meta: RenderMeta }) => ReactNode
  PostListing: (p: { id: string; meta: RenderMeta }) => ReactNode
  LegacyContent: (p: { id: string; meta: RenderMeta }) => ReactNode
  /** Editor-only field widgets; the server never renders fields. */
  fields?: { media?: Field; form?: Field; richtext?: Field; html?: Field }
  /** Owner/Admin may edit the advanced HTML block. */
  canHtml?: boolean
  role?: string
}

const meta = (props: RenderArgs): RenderMeta => emptyMeta(props.puck?.metadata ?? {})

const yesNo = (label: string): Field => ({ type: 'radio', label, options: [{ label: 'Yes', value: true }, { label: 'No', value: false }] })
const select = (label: string, options: [string, string][]): Field => ({ type: 'select', label, options: options.map(([value, l]) => ({ value, label: l })) })
const text = (label: string, placeholder?: string): Field => ({ type: 'text', label, placeholder })
const area = (label: string, placeholder?: string): Field => ({ type: 'textarea', label, placeholder })

const TONE_OPTIONS: [string, string][] = [['none', 'None'], ['white', 'White'], ['ivory', 'Warm ivory'], ['gold', 'Antique gold (light)'], ['charcoal', 'Charcoal'], ['antique', 'Antique gold (deep)']]
const ALIGN: [string, string][] = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]

export const CATEGORY_LABELS = { layout: 'Layout', text: 'Text', media: 'Media', structure: 'Lists, tables & FAQ', marketing: 'Hero & calls to action', dynamic: 'Posts & forms', advanced: 'Advanced' }

export function buildConfig(a: BlockAdapters): Config {
  const mediaField: Field = a.fields?.media ?? { type: 'custom', label: 'Image', render: () => null as any }
  const formField: Field = a.fields?.form ?? { type: 'custom', label: 'Form', render: () => null as any }
  const richField: Field = a.fields?.richtext ?? { type: 'richtext', label: 'Text' }

  const components: Record<string, ComponentConfig<any>> = {
    Section: {
      label: 'Section',
      fields: {
        content: { type: 'slot', disallow: ['Section', 'Column'] },
        label: text('Section name (for screen readers, optional)'),
        tone: select('Background', TONE_OPTIONS),
        backgroundImage: { ...mediaField, label: 'Background image (optional)' } as Field,
        width: select('Content width', [['narrow', 'Narrow (text)'], ['default', 'Default'], ['wide', 'Wide'], ['full', 'Full']]),
        fullBleed: yesNo('Stretch background to the screen edges'),
        paddingY: select('Padding top & bottom', [['none', 'None'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large'], ['xl', 'Extra large']]),
        paddingX: select('Padding left & right', [['none', 'None'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]),
        marginY: select('Space around section', [['none', 'None'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]),
        border: select('Border', [['none', 'None'], ['top', 'Top line'], ['bottom', 'Bottom line'], ['box', 'Box']]),
        rounded: yesNo('Rounded corners'),
        anchor: text('Anchor id (for #links)', 'e.g. visit-us'),
      },
      defaultProps: { content: [], tone: 'none', width: 'default', fullBleed: false, paddingY: 'md', paddingX: 'none', marginY: 'md', border: 'none', rounded: false, label: '', anchor: '' },
      render: (p: RenderArgs) => <UI.SectionView p={p as UI.SectionProps} content={p.content} meta={meta(p)} />,
    },
    Row: {
      label: 'Row (columns)',
      fields: {
        preset: select('Columns', Object.entries(ROW_PRESETS).map(([k, v]) => [k, v.label])),
        stackAt: select('Side by side from', [['sm', 'Small screens (640px)'], ['md', 'Tablets (768px)'], ['lg', 'Laptops (1024px)'], ['never', 'Always (never stack)']]),
        gap: select('Gap', [['none', 'None'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]),
        align: select('Vertical alignment', [['start', 'Top'], ['center', 'Middle'], ['end', 'Bottom'], ['stretch', 'Stretch']]),
        columns: { type: 'slot', allow: ['Column'] },
      },
      defaultProps: { preset: '50-50', stackAt: 'md', gap: 'md', align: 'start', columns: [] },
      // Keep exactly one Column per preset column. Content from removed columns moves to the last one.
      resolveData: ({ props }: { props: P }) => {
        const count = ROW_PRESETS[props.preset as keyof typeof ROW_PRESETS]?.count ?? 2
        const cols: P[] = Array.isArray(props.columns) ? [...props.columns] : []
        if (cols.length === count) return { props }
        while (cols.length < count) cols.push({ type: 'Column', props: { id: `Column-${crypto.randomUUID()}`, content: [], tone: 'none', padding: 'none', textAlign: 'left', border: false, rounded: false, verticalAlign: 'start' } })
        if (cols.length > count) {
          const extra = cols.splice(count)
          const last = cols[count - 1]
          last.props = { ...last.props, content: [...(last.props.content ?? []), ...extra.flatMap((c) => c.props?.content ?? [])] }
        }
        return { props: { ...props, columns: cols } }
      },
      render: (p: RenderArgs) => <UI.RowView p={p as UI.RowProps} columns={p.columns} />,
    },
    Column: {
      label: 'Column',
      fields: {
        content: { type: 'slot', disallow: ['Section', 'Row', 'Column', 'Hero'] },
        tone: select('Background', TONE_OPTIONS),
        padding: select('Padding', [['none', 'None'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]),
        textAlign: select('Text alignment', ALIGN),
        verticalAlign: select('Vertical alignment', [['start', 'Top'], ['center', 'Middle'], ['end', 'Bottom']]),
        border: yesNo('Border'),
        rounded: yesNo('Rounded corners'),
      },
      defaultProps: { content: [], tone: 'none', padding: 'none', textAlign: 'left', verticalAlign: 'start', border: false, rounded: false },
      render: (p: RenderArgs) => <UI.ColumnView p={p as UI.ColumnProps} content={p.content} />,
    },

    Heading: {
      label: 'Heading',
      fields: {
        text: { type: 'text', label: 'Heading', contentEditable: true },
        level: select('Level', [['1', 'H1 (page heading)'], ['2', 'H2'], ['3', 'H3'], ['4', 'H4'], ['5', 'H5'], ['6', 'H6']]),
        align: select('Alignment', ALIGN),
        anchor: text('Anchor id (optional)'),
      },
      defaultProps: { text: 'Heading', level: '2', align: 'left', anchor: '' },
      render: (p: RenderArgs) => <UI.HeadingView id={p.id} text={p.text} level={p.level} align={p.align} anchor={p.anchor} meta={meta(p)} />,
    },
    Paragraph: {
      label: 'Paragraph',
      fields: { text: { type: 'textarea', label: 'Text', contentEditable: true }, size: select('Size', [['base', 'Normal'], ['lg', 'Large (intro)'], ['sm', 'Small']]), align: select('Alignment', ALIGN) },
      defaultProps: { text: 'Write something…', size: 'base', align: 'left' },
      render: (p: RenderArgs) => <UI.ParagraphView text={p.text} size={p.size} align={p.align} />,
    },
    RichText: {
      label: 'Rich text',
      fields: { content: richField },
      defaultProps: { content: '<p>Start writing. Select text for <strong>bold</strong>, <em>italic</em>, links, lists and more.</p>' },
      render: (p: RenderArgs) => <UI.RichTextView content={p.content} />,
    },
    Link: {
      label: 'Link',
      fields: { label: text('Link text'), href: text('URL', '/our-story or https://…'), newTab: yesNo('Open in a new tab'), arrow: yesNo('Show arrow') },
      defaultProps: { label: 'Read more', href: '/', newTab: false, arrow: true },
      render: (p: RenderArgs) => <UI.LinkView label={p.label} href={p.href} newTab={p.newTab} arrow={p.arrow} />,
    },
    Button: {
      label: 'Button',
      fields: {
        label: text('Button text'),
        href: text('URL', '/contact'),
        variant: select('Style', [['primary', 'Primary'], ['secondary', 'Charcoal'], ['outline', 'Outline'], ['light', 'Light (on dark)']]),
        size: select('Size', [['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]),
        align: select('Alignment', ALIGN),
        newTab: yesNo('Open in a new tab'),
      },
      defaultProps: { label: 'Get in touch', href: '/contact', variant: 'primary', size: 'md', align: 'left', newTab: false },
      render: (p: RenderArgs) => <UI.ButtonView {...(p as any)} />,
    },
    List: {
      label: 'List',
      fields: {
        items: { type: 'array', label: 'Items', arrayFields: { text: { type: 'text' } }, getItemSummary: (it: P) => it?.text || 'Item', defaultItemProps: { text: 'List item' } },
        ordered: yesNo('Numbered list'),
        style: select('Bullet style', [['bullets', 'Bullets'], ['checks', 'Check marks']]),
      },
      defaultProps: { items: [{ text: 'First point' }, { text: 'Second point' }], ordered: false, style: 'bullets' },
      render: (p: RenderArgs) => <UI.ListView items={p.items} ordered={p.ordered} style={p.style} />,
    },
    Quote: {
      label: 'Quote',
      fields: { quote: area('Quote'), citation: text('Citation (who said it)'), source: text('Source URL (optional)') },
      defaultProps: { quote: 'A memorable line.', citation: '', source: '' },
      render: (p: RenderArgs) => <UI.QuoteView quote={p.quote} citation={p.citation} source={p.source} />,
    },
    Divider: {
      label: 'Divider',
      fields: { style: select('Style', [['line', 'Line'], ['dots', 'Dots'], ['ornament', 'Ornament']]), spacing: select('Spacing', [['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]) },
      defaultProps: { style: 'line', spacing: 'md' },
      render: (p: RenderArgs) => <UI.DividerView style={p.style} spacing={p.spacing} />,
    },
    Spacer: {
      label: 'Spacer',
      fields: { size: select('Height', [['xs', 'Extra small'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large'], ['xl', 'Extra large']]) },
      defaultProps: { size: 'md' },
      render: (p: RenderArgs) => <UI.SpacerView size={p.size} />,
    },

    Image: {
      label: 'Image',
      fields: {
        image: mediaField,
        alt: text('Alt text (leave empty to use the library alt text)'),
        decorative: yesNo('Decorative (screen readers skip it)'),
        caption: text('Caption (optional)'),
        size: select('Width', [['small', 'Small'], ['medium', 'Medium'], ['wide', 'Wide'], ['full', 'Full']]),
        link: text('Link (optional)'),
      },
      defaultProps: { image: null, alt: '', decorative: false, caption: '', size: 'full', link: '' },
      render: (p: RenderArgs) => <UI.ImageView id={p.id} image={p.image as MediaRef} alt={p.alt} decorative={p.decorative} caption={p.caption} size={p.size} link={p.link} meta={meta(p)} />,
    },
    Figure: {
      label: 'Figure',
      fields: { image: mediaField, alt: text('Alt text'), caption: area('Caption'), size: select('Width', [['medium', 'Medium'], ['wide', 'Wide'], ['full', 'Full']]) },
      defaultProps: { image: null, alt: '', caption: 'Figure caption', size: 'wide' },
      render: (p: RenderArgs) => <UI.ImageView id={p.id} image={p.image as MediaRef} alt={p.alt} caption={p.caption} size={p.size} meta={meta(p)} figure />,
    },
    Gallery: {
      label: 'Gallery',
      fields: {
        images: { type: 'array', label: 'Images', arrayFields: { image: mediaField, alt: text('Alt text'), caption: text('Caption') }, getItemSummary: (it: P, i?: number) => it?.alt || it?.image?.alt || `Image ${(i ?? 0) + 1}`, defaultItemProps: { image: null, alt: '', caption: '' } },
        columns: select('Columns', [['2', '2'], ['3', '3'], ['4', '4']]),
      },
      defaultProps: { images: [], columns: '3' },
      render: (p: RenderArgs) => <UI.GalleryView images={p.images} columns={p.columns} meta={meta(p)} />,
    },
    Video: {
      label: 'Video',
      fields: { url: text('YouTube, Vimeo or .mp4 link'), title: text('Title (for accessibility)'), poster: { ...mediaField, label: 'Poster image (optional)' } as Field },
      defaultProps: { url: '', title: '', poster: null },
      render: (p: RenderArgs) => <UI.VideoView url={p.url} title={p.title} poster={p.poster} meta={meta(p)} />,
    },

    Table: {
      label: 'Table',
      fields: {
        caption: text('Caption'),
        data: area('Rows: one per line, cells separated by |', 'Name | Price\nSalt | ₹40'),
        headerRow: yesNo('First row is a header'),
        headerColumn: yesNo('First column is a header'),
      },
      defaultProps: { caption: '', data: 'Item | Detail\nFirst | Something\nSecond | Something else', headerRow: true, headerColumn: false },
      render: (p: RenderArgs) => <UI.TableView caption={p.caption} data={p.data} headerRow={p.headerRow} headerColumn={p.headerColumn} />,
    },
    Accordion: {
      label: 'Accordion / FAQ',
      fields: {
        heading: text('Heading (optional)'),
        items: { type: 'array', label: 'Questions', arrayFields: { question: text('Question'), answer: area('Answer') }, getItemSummary: (it: P) => it?.question || 'Question', defaultItemProps: { question: 'New question', answer: '' } },
        openFirst: yesNo('Open the first item'),
        faqSchema: yesNo('Add FAQ structured data (FAQPage)'),
      },
      defaultProps: { heading: '', items: [{ question: 'A common question?', answer: 'A clear answer.' }], openFirst: false, faqSchema: false },
      render: (p: RenderArgs) => <UI.AccordionView heading={p.heading} items={p.items} openFirst={p.openFirst} />,
    },
    TableOfContents: {
      label: 'Table of contents',
      fields: { title: text('Title') },
      defaultProps: { title: 'On this page' },
      render: (p: RenderArgs) => {
        const m = meta(p)
        return <>{m.toc.length || !m.editing ? <UI.TocView title={p.title} toc={m.toc} /> : <UI.Placeholder>Lists the H2 and H3 headings on this page.</UI.Placeholder>}</>
      },
    },

    Hero: {
      label: 'Hero / banner',
      fields: {
        eyebrow: text('Eyebrow (small text above)'),
        useSiteName: yesNo('Use the site name as the heading'),
        heading: text('Heading'),
        headingLevel: select('Heading level', [['1', 'H1 (page heading)'], ['2', 'H2']]),
        useTagline: yesNo('Use the site tagline as the text'),
        subheading: area('Text'),
        tone: select('Style', [['gradient', 'Warm gradient'], ['ivory', 'Ivory'], ['charcoal', 'Charcoal']]),
        layout: select('Layout', [['stacked', 'Text only'], ['split', 'Text and image']]),
        image: mediaField,
        imageAlt: text('Image alt text'),
        imageDecorative: yesNo('Image is decorative'),
        buttonLabel: text('Button text'),
        buttonHref: text('Button URL'),
        secondaryLabel: text('Second button text'),
        secondaryHref: text('Second button URL'),
      },
      defaultProps: { eyebrow: '', useSiteName: false, heading: 'A clear, welcoming headline', headingLevel: '1', useTagline: false, subheading: '', tone: 'gradient', layout: 'stacked', image: null, imageAlt: '', imageDecorative: false, buttonLabel: '', buttonHref: '', secondaryLabel: '', secondaryHref: '' },
      render: (p: RenderArgs) => <UI.HeroView id={p.id} p={p as UI.HeroProps} meta={meta(p)} />,
    },
    CTA: {
      label: 'Call to action',
      fields: { heading: text('Heading'), text: area('Text'), buttonLabel: text('Button text'), buttonHref: text('Button URL'), tone: select('Background', TONE_OPTIONS.filter(([v]) => v !== 'none')) },
      defaultProps: { heading: 'Ready to talk?', text: '', buttonLabel: 'Contact us', buttonHref: '/contact', tone: 'gold' },
      render: (p: RenderArgs) => <UI.CtaView heading={p.heading} text={p.text} buttonLabel={p.buttonLabel} buttonHref={p.buttonHref} tone={p.tone} />,
    },

    LatestPosts: {
      label: 'Latest posts',
      fields: { heading: text('Heading'), count: select('Number of posts', [['3', '3'], ['6', '6'], ['9', '9']]), showAll: yesNo('Show "All posts" link') },
      defaultProps: { heading: 'Latest stories', count: '3', showAll: true },
      render: (p: RenderArgs) => <>{a.LatestPosts({ id: p.id, heading: p.heading, count: Number(p.count) || 3, showAll: p.showAll, meta: meta(p) })}</>,
    },
    Form: {
      label: 'Form',
      fields: {
        formId: formField,
        heading: text('Section heading (optional)'),
        description: area('Description (optional)'),
        width: select('Width', [['narrow', 'Narrow'], ['medium', 'Medium'], ['full', 'Full column']]),
      },
      defaultProps: { formId: null, heading: '', description: '', width: 'full' },
      render: (p: RenderArgs) => <>{a.Form({ id: p.id, formId: p.formId ? Number(p.formId) : null, heading: p.heading, description: p.description, width: p.width, meta: meta(p) })}</>,
    },
    PostListing: {
      label: 'Blog article listing',
      fields: { note: { type: 'custom', label: 'Article listing', render: () => <p style={{ fontSize: 13 }}>Shows the blog posts with the pagination or "Load more" mode from Settings. Only one listing is shown.</p> } as Field },
      defaultProps: {},
      permissions: { duplicate: false },
      render: (p: RenderArgs) => <>{a.PostListing({ id: p.id, meta: meta(p) })}</>,
    },
    Html: {
      label: 'Advanced HTML',
      fields: { html: a.fields?.html ?? area('HTML (sanitised: no scripts, styles, iframes or forms)') },
      defaultProps: { html: '<p>Custom markup</p>' },
      permissions: a.canHtml ? {} : { edit: false, duplicate: false, insert: false, drag: true },
      render: (p: RenderArgs) => <UI.HtmlView html={p.html} />,
    },
    LegacyContent: {
      label: 'Original rich text',
      fields: { note: { type: 'custom', label: 'Original content', render: () => <p style={{ fontSize: 13 }}>The page’s original rich-text content, shown unchanged. Move it, or delete it once rebuilt with blocks.</p> } as Field },
      defaultProps: {},
      permissions: { duplicate: false },
      render: (p: RenderArgs) => <>{a.LegacyContent({ id: p.id, meta: meta(p) })}</>,
    },
  }

  const role = a.role ?? 'standard'
  const dynamic = ['Form', role === 'blog' ? 'PostListing' : 'LatestPosts']
  return {
    root: {
      fields: {
        titleDisplay: select('Page H1', [['template', 'Show the page title as the H1'], ['block', 'A Heading or Hero block on the page is the H1']]),
        breadcrumbs: yesNo('Show breadcrumbs'),
      },
      defaultProps: { titleDisplay: 'template', breadcrumbs: true },
      render: ({ children }: { children: ReactNode }) => <>{children}</>,
    },
    categories: {
      layout: { title: CATEGORY_LABELS.layout, components: ['Section', 'Row', 'Column'] },
      text: { title: CATEGORY_LABELS.text, components: ['Heading', 'Paragraph', 'RichText', 'Link', 'Button', 'Quote', 'Divider', 'Spacer'] },
      media: { title: CATEGORY_LABELS.media, components: ['Image', 'Figure', 'Gallery', 'Video'] },
      structure: { title: CATEGORY_LABELS.structure, components: ['List', 'Table', 'Accordion', 'TableOfContents'] },
      marketing: { title: CATEGORY_LABELS.marketing, components: ['Hero', 'CTA'] },
      dynamic: { title: CATEGORY_LABELS.dynamic, components: dynamic },
      advanced: { title: CATEGORY_LABELS.advanced, components: a.canHtml ? ['Html'] : [], visible: Boolean(a.canHtml) },
      other: { visible: false },
    },
    components,
  } as unknown as Config
}
