'use client'

import { ExternalLink, HelpCircle } from 'lucide-react'

import { HELP, type HelpKey } from '@/lib/helpLinks'

/** Collapsible "How to get this" box: steps and official links for one ID, code or key. */
export function HowToGet({ topic, open = false, compact = false }: { topic: HelpKey; open?: boolean; compact?: boolean }) {
  const h = HELP[topic]
  if (!h) return null
  if (compact) {
    return (
      <span style={{ display: 'inline-flex', gap: 10, flexWrap: 'wrap' }}>
        {h.links.map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--brand-600, #ea580c)', fontSize: 12 }}>
            {l.label}
            <ExternalLink size={11} aria-hidden />
          </a>
        ))}
      </span>
    )
  }
  return (
    <details className="ich-howto" open={open}>
      <summary>
        <HelpCircle size={14} aria-hidden /> How to get: {h.title}
      </summary>
      <ol>
        {h.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="ich-howto__links">
        {h.links.map((l) => (
          <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
            {l.label} <ExternalLink size={12} aria-hidden />
          </a>
        ))}
      </div>
    </details>
  )
}

/** Payload UI field wrapper: admin.components.Field with clientProps { topic }. */
export function HowToGetField({ topic, open }: { topic: HelpKey; open?: boolean }) {
  return (
    <div style={{ marginBottom: 'var(--base, 20px)' }}>
      <HowToGet topic={topic} open={open} />
    </div>
  )
}
