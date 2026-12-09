'use client'

import { useEffect, useState } from 'react'

import type { BlockAdapters } from '@/builder/config'
import { FormFrame, Placeholder, PostGridView } from '@/builder/ui'
import { pagesGet } from '@/components/admin/pages/api'
import type { CardData } from '@/components/PostCard'
import { FormClient } from '@/components/forms/FormClient'
import type { PublicForm } from '@/forms/types'

import { formField, htmlField, mediaField, richtextField } from './fields'

/* Small client caches so the canvas does not refetch on every keystroke. */
const postCache = new Map<number, Promise<CardData[]>>()
const formCache = new Map<number, Promise<{ status: string; form: PublicForm | null }>>()
export const forgetForm = (id: number) => formCache.delete(id)

function LatestPostsPreview({ heading, count = 3, showAll }: { heading?: string; count?: number; showAll?: boolean }) {
  const [cards, setCards] = useState<CardData[] | null>(null)
  useEffect(() => {
    if (!postCache.has(count)) postCache.set(count, pagesGet<{ cards: CardData[] }>('posts', { count }).then((r) => r.cards))
    postCache.get(count)!.then(setCards, () => setCards([]))
  }, [count])
  if (!cards) return <Placeholder>Loading the latest posts…</Placeholder>
  return <PostGridView heading={heading} cards={cards} showAll={showAll} />
}

/**
 * Editor preview of a Form block: the real form, read-only. Submitting is switched off, so the
 * editor never creates entries, sends mail or adds subscribers.
 */
function FormPreview({ formId, heading, description, width }: { formId?: number | null; heading?: string; description?: string; width?: 'narrow' | 'medium' | 'full' }) {
  const [state, setState] = useState<{ status: string; form: PublicForm | null } | null>(null)
  useEffect(() => {
    if (!formId) return
    if (!formCache.has(formId)) formCache.set(formId, pagesGet('form', { id: formId }))
    formCache.get(formId)!.then(setState, () => setState({ status: 'missing', form: null }))
  }, [formId])
  if (!formId) return <Placeholder>Choose a form in the panel on the right.</Placeholder>
  if (!state) return <Placeholder>Loading form…</Placeholder>
  const notice =
    state.status === 'missing'
      ? 'This form was deleted. Visitors see “This form is not available right now.”'
      : state.status !== 'published'
        ? `This form is ${state.status}. Visitors see its unavailable message instead of the fields.`
        : null
  return (
    <FormFrame heading={heading} description={description} width={width}>
      {notice ? <Placeholder tone="warn">{notice}</Placeholder> : null}
      {state.form ? (
        <section className="not-prose rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8" aria-label={state.form.name}>
          <FormClient form={state.form} renderToken="" sourcePath="/studio" pageTitle="" preview />
        </section>
      ) : null}
    </FormFrame>
  )
}

export function editorAdapters(opts: { role: string; canHtml: boolean }): BlockAdapters {
  return {
    role: opts.role,
    canHtml: opts.canHtml,
    fields: { media: mediaField, form: formField, richtext: richtextField, html: htmlField },
    LatestPosts: (p) => <LatestPostsPreview heading={p.heading} count={p.count} showAll={p.showAll} />,
    Form: (p) => <FormPreview formId={p.formId} heading={p.heading} description={p.description} width={p.width} />,
    PostListing: () => (
      <Placeholder>
        Blog article listing: the posts appear here on the live page, newest first, with the pagination or “Load more” mode chosen in Settings → Blog. There is always exactly one listing.
      </Placeholder>
    ),
    LegacyContent: () => <Placeholder>Original page text (from before the builder). It is shown as it was; convert it by adding blocks and removing this one.</Placeholder>,
  }
}
