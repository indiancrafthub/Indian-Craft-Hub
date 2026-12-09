import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { getBrand } from '@/lib/brand'
import { getAllCategories, getSiteSettings, NOINDEX, SERVER_URL } from '@/lib/payload'

import './styles.css'

export async function generateMetadata(): Promise<Metadata> {
  const [settings, brand] = await Promise.all([getSiteSettings(), getBrand()])
  return {
    metadataBase: new URL(SERVER_URL),
    title: brand.name ? { default: brand.name, template: `%s | ${brand.name}` } : { default: 'Home', template: '%s' },
    description: settings.defaultMetaDescription ?? undefined,
    openGraph: { siteName: brand.name || undefined, locale: 'en_IN', type: 'website' },
    icons: brand.logoUrl ? { icon: brand.logoUrl } : undefined,
    robots: NOINDEX ? { index: false, follow: false } : { index: true, follow: true },
  }
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const [brand, categories] = await Promise.all([getBrand(), getAllCategories()])

  return (
    <html lang="en-IN">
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
                <img src={brand.logoUrl} alt={brand.name ? '' : 'Home'} className="h-10 w-auto max-w-[160px] object-contain" />
              ) : null}
              {brand.name}
            </Link>
            <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <Link href="/blog" className="font-medium hover:text-orange-800">
                Blog
              </Link>
              {categories.slice(0, 6).map((category) => (
                <Link key={category.id} href={`/category/${category.slug}`} className="text-stone-600 hover:text-orange-800">
                  {category.name}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          {children}
        </main>
        <footer className="mt-16 border-t border-stone-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-stone-500 sm:flex-row sm:justify-between sm:px-6">
            <p>{brand.name ? `© ${new Date().getFullYear()} ${brand.name}` : null}</p>
            {brand.tagline ? <p>{brand.tagline}</p> : null}
          </div>
        </footer>
      </body>
    </html>
  )
}
