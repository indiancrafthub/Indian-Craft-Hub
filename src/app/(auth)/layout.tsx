import '@fontsource-variable/plus-jakarta-sans'
import type { Metadata } from 'next'
import { Toaster } from 'sonner'

import './auth.css'

export const metadata: Metadata = {
  title: { default: 'Welcome', template: '%s | Indian Craft Hub' },
  robots: { index: false, follow: false },
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="auth-root min-h-screen bg-stone-50 font-display text-stone-800 antialiased">
        {children}
        <Toaster position="top-center" richColors closeButton duration={4500} toastOptions={{ style: { fontFamily: 'var(--font-display)', borderRadius: '14px' } }} />
      </body>
    </html>
  )
}
