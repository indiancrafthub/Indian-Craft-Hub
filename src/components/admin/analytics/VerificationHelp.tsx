/** Server component: explains the two Search Console verification routes without duplicating the token field. */
import { getPayloadClient } from '@/lib/payload'

export async function VerificationHelp() {
  const payload = await getPayloadClient()
  const seo = await payload.findGlobal({ slug: 'seo-settings', depth: 0, overrideAccess: true })
  const token = seo.googleVerification
  return (
    <div style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 16 }}>
      <p style={{ margin: '0 0 6px' }}>
        <strong>Google Search Console</strong>: {token ? <>an HTML-tag token is saved and added to the Home page head.</> : <>no HTML-tag token saved yet.</>}{' '}
        <a href="/admin/globals/seo-settings">Edit it in SEO &amp; indexing</a> (one place, so it is never duplicated).
      </p>
      <p style={{ margin: '0 0 6px' }}>
        <strong>DNS verification (recommended for a Domain property)</strong>: in Search Console choose “Domain”, copy the <code>google-site-verification=…</code> TXT record, add it at your DNS provider for the bare
        domain, wait for it to propagate, then press Verify in Search Console. Nothing is needed on this site.
      </p>
      <p style={{ margin: 0 }}>Verification only proves ownership. Report data needs the separate read-only connection under Reports → Connections.</p>
    </div>
  )
}
