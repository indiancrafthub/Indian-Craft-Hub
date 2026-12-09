'use client'

import { NavGroup, useNav } from '@payloadcms/ui'
import { type LucideIcon, ShieldCheck, SlidersHorizontal, Sparkles, Users } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

/** Desktop and laptop screens: the admin menu always stays open (Payload closes it below 1440px). */
export function NavKeepOpen() {
  const { navOpen, setNavOpen } = useNav()
  useEffect(() => {
    const keepOpen = () => {
      if (window.innerWidth > 1024 && !navOpen) setNavOpen(true)
    }
    keepOpen()
    window.addEventListener('resize', keepOpen)
    return () => window.removeEventListener('resize', keepOpen)
  }, [navOpen, setNavOpen])
  return null
}

export type NavItem = { href: string; label: string; Icon: LucideIcon; active: boolean }

/**
 * A menu group built on Payload's own NavGroup: the same heading, chevron, animation and
 * remembered open/closed state as the built-in groups. The heading icon comes from nav-icons.scss.
 */
export function NavSection({ label, items }: { label: string; items: NavItem[] }) {
  if (items.length === 0) return null
  return (
    <NavGroup label={label} isOpen>
      {items.map(({ href, label: text, Icon, active }) => (
        <Link key={href} href={href} prefetch={false} className={`nav__link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
          <Icon size={16} aria-hidden style={{ opacity: 0.75, flexShrink: 0 }} />
          <span className="nav__link-label">{text}</span>
        </Link>
      ))}
    </NavGroup>
  )
}

const ICONS = { general: SlidersHorizontal, ai: Sparkles, security: ShieldCheck, team: Users } as const
export type SettingsLink = { key: keyof typeof ICONS; label: string; href: string }

/** "Settings" group in the admin menu. */
export function SettingsNavLinks({ links }: { links: SettingsLink[] }) {
  const pathname = usePathname()
  return (
    <NavSection
      label="Settings"
      items={links.map((l) => ({ href: l.href, label: l.label, Icon: ICONS[l.key], active: pathname === l.href || pathname.startsWith(`${l.href}/`) }))}
    />
  )
}
