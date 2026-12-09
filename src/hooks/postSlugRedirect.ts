import type { CollectionAfterChangeHook, CollectionBeforeChangeHook } from 'payload'

export const postPath = (slug: string) => `/blog/${slug}`

const CONTEXT_KEY = 'previousPublishedSlug'

/**
 * Before a publish, remember the slug that is currently live. With drafts enabled the main
 * table only holds the published version, so `draft: false` gives us the public slug even if
 * the editor changed it in one or more drafts first.
 */
export const capturePublishedSlug: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || data?._status !== 'published' || !originalDoc?.id) return data

  const live = await req.payload.findByID({
    collection: 'posts',
    id: originalDoc.id,
    draft: false,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })

  if (live && live._status === 'published' && live.slug) {
    req.context[CONTEXT_KEY] = live.slug
  }
  return data
}

/**
 * After a publish that changed the slug: add old → new redirect, re-point older redirects at
 * the new URL (no chains), and drop any redirect that would now hide the new URL (no loops).
 */
export const createSlugRedirect: CollectionAfterChangeHook = async ({ doc, req }) => {
  const previousSlug = req.context[CONTEXT_KEY]
  delete req.context[CONTEXT_KEY]

  if (doc._status !== 'published' || typeof previousSlug !== 'string') return doc
  if (previousSlug === doc.slug) return doc

  const from = postPath(previousSlug)
  const to = postPath(doc.slug)

  // The new URL is live again, so it must not redirect anywhere.
  await req.payload.delete({
    collection: 'redirects',
    where: { from: { equals: to } },
    overrideAccess: true,
    req,
  })

  // Older redirects that pointed at the old URL now go straight to the new one.
  await req.payload.update({
    collection: 'redirects',
    where: { to: { equals: from } },
    data: { to },
    overrideAccess: true,
    req,
  })

  const existing = await req.payload.find({
    collection: 'redirects',
    where: { from: { equals: from } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })

  if (existing.docs[0]) {
    await req.payload.update({
      collection: 'redirects',
      id: existing.docs[0].id,
      data: { to },
      overrideAccess: true,
      req,
    })
  } else {
    await req.payload.create({
      collection: 'redirects',
      data: { from, to, type: '308' },
      overrideAccess: true,
      req,
    })
  }

  req.payload.logger.info(`Slug changed: created redirect ${from} -> ${to}`)
  return doc
}
