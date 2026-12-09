import '@fontsource-variable/plus-jakarta-sans'
import type { Metadata } from 'next'
import { connection } from 'next/server'
import { Toaster } from 'sonner'

import { BrandProvider } from '@/components/auth/brand'
import { getBrand } from '@/lib/brand'

import './auth.css'

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand()
  return {
    title: { default: brand.name || 'Welcome', template: brand.name ? `%s | ${brand.name}` : '%s' },
    robots: { index: false, follow: false },
    icons: brand.iconUrl ? { icon: brand.iconUrl } : undefined,
  }
}

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Always rendered per request, so a new name, logo or colour set shows immediately.
  await connection()
  const brand = await getBrand()
  return (
    <html lang={brand.language}>
      <head>{brand.css ? <style id="brand-theme" dangerouslySetInnerHTML={{ __html: brand.css }} /> : null}</head>
      <body className="auth-root min-h-screen bg-stone-50 font-display text-stone-800 antialiased">
        <BrandProvider value={{ name: brand.name, tagline: brand.tagline, logoUrl: brand.logoUrl, logoHeight: brand.logoSize.signIn }}>{children}</BrandProvider>
        <Toaster
          position="top-right"
          richColors
          closeButton
          duration={4500}
          toastOptions={{ style: { fontFamily: 'var(--font-display)', borderRadius: '14px' } }}
        />
      </body>
    </html>
  )
}
