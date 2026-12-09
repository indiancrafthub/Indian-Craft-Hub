import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { Analytics, CookieSettingsLink } from '@/components/analytics/Analytics'
import { Credit } from '@/components/Credit'
import { FooterMenu, HeaderMenu, MobileMenu } from '@/components/SiteNav'
import { getBrand } from '@/lib/brand'
import { getMenu, type NavLink } from '@/lib/menus'
import { getAllCategories, getSiteSettings, NOINDEX, SERVER_URL } from '@/lib/payload'

import './styles.css'

export async function generateMetadata(): Promise<Metadata> {
  const [settings, brand] = await Promise.all([getSiteSettings(), getBrand()])
  return {
    metadataBase: new URL(SERVER_URL),
    title: brand.name ? { default: brand.name, template: `%s | ${brand.name}` } : { default: 'Home', template: '%s' },
    description: settings.defaultMetaDescription ?? undefined,
    openGraph: { siteName: brand.name || undefined, locale: 'en_IN', type: 'website' },
    icons: brand.iconUrl ? { icon: brand.iconUrl } : undefined,
    robots: NOINDEX ? { index: false, follow: false } : { index: true, follow: true },
  }
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const [brand, categories, mainMenu, mobileMenu, footerMenu, legalMenu] = await Promise.all([
    getBrand(),
    getAllCategories(),
    getMenu('main'),
    getMenu('mobile'),
    getMenu('footer'),
    getMenu('legal'),
  ])
  // No menu assigned to the header yet: Blog plus the first categories.
  const fallback: NavLink[] = [
    { label: 'Blog', href: '/blog', newTab: false, children: [] },
    ...categories.slice(0, 6).map((c) => ({ label: c.name, href: `/category/${c.slug}`, newTab: false, children: [] })),
  ]
  const headerItems = mainMenu ?? fallback
  const mobileItems = mobileMenu ?? headerItems

  return (
    <html lang={brand.language}>
      <head>{brand.css ? <style id="brand-theme" dangerouslySetInnerHTML={{ __html: brand.css }} /> : null}</head>
      <body className="min-h-screen bg-stone-50 text-stone-800 antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <Link href="/" className="flex items-center gap-3 font-serif text-2xl font-semibold text-orange-900">
              {brand.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brand.logoUrl}
                  alt={brand.name ? '' : 'Home'}
                  width={brand.logoWidth ?? undefined}
                  height={brand.logoHeight ?? undefined}
                  style={{ '--logo-h': `${brand.logoSize.website}px` } as React.CSSProperties}
                  className="h-[min(var(--logo-h),44px)] w-auto max-w-[min(60vw,calc(var(--logo-h)*5))] object-contain sm:h-(--logo-h)"
                />
              ) : null}
              {brand.name}
            </Link>
            <nav aria-label="Main" className="flex items-center">
              <HeaderMenu items={headerItems} />
              <MobileMenu items={mobileItems} />
            </nav>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          {children}
        </main>
        <footer className="mt-16 border-t border-stone-200 bg-white">
          {footerMenu?.length ? (
            <nav aria-label="Footer" className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
              <FooterMenu items={footerMenu} />
            </nav>
          ) : null}
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <Credit linkClassName="font-medium hover:text-orange-800" />
            {legalMenu?.length ? (
              <nav aria-label="Legal" className="flex flex-wrap gap-x-4 gap-y-1">
                {legalMenu.map((l, i) =>
                  l.newTab || /^(https?:|mailto:|tel:)/i.test(l.href) ? (
                    <a key={i} href={l.href} target={l.newTab ? '_blank' : undefined} rel={l.rel} title={l.title} className="hover:text-orange-800">
                      {l.label}
                    </a>
                  ) : (
                    <Link key={i} href={l.href} title={l.title} className="hover:text-orange-800">
                      {l.label}
                    </Link>
                  ),
                )}
              </nav>
            ) : brand.tagline ? (
              <p>{brand.tagline}</p>
            ) : null}
            <CookieSettingsLink className="hover:text-orange-800" />
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  )
}
