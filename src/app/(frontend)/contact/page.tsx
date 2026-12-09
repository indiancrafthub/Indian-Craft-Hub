import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { PageView } from '@/builder/PageView'
import { FormEmbed } from '@/components/forms/FormEmbed'
import { loadForm } from '@/forms/load'
import { getLivePage, pageMetadata } from '@/site-pages/data'

export const dynamic = 'force-dynamic'

/**
 * /contact: the published Contact page from Pages (role "Contact"). Until one is published, the
 * original hosted form page is shown: the form whose slug is "contact" (a 404 while it is a draft).
 */
export async function generateMetadata(): Promise<Metadata> {
  const page = await getLivePage('/contact')
  if (page) return pageMetadata(page)
  return { title: 'Contact us', alternates: { canonical: '/contact' } }
}

export default async function ContactPage() {
  const page = await getLivePage('/contact')
  if (page) return <PageView page={page} />

  const form = await loadForm({ slug: 'contact' })
  if (!form || (form.status !== 'published' && form.status !== 'paused')) notFound()
  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-8">
        <h1 className="font-serif text-4xl text-stone-900 sm:text-5xl">Contact us</h1>
        <p className="mt-3 text-lg text-stone-600">Questions, orders or collaborations: send us a message and we will reply by email.</p>
      </header>
      <FormEmbed formId={form.id} sourcePath="/contact" pageTitle="Contact us" />
    </div>
  )
}
