import '@puckeditor/core/no-external.css'
import '../(frontend)/styles.css'

import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { getBrand } from '@/lib/brand'

/** Page Studio: its own root layout (no site header or footer), private and never indexed. */
export const metadata: Metadata = { title: 'Page Studio', robots: { index: false, follow: false }, icons: { icon: '/brand-icon' } }

export default async function StudioLayout({ children }: { children: ReactNode }) {
  const brand = await getBrand()
  return (
    <html lang={brand.language}>
      <body className="studio-root" style={{ margin: 0, fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', background: '#fbf7ee', color: '#292524' }}>
        {children}
      </body>
    </html>
  )
}
