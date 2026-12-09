'use client'

import { useNav } from '@payloadcms/ui'
import { Settings2, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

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

const ICONS = { general: SlidersHorizontal, security: ShieldCheck, team: Users } as const
export type SettingsLink = { key: keyof typeof ICONS; label: string; href: string }

/** "Settings" group in the admin menu, styled like Payload's own nav groups. */
export function SettingsNavLinks({ links }: { links: SettingsLink[] }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(true)
  return (
    <div className="nav-group" style={{ marginTop: 8 }}>
      <button type="button" className="nav-group__toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="nav-group__label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Settings2 size={14} /> Settings
        </span>
        <span style={{ fontSize: 10, opacity: 0.6, transform: open ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform .2s' }}>▼</span>
      </button>
      {open ? (
        <div className="nav-group__content">
          {links.map((l) => {
            const Icon = ICONS[l.key]
            const active = pathname === l.href || pathname.startsWith(`${l.href}/`)
            return (
              <Link
                key={l.key}
                href={l.href}
                prefetch={false}
                className={`nav__link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                                <Icon size={16} style={{ opacity: 0.75, flexShrink: 0 }} />
                <span className="nav__link-label">{l.label}</span>
              </Link>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
