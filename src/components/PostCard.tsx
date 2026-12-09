import Image from 'next/image'
import Link from 'next/link'

/** Plain, serialisable card data so the same card renders on the server and in "Load more". */
export type CardData = {
  id: number | string
  slug: string
  title: string
  excerpt: string
  date: string
  categoryName?: string
  categorySlug?: string
  imageUrl?: string
  imageAlt?: string
}

export function PostCard({ post }: { post: CardData }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm transition hover:shadow-md">
      <Link href={`/blog/${post.slug}`} className="block aspect-[16/10] overflow-hidden bg-gradient-to-br from-amber-100 via-orange-100 to-rose-100" tabIndex={-1} aria-hidden="true">
        {post.imageUrl ? (
          <Image
            src={post.imageUrl}
            alt={post.imageAlt ?? ''}
            width={640}
            height={400}
            className="h-full w-full object-cover transition group-hover:scale-[1.02]"
          />
        ) : (
          <span className="flex h-full items-center justify-center font-serif text-4xl text-orange-800/40">
            {post.title.charAt(0)}
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-stone-500">
          {post.categoryName && post.categorySlug ? (
            <Link href={`/category/${post.categorySlug}`} className="font-semibold text-orange-800 hover:underline">
              {post.categoryName}
            </Link>
          ) : null}
          {post.date ? <time>{post.date}</time> : null}
        </div>
        <h2 className="font-serif text-xl leading-snug text-stone-900">
          <Link href={`/blog/${post.slug}`} className="hover:text-orange-800">
            {post.title}
          </Link>
        </h2>
        {post.excerpt ? <p className="text-sm leading-relaxed text-stone-600">{post.excerpt}</p> : null}
      </div>
    </article>
  )
}
