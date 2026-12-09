import type { Metadata } from 'next'

import { verifyConversionId } from '@/analytics/conversion'
import { ConversionPing } from '@/components/analytics/ConversionPing'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Confirm your subscription', robots: { index: false, follow: false }, referrer: 'no-referrer' }

type Props = { searchParams: Promise<{ token?: string; result?: string; c?: string }> }

const RESULTS: Record<string, [string, string]> = {
  confirmed: ['You’re subscribed', 'Thank you for confirming. Your subscription is now active.'],
  expired: ['This link has expired', 'Confirmation links work for 48 hours. Please sign up again to get a new one.'],
  invalid: ['This link is not valid', 'It may already have been used, or it was copied incompletely. If you are already subscribed, there is nothing more to do.'],
}

/**
 * The emailed link opens this page; the subscription is confirmed only when the person presses the
 * button (a POST), so link scanners in mail systems cannot confirm on someone's behalf.
 */
export default async function ConfirmPage({ searchParams }: Props) {
  const { token, result, c } = await searchParams
  const done = result ? RESULTS[result] : null
  const conv = result === 'confirmed' ? verifyConversionId(c) : null
  return (
    <div className="mx-auto max-w-xl py-12 text-center">
      {done ? (
        <div role="status">
          <h1 className="font-serif text-4xl text-stone-900">{done[0]}</h1>
          <p className="mt-4 text-stone-600">{done[1]}</p>
          {conv ? <ConversionPing name="sign_up" params={{ method: 'newsletter', transaction_id: conv }} dedupeKey={`signup:${conv}`} /> : null}
        </div>
      ) : token ? (
        <>
          <h1 className="font-serif text-4xl text-stone-900">Confirm your subscription</h1>
          <p className="mt-4 text-stone-600">Press the button to start receiving our newsletter.</p>
          <form method="post" action="/form-api/confirm" className="mt-8">
            <input type="hidden" name="token" value={token.slice(0, 120)} />
            <button type="submit" className="rounded-full bg-orange-800 px-6 py-3 text-sm font-semibold text-white hover:bg-orange-900 focus-visible:ring-2 focus-visible:ring-orange-700 focus-visible:ring-offset-2">
              Confirm subscription
            </button>
          </form>
        </>
      ) : (
        <>
          <h1 className="font-serif text-4xl text-stone-900">{RESULTS.invalid[0]}</h1>
          <p className="mt-4 text-stone-600">{RESULTS.invalid[1]}</p>
        </>
      )}
    </div>
  )
}
