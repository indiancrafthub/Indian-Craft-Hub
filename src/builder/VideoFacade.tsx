'use client'

import { useState } from 'react'

function parse(url: string): { kind: 'youtube' | 'vimeo' | 'file'; id: string } | null {
  const yt = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,20})/i.exec(url)
  if (yt) return { kind: 'youtube', id: yt[1] }
  const vm = /vimeo\.com\/(?:video\/)?(\d{5,12})/i.exec(url)
  if (vm) return { kind: 'vimeo', id: vm[1] }
  if (/^https:\/\/\S+\.(mp4|webm)(\?\S*)?$/i.test(url)) return { kind: 'file', id: url }
  return null
}

/**
 * Click-to-load video: only a poster and a play button until the visitor asks for the video,
 * so no third-party player loads with the page. YouTube plays from youtube-nocookie.com.
 */
export function VideoFacade({ url, title, poster, preview }: { url: string; title: string; poster: string | null; preview?: boolean }) {
  const [play, setPlay] = useState(false)
  const v = parse(url)
  if (!v) return null

  if (v.kind === 'file') {
    return (
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video controls preload="none" poster={poster ?? undefined} className="aspect-video w-full rounded-2xl bg-stone-900" aria-label={title}>
        <source src={v.id} />
      </video>
    )
  }

  if (play && !preview) {
    const src = v.kind === 'youtube' ? `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0` : `https://player.vimeo.com/video/${v.id}?autoplay=1&dnt=1`
    return (
      <iframe
        src={src}
        title={title}
        className="aspect-video w-full rounded-2xl"
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowFullScreen
        loading="lazy"
      />
    )
  }

  const thumb = poster ?? (v.kind === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : null)
  return (
    <button
      type="button"
      onClick={() => setPlay(true)}
      className="group relative block aspect-video w-full overflow-hidden rounded-2xl bg-stone-900 text-left"
      aria-label={`Play video: ${title}`}
    >
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover opacity-90 transition group-hover:opacity-100" />
      ) : null}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/90 text-2xl text-stone-900 shadow-lg" aria-hidden="true">
          ▶
        </span>
      </span>
      <span className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 p-4 text-sm font-medium text-white">{title}</span>
    </button>
  )
}
