import { loadForm, toPublicForm } from '@/forms/load'
import { issueRenderToken } from '@/forms/spam'

import { FormClient } from './FormClient'

type Props = {
  formId?: number | string | null
  slug?: string
  /** Path of the page the form is placed on; saved with every entry. */
  sourcePath: string
  pageTitle?: string
  heading?: string | null
  /** Staff-only draft preview (the caller has already checked permissions). */
  preview?: boolean
  /**
   * Page-builder placements: a draft, archived or missing form shows the unavailable notice
   * (instead of rendering nothing), so a published page never silently loses its form.
   */
  showUnavailable?: boolean
}

function Unavailable({ heading, name, message }: { heading?: string | null; name: string; message: string }) {
  return (
    <section className="not-prose my-8 rounded-2xl border border-stone-200 bg-white p-6" aria-label={name}>
      {heading ? <h2 className="mb-3 font-serif text-2xl text-stone-900">{heading}</h2> : null}
      <p role="status" className="whitespace-pre-line text-stone-700">
        {message}
      </p>
    </section>
  )
}

/**
 * Server component that places a form on a page. Published forms render; paused forms show the
 * owner's "unavailable" message; drafts and archived forms render nothing for visitors.
 */
export async function FormEmbed({ formId, slug, sourcePath, pageTitle = '', heading, preview, showUnavailable }: Props) {
  const doc = await loadForm({ id: formId ?? undefined, slug })
  if (!doc) return showUnavailable ? <Unavailable heading={heading} name="Form" message="This form is not available right now." /> : null
  const form = toPublicForm(doc)

  if (!preview && form.status !== 'published') {
    if (form.status !== 'paused' && !showUnavailable) return null
    return <Unavailable heading={heading} name={form.name} message={form.messages.unavailable} />
  }

  return (
    <section className="not-prose my-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8" aria-label={heading || form.name}>
      {heading ? <h2 className="mb-5 font-serif text-2xl text-stone-900">{heading}</h2> : null}
      <FormClient form={form} renderToken={issueRenderToken()} sourcePath={sourcePath} pageTitle={pageTitle} preview={preview} />
    </section>
  )
}
