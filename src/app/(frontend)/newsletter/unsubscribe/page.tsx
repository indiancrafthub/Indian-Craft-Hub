import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false }, referrer: 'no-referrer' }

type Props = { searchParams: Promise<{ s?: string; t?: string; result?: string }> }

/** Works without signing in: the link carries a signed subscription id. */
export default async function UnsubscribePage({ searchParams }: Props) {
  const { s, t, result } = await searchParams
  return (
    <div className="mx-auto max-w-xl py-12 text-center">
      {result === 'done' ? (
        <div role="status">
          <h1 className="font-serif text-4xl text-stone-900">You’re unsubscribed</h1>
          <p className="mt-4 text-stone-600">You will not receive further newsletter emails from us.</p>
        </div>
      ) : result === 'invalid' || !s || !t ? (
        <div role="status">
          <h1 className="font-serif text-4xl text-stone-900">This link is not valid</h1>
          <p className="mt-4 text-stone-600">Please use the unsubscribe link from one of our emails.</p>
        </div>
      ) : (
        <>
          <h1 className="font-serif text-4xl text-stone-900">Unsubscribe from the newsletter?</h1>
          <form method="post" action="/form-api/unsubscribe" className="mt-8">
            <input type="hidden" name="s" value={s.slice(0, 40)} />
            <input type="hidden" name="t" value={t.slice(0, 60)} />
            <button type="submit" className="rounded-full bg-stone-800 px-6 py-3 text-sm font-semibold text-white hover:bg-stone-900 focus-visible:ring-2 focus-visible:ring-stone-700 focus-visible:ring-offset-2">
              Unsubscribe
            </button>
          </form>
        </>
      )}
    </div>
  )
}
