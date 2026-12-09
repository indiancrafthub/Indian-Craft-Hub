/**
 * AI features. Each one loads the document with the requesting person's own permissions, builds a
 * prompt from the document's real content, asks for a structured answer and turns it into a
 * proposal: field paths with before / after values (applied only after a preview), or read-only advice.
 * Suggestions may never contain figures (prices, ratings, counts) that are not in the source.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type Anthropic from '@anthropic-ai/sdk'
import type { Payload } from 'payload'

import type { StaffUser } from '@/auth/roles'
import type { AiFeature } from '@/globals/AiSettings'

import { checkFacts, collectText, type GuardIssue } from './guard'

export type Change = { path: string; label: string; before: unknown; after: string; maxLength?: number; issues: GuardIssue[] }
export type Built = {
  collection: string | null
  docId: number | null
  system: string
  content: Anthropic.Beta.BetaContentBlockParam[]
  schema: Record<string, unknown>
  maxTokens?: number
  /** Turn the model's JSON into changes (to apply) and/or read-only notes. */
  toProposal: (data: Record<string, unknown>) => { changes: Change[]; notes: unknown }
}

export const BASE_RULES = [
  'You help the editors of Indian Craft Hub, a website about Indian crafts and artisans.',
  'Write in clear, natural British/Indian English unless the source is in another language; then use that language.',
  'Use only facts present in the source. Never invent prices, discounts, ratings, review counts, statistics, dates, awards, certifications, names or contact details.',
  'If the source does not contain enough information for a good suggestion, say so in the notes field instead of guessing.',
  'Never include HTML, markdown, emojis or quotation marks around the answer.',
].join('\n')

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const get = (obj: unknown, p: string): unknown => p.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj)
const SOURCE = (title: string, text: string) => `<source title="${title.replace(/"/g, "'")}">\n${text}\n</source>`
const textBlock = (text: string): Anthropic.Beta.BetaTextBlockParam => ({ type: 'text', text })

function change(path: string, label: string, before: unknown, after: unknown, source: string, maxLength?: number): Change {
  const a = str(after).trim()
  return { path, label, before: before ?? null, after: a, maxLength, issues: checkFacts(a, source, { maxLength }) }
}

/** Lower-case words joined by single hyphens, at most 60 characters. */
const cleanSlug = (v: string) =>
  v
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')

/** True when the document has a published version (its URL may already be linked or indexed). */
async function everPublished(payload: Payload, collection: 'pages' | 'posts', id: number) {
  const r = await payload.find({ collection, where: { and: [{ id: { equals: id } }, { _status: { equals: 'published' } }] }, draft: false, limit: 1, depth: 0, overrideAccess: true, pagination: false })
  return r.docs.length > 0
}

async function loadDoc(payload: Payload, user: StaffUser, collection: 'pages' | 'posts' | 'forms' | 'media', id: number) {
  // overrideAccess false: the AI never sees content the person could not open themselves.
  return payload.findByID({ collection, id, depth: 0, draft: collection === 'pages' || collection === 'posts', overrideAccess: false, user: user as never }) as unknown as Promise<Record<string, unknown>>
}

export async function buildFeature(feature: AiFeature, payload: Payload, user: StaffUser, input: Record<string, unknown>): Promise<Built> {
  const id = Number(input.id)
  switch (feature) {
    case 'seo_meta': {
      const collection = input.collection === 'pages' ? 'pages' : 'posts'
      const doc = await loadDoc(payload, user, collection, id)
      const body = collectText(collection === 'pages' ? doc.layout : [doc.excerpt, doc.content])
      const title = str(doc.title)
      const source = `${title}\n${body}`
      const focus = str(get(doc, 'seo.focusPhrase'))
      // A slug is suggested only before the first publish: a live URL is never changed by AI.
      const fixedUrl = collection === 'pages' && ['home', 'blog', 'contact'].includes(str(doc.role))
      const slugOpen = !fixedUrl && !(await everPublished(payload, collection, id))
      return {
        collection,
        docId: id,
        system: `${BASE_RULES}\nYou write search-result titles and descriptions that match the page’s real content and searcher intent.`,
        content: [
          textBlock(
            `${SOURCE(title, body)}\n\nWrite an SEO title (max 60 characters, no site name) and a meta description (120–155 characters, one or two sentences, ends with a reason to click) for this ${collection === 'pages' ? 'page' : 'article'}.${focus ? ` Use the focus phrase “${focus}” naturally in both if it fits.` : ''} ${slugOpen ? ' Also suggest a slug: 2–6 lower-case words from the page’s topic joined by hyphens, no dates, numbers or stop words.' : ''} Also give up to three short notes on what you chose and why.`,
          ),
        ],
        schema: {
          type: 'object',
          properties: { metaTitle: { type: 'string' }, metaDescription: { type: 'string' }, ...(slugOpen ? { slug: { type: 'string' } } : {}), notes: { type: 'array', items: { type: 'string' } } },
          required: ['metaTitle', 'metaDescription', ...(slugOpen ? ['slug'] : []), 'notes'],
          additionalProperties: false,
        },
        toProposal: (d) => ({
          changes: [change('seo.metaTitle', 'SEO title', get(doc, 'seo.metaTitle'), d.metaTitle, source, 70), change('seo.metaDescription', 'Meta description', get(doc, 'seo.metaDescription'), d.metaDescription, source, 170),
            ...(slugOpen && typeof d.slug === 'string' && cleanSlug(d.slug) && cleanSlug(d.slug) !== str(doc.slug) ? [change('slug', 'Slug (not published yet)', doc.slug, cleanSlug(d.slug), source, 60)] : []),
          ],
          notes: d.notes,
        }),
      }
    }
    case 'post_excerpt': {
      const doc = await loadDoc(payload, user, 'posts', id)
      const body = collectText(doc.content)
      const source = `${str(doc.title)}\n${body}`
      return {
        collection: 'posts',
        docId: id,
        system: `${BASE_RULES}\nYou write short article summaries shown on listing cards.`,
        content: [textBlock(`${SOURCE(str(doc.title), body)}\n\nWrite an excerpt of 1–2 sentences (max 240 characters) that tells a reader what they will learn. Add up to two notes.`)],
        schema: { type: 'object', properties: { excerpt: { type: 'string' }, notes: { type: 'array', items: { type: 'string' } } }, required: ['excerpt', 'notes'], additionalProperties: false },
        toProposal: (d) => ({ changes: [change('excerpt', 'Excerpt', doc.excerpt, d.excerpt, source, 300)], notes: d.notes }),
      }
    }
    case 'page_outline': {
      const doc = await loadDoc(payload, user, 'pages', id)
      const body = collectText(doc.layout)
      return {
        collection: null,
        docId: id,
        system: `${BASE_RULES}\nYou are an editor reviewing a web page’s structure. You give suggestions only; you do not rewrite the page.`,
        content: [
          textBlock(
            `${SOURCE(str(doc.title), body || '(the page has no text yet)')}\n\nSuggest how to improve this page’s structure: up to 6 sections (heading + one-line purpose), and up to 5 concrete gaps (questions a visitor would have that the page does not answer). Mark anything that needs facts the editor must supply with [needs fact].`,
          ),
        ],
        schema: {
          type: 'object',
          properties: {
            sections: { type: 'array', items: { type: 'object', properties: { heading: { type: 'string' }, purpose: { type: 'string' } }, required: ['heading', 'purpose'], additionalProperties: false } },
            gaps: { type: 'array', items: { type: 'string' } },
          },
          required: ['sections', 'gaps'],
          additionalProperties: false,
        },
        toProposal: (d) => ({ changes: [], notes: d }),
      }
    }
    case 'form_copy': {
      const doc = await loadDoc(payload, user, 'forms', id)
      const fields = ((doc.fields as { label?: string; type?: string }[]) ?? []).map((f) => `${f.label} (${f.type})`).join(', ')
      const source = `${str(doc.name)}\n${fields}\n${str(get(doc, 'messages.success'))}`
      return {
        collection: 'forms',
        docId: id,
        system: `${BASE_RULES}\nYou write short, warm confirmation messages shown after a visitor submits a form.`,
        content: [
          textBlock(
            `${SOURCE(str(doc.name), `Fields: ${fields}\nCurrent success message: ${str(get(doc, 'messages.success'))}`)}\n\nWrite a success message (max 220 characters) that thanks the visitor and says what happens next in general terms. Never promise a response time, price or outcome that is not in the source. Add up to two notes.`,
          ),
        ],
        schema: { type: 'object', properties: { success: { type: 'string' }, notes: { type: 'array', items: { type: 'string' } } }, required: ['success', 'notes'], additionalProperties: false },
        toProposal: (d) => ({ changes: [change('messages.success', 'Success message', get(doc, 'messages.success'), d.success, source, 300)], notes: d.notes }),
      }
    }
    case 'media_alt': {
      const doc = await loadDoc(payload, user, 'media', id)
      const file = path.resolve(process.cwd(), 'media', path.basename(str(get(doc, 'sizes.card.filename')) || str(doc.filename)))
      const mime = str(get(doc, 'sizes.card.mimeType')) || str(doc.mimeType)
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime)) throw new Error('Only JPEG, PNG, WebP and GIF images can be described.')
      const data = (await readFile(file)).toString('base64')
      const context = str(input.context).slice(0, 500)
      const source = `${str(doc.filename)}\n${str(doc.alt)}\n${context}`
      return {
        collection: 'media',
        docId: id,
        system: `${BASE_RULES}\nYou write alt text for screen-reader users: describe what matters in the image for the page, in one plain sentence. Do not start with “Image of”. Do not guess craft names, places or people unless they are given in the context.`,
        content: [
          { type: 'image', source: { type: 'base64', media_type: mime as 'image/jpeg', data } },
          textBlock(`File name: ${str(doc.filename)}\nCurrent alt text: ${str(doc.alt) || '(none)'}\nWhere it is used: ${context || '(not given)'}\n\nWrite alt text (max 125 characters). If the image is purely decorative, say so in the notes and still give a short neutral description.`),
        ],
        schema: { type: 'object', properties: { alt: { type: 'string' }, notes: { type: 'array', items: { type: 'string' } } }, required: ['alt', 'notes'], additionalProperties: false },
        maxTokens: 2000,
        toProposal: (d) => ({ changes: [change('alt', 'Alt text', doc.alt, d.alt, source, 150)], notes: d.notes }),
      }
    }
    case 'analytics_summary': {
      // Rows come from the Search Console report the person is looking at; the AI only explains them.
      const rows = (Array.isArray(input.rows) ? input.rows : []).slice(0, 60)
      const table = rows.map((r) => JSON.stringify(r)).join('\n')
      return {
        collection: null,
        docId: null,
        system: `${BASE_RULES}\nYou explain Google Search Console data to a small publisher. Quote only numbers present in the data. Average position: lower is better; change = previous − current, so positive means improved. A row missing from the previous period means no impressions then, not zero clicks.`,
        content: [textBlock(`<data range="${str(input.range).slice(0, 60)}">\n${table || '(no rows)'}\n</data>\n\nGive a short summary (max 3 sentences) and up to 5 specific, practical next steps (which page or keyword, and what to try).`)],
        schema: { type: 'object', properties: { summary: { type: 'string' }, actions: { type: 'array', items: { type: 'string' } } }, required: ['summary', 'actions'], additionalProperties: false },
        toProposal: (d) => {
          const issues = checkFacts(`${str(d.summary)}\n${((d.actions as string[]) ?? []).join('\n')}`, table)
          return { changes: [], notes: { ...d, issues } }
        },
      }
    }
  }
}

/** Nested patch for payload.update from flat field paths (only the changed leaves). */
export function patchFrom(entries: { path: string; value: unknown }[], current: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const { path: p, value } of entries) {
    const keys = p.split('.')
    let node = out
    let cur: unknown = current
    keys.forEach((k, i) => {
      cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[k] : undefined
      if (i === keys.length - 1) node[k] = value
      else {
        // Keep sibling values of the group so a partial group update never clears them.
        node[k] = node[k] ?? { ...((cur as Record<string, unknown>) ?? {}) }
        node = node[k] as Record<string, unknown>
      }
    })
  }
  return out
}
