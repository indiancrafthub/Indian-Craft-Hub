'use client'

/** Live explanation in the Payload editor of whether rating markup will be emitted, and why. */
import { useAllFormFields, useDocumentInfo } from '@payloadcms/ui'

import { ratingDecision } from '@/site-pages/schema'

export function RatingStatus() {
  const [fields] = useAllFormFields()
  const { collectionSlug } = useDocumentInfo()
  const v = (k: string) => fields[`pageSchema.${k}`]?.value as never
  const d = ratingDecision(
    { itemType: v('itemType'), name: v('name'), ratingValue: v('ratingValue'), bestRating: v('bestRating'), worstRating: v('worstRating'), ratingCount: v('ratingCount'), reviewCount: v('reviewCount'), ratingsVisible: v('ratingsVisible') },
    { role: collectionSlug === 'posts' ? 'post' : String(fields.role?.value ?? 'standard'), pageTitle: String(fields.title?.value ?? ''), itemId: '#item' },
  )
  return (
    <div role="status" style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 8, padding: 10, margin: '8px 0', background: d.emit ? 'var(--theme-success-50, #e6f4ea)' : 'var(--theme-elevation-50)' }}>
      {d.reasons.map((r) => (
        <div key={r} style={{ fontSize: 13 }}>
          {r}
        </div>
      ))}
      {d.errors.length ? (
        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13, color: 'var(--theme-error-600, #9b1c1c)' }}>
          {d.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
