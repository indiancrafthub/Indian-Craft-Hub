/**
 * Creates the core pages and starter templates if they don't exist yet. Existing pages and
 * templates are never changed.
 *
 *   pnpm pages:seed
 *
 * Home and Blog are published straight away (they reproduce the current home and blog designs, so
 * the live site looks the same); About and Contact start as drafts, and /contact keeps showing the
 * original contact page until its draft is published.
 */
import { getPayloadClient } from '@/lib/payload'
import { cloneWithNewIds } from '@/site-pages/layout'
import { starterLayout } from '@/site-pages/starters'

const payload = await getPayloadClient()
const contactForm = (await payload.find({ collection: 'forms', where: { slug: { equals: 'contact' } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]

const PAGES = [
  { role: 'home' as const, title: 'Home', slug: 'home', publish: true, layout: starterLayout('home'), seo: {} },
  { role: 'blog' as const, title: 'Blog', slug: 'blog', publish: true, layout: starterLayout('blog'), seo: { metaDescription: 'Every story on the blog, newest first.' } },
  { role: 'about' as const, title: 'About', slug: 'about', publish: false, layout: starterLayout('about'), seo: {} },
  { role: 'contact' as const, title: 'Contact us', slug: 'contact', publish: false, layout: starterLayout('contact', { contactFormId: contactForm?.id ?? null }), seo: {} },
]

for (const p of PAGES) {
  const existing = await payload.find({ collection: 'pages', where: { role: { equals: p.role } }, draft: true, limit: 1, depth: 0, overrideAccess: true, trash: true })
  if (existing.docs.length) {
    console.log(`[pages-seed] ${p.role} page already exists (id ${existing.docs[0].id}); left unchanged.`)
    continue
  }
  const doc = await payload.create({
    collection: 'pages',
    data: { title: p.title, role: p.role, slug: p.slug, layout: p.layout as never, seo: p.seo, _status: p.publish ? 'published' : 'draft' },
    draft: !p.publish,
    overrideAccess: true,
    context: { seedPages: true },
  })
  console.log(`[pages-seed] created ${p.publish ? 'published' : 'draft'} ${p.role} page "${doc.title}" at ${doc.path} (id ${doc.id}).`)
}

const TEMPLATES = [
  { name: 'Our story layout', kind: 'layout' as const, description: 'Intro, image beside text, quote and call to action.', key: 'story' as const },
  { name: 'FAQ layout', kind: 'layout' as const, description: 'Intro and FAQ accordion with structured data.', key: 'faq' as const },
  { name: 'Contact row (33/67)', kind: 'section' as const, description: 'Contact details on the left, form on the right; stacks on mobile.', key: 'contact' as const },
]
for (const t of TEMPLATES) {
  const existing = await payload.find({ collection: 'page-templates', where: { name: { equals: t.name } }, limit: 1, depth: 0, overrideAccess: true })
  if (existing.docs.length) continue
  const layout = starterLayout(t.key, { contactFormId: contactForm?.id ?? null })
  const content = t.kind === 'section' ? layout.content.filter((n) => n.type === 'Row') : layout.content
  await payload.create({ collection: 'page-templates', data: { name: t.name, kind: t.kind, description: t.description, content: cloneWithNewIds(content) as never, rootProps: t.kind === 'layout' ? (layout.root.props as never) : null }, overrideAccess: true })
  console.log(`[pages-seed] created template "${t.name}".`)
}
process.exit(0)
