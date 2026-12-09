'use client'

import { useRowLabel } from '@payloadcms/ui'

const TYPE: Record<string, string> = { custom: 'Custom Link', page: 'Page', post: 'Post', category: 'Category' }

/** Row title in the menu builder: "Shop  ·  Custom Link". */
export function MenuItemLabel() {
  const { data, rowNumber } = useRowLabel<{ type?: string; label?: string; page?: string; url?: string; submenu?: unknown[]; nested?: unknown[] }>()
  const fallback = data?.type === 'page' ? (data.page === 'blog' ? 'Blog' : data.page === 'home' ? 'Home' : '') : data?.url
  const title = data?.label?.trim() || fallback || `Menu item ${String((rowNumber ?? 0) + 1).padStart(2, '0')}`
  const kids = data?.submenu ?? data?.nested
  const subs = Array.isArray(kids) ? kids.length : 0
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
      <strong style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</strong>
      <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 99, background: 'var(--theme-elevation-100)', opacity: 0.85, whiteSpace: 'nowrap' }}>
        {TYPE[data?.type ?? 'custom'] ?? 'Custom Link'}
      </span>
      {subs ? <span style={{ fontSize: 12, opacity: 0.6, whiteSpace: 'nowrap' }}>{subs} sub item{subs > 1 ? 's' : ''}</span> : null}
    </span>
  )
}
