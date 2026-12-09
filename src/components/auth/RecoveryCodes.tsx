'use client'

import { useState } from 'react'

import { Alert, Button } from './ui'

/** Shows recovery codes exactly once. The server keeps only hashes, so they can't be shown again. */
export function RecoveryCodes({ codes, next, nextLabel = 'Continue' }: { codes: string[]; next: string; nextLabel?: string }) {
  const [saved, setSaved] = useState(false)
  const text = `Indian Craft Hub recovery codes (each works once)\n\n${codes.join('\n')}\n`

  return (
    <div>
      <Alert kind="info">
        Save these recovery codes somewhere safe, like your password manager. Each one can be used once to sign in if you lose your authenticator or passkey.
        You won’t see them again.
      </Alert>
      <ul className="mb-4 grid grid-cols-2 gap-2 rounded-lg bg-stone-50 p-4 font-mono text-sm" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={() => void navigator.clipboard?.writeText(text)}>
          Copy
        </Button>
        <a
          className="inline-flex items-center rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
          download="indian-craft-hub-recovery-codes.txt"
        >
          Download
        </a>
      </div>
      <label className="mb-4 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1" />
        I have saved my recovery codes.
      </label>
      <Button type="button" disabled={!saved} className="w-full" onClick={() => window.location.assign(next)}>
        {nextLabel}
      </Button>
    </div>
  )
}
