'use client'

/** AI suggestions inside the Payload editors (Posts, Forms, Media). Applies into the form; the person saves. */
import { useDocumentInfo, useForm } from '@payloadcms/ui'

import { AiAssist } from './AiAssist'

const LABELS: Record<string, string> = {
  seo_meta: 'SEO title & description',
  post_excerpt: 'Excerpt',
  form_copy: 'Success message',
  media_alt: 'Alt text',
}

export function DocAi({ features = [] }: { features?: string[] }) {
  const { id, collectionSlug } = useDocumentInfo()
  const { getDataByPath, dispatchFields, setModified } = useForm()
  if (!id) return <p style={{ fontSize: 12, color: '#78716c' }}>Save once to get AI suggestions.</p>
  return (
    <div>
      {features.map((f) => (
        <AiAssist
          key={f}
          feature={f}
          label={LABELS[f] ?? f}
          input={{ id, collection: collectionSlug }}
          getValue={(p) => getDataByPath(p)}
          setValue={(p, value) => {
            dispatchFields({ type: 'UPDATE', path: p, value })
            setModified(true)
          }}
          hint={f === 'seo_meta' || f === 'post_excerpt' ? 'Uses the last saved version of the content.' : undefined}
        />
      ))}
    </div>
  )
}
