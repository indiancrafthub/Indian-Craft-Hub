import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-20 text-center">
      <p className="text-sm font-semibold uppercase tracking-wide text-orange-800">404</p>
      <h1 className="mt-2 font-serif text-4xl text-stone-900">Page not found</h1>
      <p className="mt-4 text-stone-600">The page you’re looking for doesn’t exist or has moved.</p>
      <Link href="/blog" className="mt-8 inline-block rounded-full bg-orange-800 px-6 py-3 text-sm font-semibold text-white hover:bg-orange-900">
        Browse the blog
      </Link>
    </div>
  )
}
