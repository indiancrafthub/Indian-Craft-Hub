import { indexNowBlockedReason, loadIndexNowSettings } from '@/site-pages/indexnow'

export const dynamic = 'force-dynamic'

/** IndexNow key file (served at /<key>.txt through a rewrite). 404 unless IndexNow is on. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params
  const s = await loadIndexNowSettings()
  if (!s.enabled || !s.key || key !== s.key || indexNowBlockedReason()) return new Response('Not found', { status: 404 })
  return new Response(s.key, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}
