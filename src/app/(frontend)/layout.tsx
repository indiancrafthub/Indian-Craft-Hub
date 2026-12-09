import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { getAllCategories, getSiteSettings, NOINDEX, SERVER_URL } from '@/lib/payload'

import './styles.css'

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSiteSettings()
  return {
    metadataBase: new URL(SERVER_URL),
    title: { default: settings.siteName, template: `%s | ${settings.siteName}` },
    description: settings.defaultMetaDescription ?? undefined,
    openGraph: { siteName: settings.siteName, locale: 'en_IN', type: 'website' },
    robots: NOINDEX ? { index: false, follow: false } : { index: true, follow: true },
  }
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const [settings, categories] = await Promise.all([getSiteSettings(), getAllCategories()])

  return (
    <html lang="en-IN">
      <body className="min-h-screen bg-stone-50 text-stone-800 antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-white focus:px-3 focus:py-2">
          Skip to content
        </a>
        <header className="border-b border-stone-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
            <Link href="/" className="font-serif text-2xl font-semibold text-orange-900">
              {settings.siteName}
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
            <p>
              © {new Date().getFullYear()} {settings.siteName}
            </p>
            {settings.tagline ? <p>{settings.tagline}</p> : null}
          </div>
        </footer>
      </body>
    </html>
  )
}
