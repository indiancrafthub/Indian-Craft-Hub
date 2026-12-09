'use client'

import { Check, Copy, Download, KeySquare } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { useBrand } from './brand'
import { Button, cx } from './ui'

/** Shows recovery codes exactly once. The server keeps only hashes, so they can't be shown again. */
export function RecoveryCodes({ codes, next, nextLabel = 'Continue' }: { codes: string[]; next: string; nextLabel?: string }) {
  const brand = useBrand()
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const text = `${brand.name ? `${brand.name} ` : ''}recovery codes (each works once)\n\n${codes.join('\n')}\n`

  return (
    <div>
      <div className="mb-5 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-900 animate-fade-in">
        <KeySquare className="mt-0.5 size-5 shrink-0 text-amber-600" />
        <p>Save these codes in your password manager. Each one signs you in once if you lose your phone or passkey. You won’t see them again.</p>
      </div>
      <ul className="mb-5 grid grid-cols-2 gap-2" aria-label="Recovery codes">
        {codes.map((c, i) => (
          <li
            key={c}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-center font-mono text-sm tracking-wide text-stone-800 shadow-sm animate-fade-up"
            style={{ animationDelay: `${i * 45}ms` }}
          >
            {c}
          </li>
        ))}
      </ul>
      <div className="mb-5 grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            await navigator.clipboard?.writeText(text)
            setCopied(true)
            toast.success('Recovery codes copied')
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          {copied ? <Check className="size-4 text-emerald-600 animate-pop" /> : <Copy className="size-4" />} {copied ? 'Copied' : 'Copy'}
        </Button>
        <a
          className="inline-flex h-[52px] items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-white text-[15px] font-semibold text-stone-800 shadow-sm transition hover:border-stone-300 hover:bg-stone-50 active:scale-[0.98]"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
          download="indian-craft-hub-recovery-codes.txt"
          onClick={() => toast.success('Recovery codes downloaded')}
        >
          <Download className="size-4" /> Download
        </a>
      </div>
      <label className="mb-5 flex cursor-pointer items-center gap-3 rounded-2xl border border-stone-200 bg-white/70 p-4 text-sm font-medium text-stone-700 transition hover:border-stone-300">
        <span className={cx('flex size-6 items-center justify-center rounded-lg border-2 transition-all', saved ? 'border-emerald-500 bg-emerald-500' : 'border-stone-300')}>
          {saved ? <Check className="size-4 text-white animate-pop" strokeWidth={3} /> : null}
        </span>
        <input type="checkbox" className="sr-only" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        I’ve saved my recovery codes somewhere safe
      </label>
      <Button type="button" disabled={!saved} className="w-full" onClick={() => window.location.assign(next)}>
        {nextLabel}
      </Button>
    </div>
  )
}
