'use client'

import { useEffect, useState } from 'react'

import { pagesGet } from './api'

type Issue = { pageId: number; pageTitle: string; path: string; blockId: string; formId: number; formName: string | null; formStatus: string }

const WHY: Record<string, string> = {
  paused: 'is paused: visitors see the “not accepting responses” message',
  archived: 'is archived: visitors see the unavailable message',
  draft: 'is still a draft: visitors see the unavailable message',
  missing: 'was deleted: visitors see the unavailable message',
}

/** Above the Pages list: pages whose Form blocks point at a form that cannot take submissions. */
export function FormIssues() {
  const [issues, setIssues] = useState<Issue[]>([])
  useEffect(() => {
    pagesGet<{ issues: Issue[] }>('form-issues').then((r) => setIssues(r.issues), () => {})
  }, [])
  if (!issues.length) return null
  return (
    <div role="status" style={{ border: '1px solid #f0c36d', background: '#fff8e6', color: '#6b4a00', borderRadius: 10, padding: '12px 14px', marginBottom: 16, fontSize: 13 }}>
      <strong>
        {issues.length} form block{issues.length > 1 ? 's' : ''} cannot take submissions
      </strong>
      <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
        {issues.map((i) => (
          <li key={`${i.pageId}-${i.blockId}`}>
            <a href={`/studio/pages/${i.pageId}?block=${encodeURIComponent(i.blockId)}`}>{i.pageTitle}</a> ({i.path}) · block <code>{i.blockId.slice(0, 13)}</code>: form “{i.formName ?? `#${i.formId}`}” {WHY[i.formStatus] ?? `is ${i.formStatus}`}.
          </li>
        ))}
      </ul>
    </div>
  )
}
