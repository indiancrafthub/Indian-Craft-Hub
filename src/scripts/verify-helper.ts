/**
 * Helper for scripts/verify.ps1 (local verification only). Driven by environment variables:
 *   VERIFY_ACTION=rename  VERIFY_FROM=<slug> VERIFY_TO=<slug>   publish a slug change
 *   VERIFY_ACTION=mode    VERIFY_MODE=pagination|load-more     set Site Settings listing mode
 *   VERIFY_ACTION=cleanup VERIFY_FROM=<slug>                   delete the redirect from /blog/<slug>
 */
import config from '@payload-config'
import { getPayload } from 'payload'

const action = process.env.VERIFY_ACTION
const payload = await getPayload({ config })

try {
  if (action === 'rename') {
    const from = process.env.VERIFY_FROM!
    const to = process.env.VERIFY_TO!
    const found = await payload.find({
      collection: 'posts',
      where: { slug: { equals: from } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const post = found.docs[0]
    if (!post) throw new Error(`No post with slug "${from}"`)
    await payload.update({
      collection: 'posts',
      id: post.id,
      data: { slug: to, _status: 'published' },
      draft: false,
      overrideAccess: true,
    })
    console.log(`renamed ${from} -> ${to}`)
  } else if (action === 'mode') {
    const mode = process.env.VERIFY_MODE === 'load-more' ? 'load-more' : 'pagination'
    await payload.updateGlobal({ slug: 'site-settings', data: { listingMode: mode }, overrideAccess: true })
    console.log(`listingMode = ${mode}`)
  } else if (action === 'cleanup') {
    await payload.delete({
      collection: 'redirects',
      where: { from: { equals: `/blog/${process.env.VERIFY_FROM}` } },
      overrideAccess: true,
    })
    console.log(`removed redirect from /blog/${process.env.VERIFY_FROM}`)
  } else {
    throw new Error(`Unknown VERIFY_ACTION "${action}"`)
  }
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await payload.destroy()
}
