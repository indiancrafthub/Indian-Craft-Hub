/**
 * Page SEO analysis: four groups of checks with a plain-language explanation, the affected block
 * and a suggested fix. Local, fast, and the same in the editor and on the server.
 *
 * Statuses: pass, warn ("Needs attention"), info ("Informational"), na ("Not applicable").
 * Score (0–100) = weight of passed checks ÷ weight of checks that passed or need attention.
 * Informational and not-applicable checks never count, so a short Contact page can reach 100.
 * There are no keyword-density targets or word quotas.
 */
import type { Extracted } from './extract'
import { hrefPath, isInternalHref } from './paths'
import { composeTitle, countPhrase, LIMITS, normalise, type PageSeo, phraseMatch, significantWords } from './seo'

export type CheckStatus = 'pass' | 'warn' | 'info' | 'na'
export type CheckGroup = 'basic' | 'additional' | 'title' | 'content'
export type Check = { id: string; group: CheckGroup; status: CheckStatus; title: string; detail: string; fix?: string; blockId?: string | null; weight: number }

export const GROUP_LABELS: Record<CheckGroup, string> = {
  basic: 'Basic SEO',
  additional: 'Additional SEO',
  title: 'Title Readability',
  content: 'Content Readability',
}
export const STATUS_LABELS: Record<CheckStatus, string> = { pass: 'Passed', warn: 'Needs attention', info: 'Informational', na: 'Not applicable' }

export type SiteContext = {
  /** SEO titles and descriptions of other published pages and posts. */
  otherTitles: string[]
  otherDescriptions: string[]
  /** Every public path that exists (pages, posts, categories, fixed routes). */
  knownPaths: string[]
  /** Published pages, posts or menus that link to this page; null when unknown (unsaved). */
  inboundLinks: number | null
}

export type AnalysisInput = {
  role: string
  title: string
  slug: string
  path: string
  seo: PageSeo
  siteName: string
  tagline?: string
  extracted: Extracted
  site: SiteContext | null
}

export type Analysis = { checks: Check[]; score: number; level: 'good' | 'ok' | 'poor'; counts: Record<CheckStatus, number> }

export function analysePage(input: AnalysisInput): Analysis {
  const { extracted: x, seo, role } = input
  const checks: Check[] = []
  const add = (c: Omit<Check, 'weight'> & { weight?: number }) => checks.push({ weight: 1, ...c })

  const seoTitle = (seo.metaTitle || '').trim()
  const titleUsed = seoTitle || input.title
  const fullTitle = composeTitle({ role, title: input.title, metaTitle: seo.metaTitle, siteName: input.siteName, tagline: input.tagline })
  const desc = (seo.metaDescription || '').trim()
  const focus = (seo.focusPhrase || '').trim()
  const short = x.words < 300
  const isSpecial = role === 'home' || role === 'blog'

  /* ---------------- Basic SEO ---------------- */
  if (!seoTitle) {
    add({ id: 'title-set', group: 'basic', status: 'warn', weight: 2, title: 'SEO title', detail: `No SEO title yet, so search results show "${fullTitle}".`, fix: 'Write an SEO title that says what the page offers, in about 30–60 characters.' })
  } else {
    const len = fullTitle.length
    const ok = len >= LIMITS.title.min && len <= LIMITS.title.max + 5
    add({
      id: 'title-set', group: 'basic', status: ok ? 'pass' : 'warn', weight: 2, title: 'SEO title length',
      detail: `The title shown in results is ${len} characters.`,
      fix: ok ? undefined : len < LIMITS.title.min ? 'Add a few descriptive words.' : 'Shorten it so it is not cut off (about 60 characters).',
    })
  }
  if (input.site) {
    const dup = input.site.otherTitles.some((t) => normalise(t) === normalise(titleUsed))
    add({ id: 'title-unique', group: 'basic', status: dup ? 'warn' : 'pass', weight: 2, title: 'Unique title', detail: dup ? 'Another page or post already uses this title.' : 'No other page or post uses this title.', fix: dup ? 'Make the title specific to this page.' : undefined })
  }
  if (!desc) {
    add({ id: 'desc-set', group: 'basic', status: 'warn', weight: 2, title: 'Meta description', detail: 'No meta description, so search engines pick text from the page.', fix: 'Summarise the page in 120–160 characters.' })
  } else {
    const ok = desc.length >= 70 && desc.length <= LIMITS.description.max + 10
    add({ id: 'desc-set', group: 'basic', status: ok ? 'pass' : 'warn', weight: 2, title: 'Meta description length', detail: `The description is ${desc.length} characters.`, fix: ok ? undefined : desc.length < 70 ? 'Add a little more detail (aim for 120–160).' : 'Trim it to about 160 characters.' })
    if (input.site) {
      const dup = input.site.otherDescriptions.some((d) => normalise(d) === normalise(desc))
      add({ id: 'desc-unique', group: 'basic', status: dup ? 'warn' : 'pass', title: 'Unique description', detail: dup ? 'Another page or post has the same description.' : 'The description is unique.', fix: dup ? 'Rewrite it for this page.' : undefined })
    }
  }
  if (!focus) {
    add({ id: 'focus-set', group: 'basic', status: 'info', weight: 0, title: 'Focus phrase', detail: 'No focus phrase set. That is fine for pages like Contact; add one if the page targets a topic.', fix: 'Optional: add the phrase people would search for.' })
  }
  const focusCheck = (id: string, title: string, text: string, where: string, fix: string, weight = 1) => {
    if (!focus) return add({ id, group: 'basic', status: 'na', title, detail: 'Needs a focus phrase.', weight })
    const m = phraseMatch(text, focus)
    add({ id, group: 'basic', status: m ? 'pass' : 'warn', weight, title, detail: m ? `The focus phrase appears in the ${where}${m === 'words' ? ' (all key words, not exact)' : ''}.` : `The focus phrase does not appear in the ${where}.`, fix: m ? undefined : fix })
  }
  focusCheck('focus-title', 'Focus phrase in SEO title', titleUsed, 'title', 'Work the phrase into the title where it reads naturally.', 2)
  focusCheck('focus-desc', 'Focus phrase in meta description', desc, 'description', 'Mention the phrase in the description if it fits.')
  if (focus && x.words > 0) {
    focusCheck('focus-intro', 'Focus phrase in introduction', x.intro, 'introduction', 'Mention the topic early, in the opening paragraph.')
    focusCheck('focus-content', 'Focus phrase in content', x.text, 'page content', 'Use the phrase (or its key words) where it helps the reader.')
  } else if (focus) {
    add({ id: 'focus-content', group: 'basic', status: 'na', title: 'Focus phrase in content', detail: 'The page has no text yet.' })
  }
  add({ id: 'word-count', group: 'basic', status: 'info', weight: 0, title: 'Word count', detail: `${x.words} words of visible content. There is no minimum: write what the page needs.` })

  /* ---------------- Additional SEO ---------------- */
  const subheads = x.headings.filter((h) => h.level >= 2)
  if (short) {
    add({ id: 'subheadings', group: 'additional', status: 'na', title: 'Subheadings', detail: 'Short pages do not need subheadings.' })
  } else {
    add({ id: 'subheadings', group: 'additional', status: subheads.length ? 'pass' : 'warn', title: 'Subheadings', detail: subheads.length ? `${subheads.length} subheadings break up the text.` : 'Long text without subheadings is hard to scan.', fix: subheads.length ? undefined : 'Add H2 headings for the main sections.' })
    if (focus && subheads.length) {
      const hit = subheads.some((h) => phraseMatch(h.text, focus))
      add({ id: 'focus-subheading', group: 'additional', status: 'info', weight: 0, title: 'Focus phrase in a subheading', detail: hit ? 'A subheading mentions the topic.' : 'No subheading mentions the topic. Only add it if it reads naturally.' })
    }
  }
  if (!x.images.length) {
    add({ id: 'image-alt', group: 'additional', status: 'na', title: 'Image alternative text', detail: 'No images on the page.' })
  } else {
    const missing = x.images.find((i) => !i.decorative && !i.alt.trim())
    const stuffed = x.images.find((i) => i.alt.length > 140 || (focus && countPhrase(i.alt, focus) > 1))
    if (missing) add({ id: 'image-alt', group: 'additional', status: 'warn', title: 'Image alternative text', detail: `${missing.label} has no alt text.`, fix: 'Describe what the image shows, or mark it decorative if it adds nothing.', blockId: missing.blockId })
    else if (stuffed) add({ id: 'image-alt', group: 'additional', status: 'warn', title: 'Image alternative text', detail: `${stuffed.label}: the alt text is very long or repeats the focus phrase.`, fix: 'Describe the image plainly; do not stuff keywords.', blockId: stuffed.blockId })
    else add({ id: 'image-alt', group: 'additional', status: 'pass', title: 'Image alternative text', detail: `All ${x.images.length} images have alt text or are marked decorative.` })
  }
  const internal = x.links.filter((l) => isInternalHref(l.href))
  const external = x.links.filter((l) => /^https?:\/\//i.test(l.href) && !isInternalHref(l.href))
  if (x.words < 150 || isSpecial) {
    add({ id: 'internal-links', group: 'additional', status: 'info', weight: 0, title: 'Internal links', detail: `${internal.length} links to other pages on this site.` })
  } else {
    add({ id: 'internal-links', group: 'additional', status: internal.length ? 'pass' : 'warn', title: 'Internal links', detail: internal.length ? `${internal.length} links to other pages on this site.` : 'No links to related pages on this site.', fix: internal.length ? undefined : seo.pillar ? 'Use the link suggestions below to connect related pages.' : 'Link to a related page or post where it helps the reader.' })
  }
  add({ id: 'external-links', group: 'additional', status: 'info', weight: 0, title: 'External links', detail: external.length ? `${external.length} links to other websites.` : 'No external links. Only add them when they help the reader.' })
  if (input.site && internal.length) {
    const known = new Set(input.site.knownPaths)
    const broken = internal.find((l) => !known.has(hrefPath(l.href)))
    add({ id: 'broken-links', group: 'additional', status: broken ? 'warn' : 'pass', weight: 2, title: 'Broken internal links', detail: broken ? `"${broken.text || broken.href}" points to ${broken.href}, which does not exist or is not published.` : 'All internal links point to published pages.', fix: broken ? 'Fix or remove the link.' : undefined, blockId: broken?.blockId })
  }
  const seen = new Map<string, string>()
  let repeated: { text: string; blockId: string } | null = null
  for (const p of x.paragraphs) {
    const key = normalise(p.text)
    if (key.split(' ').length < 6) continue
    if (seen.has(key)) {
      repeated = p
      break
    }
    seen.set(key, p.blockId)
  }
  const focusUses = focus ? countPhrase(x.text, focus) : 0
  const overuse = focus && x.words > 0 && focusUses >= 4 && (focusUses * significantWords(focus).length) / x.words > 0.04
  if (repeated) add({ id: 'repetition', group: 'additional', status: 'warn', title: 'Repeated phrasing', detail: 'The same paragraph appears more than once.', fix: 'Remove or rewrite the duplicate.', blockId: repeated.blockId })
  else if (overuse) add({ id: 'repetition', group: 'additional', status: 'warn', title: 'Repeated phrasing', detail: `The focus phrase is used ${focusUses} times in ${x.words} words, which reads as repetitive.`, fix: 'Use natural variations instead of repeating the exact phrase.' })
  else add({ id: 'repetition', group: 'additional', status: 'pass', title: 'Repeated phrasing', detail: 'No duplicated paragraphs or overused phrases.' })
  if (isSpecial || role === 'contact') {
    add({ id: 'slug', group: 'additional', status: 'na', title: 'Readable permalink', detail: `This page lives at ${input.path}.` })
  } else {
    const words = input.slug.split('-').filter(Boolean)
    const ok = input.slug.length <= 60 && words.length <= 6 && !/^\d+$/.test(input.slug) && !/(^|-)(page|copy|untitled|new)(-\d+)?$/.test(input.slug)
    add({ id: 'slug', group: 'additional', status: ok ? 'pass' : 'warn', title: 'Readable permalink', detail: ok ? `${input.path} is short and readable.` : `${input.path} is long or not descriptive.`, fix: ok ? undefined : 'Use 2–5 meaningful words, e.g. /our-story.' })
  }
  if (role === 'home') add({ id: 'orphan', group: 'additional', status: 'na', title: 'Links to this page', detail: 'Home is always reachable.' })
  else if (input.site?.inboundLinks != null) {
    const n = input.site.inboundLinks
    add({ id: 'orphan', group: 'additional', status: n > 0 ? 'pass' : 'warn', title: 'Links to this page', detail: n > 0 ? `${n} published pages, posts or menus link here.` : 'Nothing on the site links to this page yet (orphan page).', fix: n > 0 ? undefined : 'Add it to a menu ("Add to navigation") or link to it from a related page.' })
  }

  /* ---------------- Title Readability ---------------- */
  const tWords = titleUsed.split(/\s+/).filter(Boolean)
  const shouting = titleUsed.length > 8 && titleUsed === titleUsed.toUpperCase() && /[A-Z]/.test(titleUsed)
  add({ id: 'title-clarity', group: 'title', status: !shouting && tWords.length >= 2 && tWords.length <= 12 ? 'pass' : 'warn', title: 'Clear title', detail: shouting ? 'The title is in capitals, which reads as shouting.' : tWords.length < 2 ? 'A one-word title rarely says what the page offers.' : tWords.length > 12 ? 'The title is wordy.' : 'The title is clear and concise.', fix: shouting ? 'Use sentence or title case.' : tWords.length < 2 ? 'Add what the visitor will find, e.g. "Contact our team".' : tWords.length > 12 ? 'Cut it to the essentials.' : undefined })
  const lower = tWords.map((w) => normalise(w)).filter((w) => w && !['|', '-', ':'].includes(w))
  const dupWord = lower.find((w, i) => w.length > 3 && !['and', 'with'].includes(w) && lower.indexOf(w) !== i)
  const siteTwice = input.siteName && countPhrase(fullTitle, input.siteName) > 1
  add({ id: 'title-duplication', group: 'title', status: dupWord || siteTwice ? 'warn' : 'pass', title: 'No duplication in the title', detail: siteTwice ? 'The site name appears twice in the title.' : dupWord ? `"${dupWord}" appears twice in the title.` : 'No repeated words.', fix: siteTwice ? 'The site name is added automatically; remove it from the SEO title.' : dupWord ? 'Remove the repetition.' : undefined })
  if (focus) {
    const n = countPhrase(titleUsed, focus)
    add({ id: 'title-repetition', group: 'title', status: n > 1 ? 'warn' : 'pass', title: 'Focus phrase used once in the title', detail: n > 1 ? 'The focus phrase appears more than once in the title.' : 'The focus phrase is not repeated.', fix: n > 1 ? 'Use it once.' : undefined })
    const at = normalise(titleUsed).indexOf(normalise(focus))
    const early = at >= 0 && at <= normalise(titleUsed).length / 2
    add({ id: 'title-topic-early', group: 'title', status: early ? 'pass' : 'info', weight: early ? 1 : 0, title: 'Topic is clear early', detail: early ? 'The topic appears in the first half of the title.' : 'The topic appears late or not at all. Moving it forward can help, if it still reads well.' })
  } else {
    add({ id: 'title-topic-early', group: 'title', status: 'na', title: 'Topic is clear early', detail: 'Needs a focus phrase.' })
  }

  /* ---------------- Content Readability ---------------- */
  const h1s = x.headings.filter((h) => h.level === 1)
  if (h1s.length === 0) add({ id: 'h1', group: 'content', status: 'warn', weight: 2, title: 'One H1 heading', detail: 'The page has no H1 heading.', fix: 'Show the page title as the H1 (page settings) or set a Heading block to H1.' })
  else if (x.h1Duplicates > 0) add({ id: 'h1', group: 'content', status: 'warn', weight: 2, title: 'One H1 heading', detail: `${x.h1Duplicates + 1} blocks are set to H1. The live page keeps one and shows the others as H2.`, fix: 'Set the extra headings to H2.', blockId: x.headings.find((h, i) => h.level === 1 && i > 0)?.blockId ?? null })
  else add({ id: 'h1', group: 'content', status: 'pass', weight: 2, title: 'One H1 heading', detail: `The H1 is "${h1s[0].text}".` })
  let skip: (typeof x.headings)[number] | null = null
  for (let i = 1; i < x.headings.length; i++) if (x.headings[i].level > x.headings[i - 1].level + 1) skip = skip ?? x.headings[i]
  if (x.headings.length > 1) add({ id: 'heading-order', group: 'content', status: skip ? 'warn' : 'pass', title: 'Heading hierarchy', detail: skip ? `"${skip.text}" (H${skip.level}) skips a level.` : 'Headings follow a logical order.', fix: skip ? `Use H${skip.level - 1} here, or add the missing level above.` : undefined, blockId: skip?.blockId })
  const longP = x.paragraphs.find((p) => p.words > 150)
  if (x.paragraphs.length) add({ id: 'paragraph-length', group: 'content', status: longP ? 'warn' : 'pass', title: 'Paragraph length', detail: longP ? `A paragraph has ${longP.words} words.` : 'Paragraphs are a comfortable length.', fix: longP ? 'Split it into shorter paragraphs or a list.' : undefined, blockId: longP?.blockId })
  if (x.words > 400) add({ id: 'variety', group: 'content', status: x.lists + x.media + x.tables > 0 ? 'pass' : 'info', weight: x.lists + x.media + x.tables > 0 ? 1 : 0, title: 'Lists or media', detail: x.lists + x.media + x.tables > 0 ? 'Lists, tables or media break up the text.' : 'A list, image or table could make this long page easier to read.' })
  else add({ id: 'variety', group: 'content', status: 'na', title: 'Lists or media', detail: 'Not needed on a short page.' })
  const h2s = x.headings.filter((h) => h.level === 2).length
  if (x.words > 1200 && h2s >= 4) add({ id: 'toc', group: 'content', status: x.hasToc ? 'pass' : 'info', weight: x.hasToc ? 1 : 0, title: 'Table of contents', detail: x.hasToc ? 'The page has a table of contents.' : 'This long page could use a table of contents block.' })
  else add({ id: 'toc', group: 'content', status: 'na', title: 'Table of contents', detail: 'Only useful on long pages with several sections.' })
  if (role === 'blog' && x.listingBlocks > 1) add({ id: 'single-listing', group: 'content', status: 'warn', weight: 2, title: 'Single article listing', detail: 'The Blog page has more than one article listing block; only the first is shown.', fix: 'Remove the extra listing blocks.' })

  const scored = checks.filter((c) => (c.status === 'pass' || c.status === 'warn') && c.weight > 0)
  const total = scored.reduce((s, c) => s + c.weight, 0)
  const got = scored.filter((c) => c.status === 'pass').reduce((s, c) => s + c.weight, 0)
  const score = total ? Math.round((got / total) * 100) : 100
  const counts = { pass: 0, warn: 0, info: 0, na: 0 } as Record<CheckStatus, number>
  for (const c of checks) counts[c.status]++
  return { checks, score, level: score >= 80 ? 'good' : score >= 50 ? 'ok' : 'poor', counts }
}
