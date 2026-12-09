/**
 * Built-in starting layouts for new pages. Every use creates fresh block ids (an independent copy).
 */
import { emptyLayout, LAYOUT_VERSION, type LayoutData, type LayoutNode } from './layout'

let seq = 0
const id = (type: string) => `${type}-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${seq++}`}`
const n = (type: string, props: Record<string, unknown> = {}): LayoutNode => ({ type, props: { id: id(type), ...props } })
const column = (...content: LayoutNode[]) => n('Column', { content, tone: 'none', padding: 'none', textAlign: 'left', verticalAlign: 'start', border: false, rounded: false })
const row = (preset: string, ...cols: LayoutNode[]) => n('Row', { preset, stackAt: 'md', gap: 'md', align: 'start', columns: cols })
const section = (content: LayoutNode[], extra: Record<string, unknown> = {}) =>
  n('Section', { content, tone: 'none', width: 'default', fullBleed: false, paddingY: 'md', paddingX: 'none', marginY: 'md', border: 'none', rounded: false, label: '', anchor: '', backgroundImage: null, ...extra })
const heading = (text: string, level = '2') => n('Heading', { text, level, align: 'left', anchor: '' })
const para = (text: string, size = 'base') => n('Paragraph', { text, size, align: 'left' })

export const STARTERS = [
  { value: 'blank', label: 'Blank page', description: 'Start from an empty canvas.' },
  { value: 'story', label: 'Our story', description: 'Introduction, image and text side by side, a quote and a call to action.' },
  { value: 'faq', label: 'FAQ', description: 'Introduction and questions with FAQ structured data.' },
  { value: 'about', label: 'About', description: 'Mission, three values and a call to action.' },
  { value: 'contact', label: 'Contact', description: 'Contact details beside a form (33 / 67).' },
] as const
export type StarterKey = (typeof STARTERS)[number]['value'] | 'home' | 'blog'

export function starterLayout(key: StarterKey, opts: { contactFormId?: number | null } = {}): LayoutData {
  const base = (role: string, content: LayoutNode[], root: Record<string, unknown> = {}): LayoutData => ({ ...emptyLayout(role), v: LAYOUT_VERSION, root: { props: { ...emptyLayout(role).root.props, ...root } }, content })
  switch (key) {
    case 'home':
      return base(
        'home',
        [
          n('Hero', { eyebrow: '', useSiteName: true, heading: '', headingLevel: '1', useTagline: true, subheading: '', tone: 'gradient', layout: 'stacked', image: null, imageAlt: '', imageDecorative: false, buttonLabel: 'Read the blog', buttonHref: '/blog', secondaryLabel: '', secondaryHref: '' }),
          n('LatestPosts', { heading: 'Latest stories', count: '6', showAll: true }),
        ],
        { titleDisplay: 'block', breadcrumbs: false },
      )
    case 'blog':
      return base('blog', [n('PostListing', {})])
    case 'story':
      return base('standard', [
        section([para('Tell visitors who you are and why you started, in two or three warm sentences.', 'lg')]),
        row('50-50', column(n('Image', { image: null, alt: '', decorative: false, caption: '', size: 'full', link: '' })), column(heading('Where we began'), para('Share the moment the idea took shape, the people involved and what you care about.'))),
        n('Quote', { quote: 'A line that captures your philosophy.', citation: 'Founder', source: '' }),
        n('CTA', { heading: 'Come and say hello', text: 'We would love to hear from you.', buttonLabel: 'Contact us', buttonHref: '/contact', tone: 'gold' }),
      ])
    case 'faq':
      return base('standard', [
        para('Answers to the questions we hear most often. Can’t find yours? Get in touch.', 'lg'),
        n('Accordion', { heading: '', openFirst: true, faqSchema: true, items: [{ question: 'How long does delivery take?', answer: 'Write a clear, complete answer here.' }, { question: 'Can I return an item?', answer: 'Explain the policy in plain words.' }] }),
        n('CTA', { heading: 'Still have a question?', text: '', buttonLabel: 'Contact us', buttonHref: '/contact', tone: 'ivory' }),
      ])
    case 'about':
      return base('about', [
        section([para('What you do, for whom, and what makes it special.', 'lg')]),
        row('33-33-33', column(heading('Craft', '3'), para('A value or promise.')), column(heading('Care', '3'), para('A value or promise.')), column(heading('Community', '3'), para('A value or promise.'))),
        n('CTA', { heading: 'Work with us', text: '', buttonLabel: 'Get in touch', buttonHref: '/contact', tone: 'gold' }),
      ])
    case 'contact':
      return base('contact', [
        para('Questions, orders or collaborations: send us a message and we will reply by email.', 'lg'),
        row(
          '33-67',
          column(heading('Contact details', '2'), n('List', { items: [{ text: 'Email: hello@example.com' }, { text: 'Hours: Mon–Sat, 10am–6pm' }], ordered: false, style: 'bullets' })),
          column(n('Form', { formId: opts.contactFormId ?? null, heading: '', description: '', width: 'full' })),
        ),
      ])
    default:
      return emptyLayout('standard')
  }
}
