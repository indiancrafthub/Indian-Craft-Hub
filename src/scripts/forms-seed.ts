/**
 * Seeds two DRAFT forms if they don't exist yet: "Contact" (slug contact, shown on /contact once
 * published) and "Newsletter" (slug newsletter). Existing forms are never changed.
 *
 *   pnpm forms:seed
 */
import { getPayloadClient } from '@/lib/payload'

const SEEDS = [
  { name: 'Contact', slug: 'contact', template: 'contact' as const },
  { name: 'Newsletter', slug: 'newsletter', template: 'newsletter' as const },
]

const payload = await getPayloadClient()
for (const s of SEEDS) {
  const existing = await payload.find({ collection: 'forms', where: { slug: { equals: s.slug } }, limit: 1, depth: 0, overrideAccess: true })
  if (existing.docs.length) {
    console.log(`[forms-seed] "${s.slug}" already exists (id ${existing.docs[0].id}, ${existing.docs[0].status}); left unchanged.`)
    continue
  }
  const doc = await payload.create({ collection: 'forms', data: { name: s.name, slug: s.slug, template: s.template, status: 'draft' }, overrideAccess: true })
  console.log(`[forms-seed] created draft "${doc.name}" (id ${doc.id}, ${doc.fields?.length ?? 0} fields).`)
}
process.exit(0)
