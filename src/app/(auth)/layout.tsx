import type { Metadata } from 'next'
import Link from 'next/link'

import '../(frontend)/styles.css'

export const metadata: Metadata = {
  title: { default: 'Sign in', template: '%s | Indian Craft Hub' },
  robots: { index: false, follow: false },
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen bg-stone-100 text-stone-800 antialiased">
        <header className="px-4 py-5 sm:px-6">
          <Link href="/" className="font-serif text-xl font-semibold text-orange-900">
            Indian Craft Hub
          </Link>
        </header>
        <main className="px-4 pb-16 sm:px-6">{children}</main>
      </body>
    </html>
  )
}
