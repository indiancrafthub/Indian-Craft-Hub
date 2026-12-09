import Link from 'next/link'
import type { ServerProps } from 'payload'

import { getBrand } from '@/lib/brand'
import { DEFAULT_PALETTE } from '@/lib/palette'

import { type SettingsLink, SettingsNavLinks } from './NavClient'

/** Settings menu: General (Super Admin / Admin) and Security & MFA (everyone). Team access lives in Security → Users. */
export function SecurityNav({ user }: ServerProps) {
  const role = (user as { role?: string } | undefined)?.role
  const links: SettingsLink[] = []
  if (role === 'owner' || role === 'admin') {
    links.push({ key: 'general', label: 'General', href: '/admin/globals/site-settings' })
    links.push({ key: 'ai', label: 'AI assistant', href: '/admin/globals/ai-settings' })
  }
  links.push({ key: 'security', label: 'Security & MFA', href: '/auth/account' })
  return <SettingsNavLinks links={links} />
}

/** Top of the admin menu: logo (or initial) and business name. */
export async function NavBrand() {
  const brand = await getBrand()
  const p = brand.palette ?? DEFAULT_PALETTE
  const linkStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '0 0 12px',
    marginBottom: 8,
    borderBottom: '1px solid var(--theme-elevation-100)',
    textDecoration: 'none',
    color: 'var(--theme-text)',
  } as const
  if (brand.logoUrl) {
    // The logo usually contains the name already: show it at full width.
    return (
      <Link href="/admin" style={linkStyle} aria-label={brand.name || 'Dashboard'}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={brand.logoUrl} alt={brand.name} style={{ display: 'block', maxWidth: '100%', height: brand.logoSize.admin, width: 'auto', objectFit: 'contain' }} />
      </Link>
    )
  }
  return (
    <Link href="/admin" style={linkStyle}>
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 44,
          height: 44,
          flexShrink: 0,
          borderRadius: 12,
          color: '#fff',
          fontWeight: 700,
          fontSize: 20,
          background: `linear-gradient(135deg, ${p.primary}, ${p.secondary}, ${p.accent})`,
        }}
      >
        {brand.name.slice(0, 1).toUpperCase()}
      </span>
      <span style={{ minWidth: 0 }}>
        <strong style={{ display: 'block', fontSize: 16, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{brand.name}</strong>
        {brand.tagline ? (
          <span style={{ display: 'block', fontSize: 12, opacity: 0.6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{brand.tagline}</span>
        ) : null}
      </span>
    </Link>
  )
}
