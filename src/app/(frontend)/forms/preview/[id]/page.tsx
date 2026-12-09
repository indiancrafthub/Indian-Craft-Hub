import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'

import { FormEmbed } from '@/components/forms/FormEmbed'
import { loadForm } from '@/forms/load'
import { can } from '@/forms/permissions'
import { getPayloadClient } from '@/lib/payload'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Form preview', robots: { index: false, follow: false } }

type Props = { params: Promise<{ id: string }> }

/** Draft preview: signed-in staff allowed to embed forms only. Submissions are switched off here. */
export default async function FormPreviewPage({ params }: Props) {
  const { id } = await params
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  if (!user) redirect(`/auth?next=${encodeURIComponent(`/forms/preview/${id}`)}`)
  if (!can({ user }, 'embedForms')) notFound()
  const form = await loadForm({ id })
  if (!form) notFound()
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-serif text-3xl text-stone-900">{form.name}</h1>
      <FormEmbed formId={form.id} sourcePath={`/forms/preview/${form.id}`} pageTitle={form.name} preview />
    </div>
  )
}
