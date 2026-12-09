/**
 * Parse the ?page= query value.
 * - missing → 1
 * - "1" → 'redirect-to-first' (so /blog?page=1 canonicalises to /blog)
 * - anything that is not a plain positive integer → null (caller returns 404)
 */
export function parsePageParam(raw: string | string[] | undefined): number | 'redirect-to-first' | null {
  if (raw === undefined) return 1
  if (Array.isArray(raw)) return null
  if (!/^[1-9]\d{0,5}$/.test(raw)) return null
  const page = Number(raw)
  return page === 1 ? 'redirect-to-first' : page
}

export const pageHref = (basePath: string, page: number) =>
  page <= 1 ? basePath : `${basePath}?page=${page}`
