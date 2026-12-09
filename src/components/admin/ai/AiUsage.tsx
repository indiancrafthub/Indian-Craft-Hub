'use client'

/** Settings → AI assistant: this month's spend, reservations in progress and the budget. */
import { useEffect, useState } from 'react'

import { aiPost } from './AiAssist'

export function AiUsage() {
  const [s, setS] = useState<{ spend: { settled: number; reserved: number } | null; budget: number | null; keyPresent: boolean; enabled: boolean } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    aiPost('status').then(setS, (e) => setErr((e as Error).message))
  }, [])
  if (err) return <p style={{ fontSize: 13 }}>{err}</p>
  if (!s) return null
  return (
    <div style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 8, padding: 12, margin: '12px 0', fontSize: 13 }}>
      <strong>This month</strong>
      {s.spend ? (
        <p style={{ margin: '4px 0' }}>
          Spent ${s.spend.settled.toFixed(4)} of ${Number(s.budget).toFixed(2)}
          {s.spend.reserved ? ` · $${s.spend.reserved.toFixed(4)} reserved for requests in progress` : ''}. Costs are calculated from the tokens Anthropic reports for each request.
        </p>
      ) : null}
      <p style={{ margin: '4px 0', color: s.keyPresent ? undefined : '#9b1c1c' }}>API key on the server: {s.keyPresent ? 'present' : 'missing (set ANTHROPIC_API_KEY)'}</p>
    </div>
  )
}
