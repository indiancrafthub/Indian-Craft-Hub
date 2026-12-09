import { revalidatePath, revalidateTag } from 'next/cache'

export const PAGES_TAG = 'pages'

/**
 * Invalidate cached page data and rendered paths. Outside a Next.js request (CLI scripts, the
 * worker) there is no cache to clear, so errors are ignored there.
 */
export function invalidate(paths: (string | null | undefined)[], tags: string[] = [PAGES_TAG]) {
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 })
    } catch {
      /* not in a Next.js request */
    }
  }
  for (const p of new Set(paths.filter((x): x is string => typeof x === 'string' && x.startsWith('/')))) {
    try {
      revalidatePath(p)
    } catch {
      /* not in a Next.js request */
    }
  }
}

/** Header, footer and menus appear on every page. */
export function invalidateAll() {
  try {
    revalidatePath('/', 'layout')
    revalidateTag(PAGES_TAG, { expire: 0 })
  } catch {
    /* not in a Next.js request */
  }
}
