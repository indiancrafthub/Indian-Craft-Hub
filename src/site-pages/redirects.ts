import type { PayloadRequest } from 'payload'

/**
 * Record a permanent redirect old → new: older redirects that pointed at the old path now go
 * straight to the new one (no chains), and any redirect away from the new path is removed (no
 * loops). Shared by posts and pages.
 */
export async function upsertRedirect(req: PayloadRequest, from: string, to: string) {
  if (!from || !to || from === to) return
  const { payload } = req
  await payload.delete({ collection: 'redirects', where: { from: { equals: to } }, overrideAccess: true, req })
  await payload.update({ collection: 'redirects', where: { to: { equals: from } }, data: { to }, overrideAccess: true, req })
  const existing = await payload.find({ collection: 'redirects', where: { from: { equals: from } }, limit: 1, depth: 0, overrideAccess: true, req })
  if (existing.docs[0]) {
    await payload.update({ collection: 'redirects', id: existing.docs[0].id, data: { to }, overrideAccess: true, req })
  } else {
    await payload.create({ collection: 'redirects', data: { from, to, type: '308' }, overrideAccess: true, req })
  }
  payload.logger.info(`Path changed: redirect ${from} -> ${to}`)
}
