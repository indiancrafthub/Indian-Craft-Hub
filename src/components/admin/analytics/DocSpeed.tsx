'use client'

/** Post (and Page) editor panel: "Analytics for this page" and the Speed & accessibility tests. */
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'

import { PageAnalytics } from './PageAnalytics'
import { PerformancePanel } from './PerformancePanel'

export function DocSpeed() {
  const { id, collectionSlug, hasPublishedDoc } = useDocumentInfo()
  const slug = useFormFields(([f]) => f.slug?.value as string | undefined)
  const pathField = useFormFields(([f]) => f.path?.value as string | undefined)
  if (!id) return null
  const path = collectionSlug === 'posts' ? (slug ? `/blog/${slug}` : null) : (pathField ?? null)
  return (
    <div style={{ marginTop: 24 }}>
      <h3 style={{ marginBottom: 4 }}>Analytics for this {collectionSlug === 'posts' ? 'post' : 'page'}</h3>
      {path ? <PageAnalytics path={path} published={Boolean(hasPublishedDoc)} /> : <p>Save with a slug first.</p>}
      <h3 style={{ margin: '20px 0 4px' }}>Speed &amp; accessibility</h3>
      {path && hasPublishedDoc ? <PerformancePanel fixedPath={path} compact /> : <p style={{ fontSize: 13 }}>Publish first: tests run against the public page, never drafts.</p>}
    </div>
  )
}
