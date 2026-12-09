import type { Access, Field, FieldAccess, GlobalConfig, PayloadRequest } from 'payload'

import { audit } from '../auth/audit'
import { hasRole, isStaff, staffUser } from '../auth/roles'
import { validateId } from '../analytics/ids'

/** Owner always; an Admin only when the Owner has listed them under "Authorised admins". */
export async function canManageAnalytics(req: PayloadRequest): Promise<boolean> {
  const u = staffUser(req)
  if (!u) return false
  if (u.role === 'owner') return true
  if (u.role !== 'admin') return false
  const g = (await req.payload.findGlobal({ slug: 'analytics-settings', depth: 0, overrideAccess: true, req })) as { authorisedAdmins?: (number | { id: number })[] | null }
  return (g.authorisedAdmins ?? []).some((a) => (typeof a === 'object' ? a.id : a) === u.id)
}
const manage: Access = ({ req }) => canManageAnalytics(req)
const ownerOnly: FieldAccess = ({ req }) => hasRole(req, 'owner')

const modeField = (name: string, label: string): Field => ({
    name,
    label,
    type: 'select',
    defaultValue: 'off',
    options: [
      { label: 'Off', value: 'off' },
      { label: 'Direct tag (this site loads it)', value: 'direct' },
      { label: 'Managed in Google Tag Manager', value: 'gtm' },
    ],
    admin: { description: '“Managed in GTM” suppresses the direct tag so nothing is counted twice; configure the tag inside your GTM container.' },
  })

const status = (name: string, label: string) => ({
  name,
  label,
  type: 'group' as const,
  admin: { readOnly: true, description: 'Filled in by “Test connection”. Three separate facts: an ID is saved, the tag is configured on the live page, and report access works.' },
  fields: [
    { name: 'tagDetectedAt', label: 'Tag detected on the live site', type: 'date' as const, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' as const } } },
    { name: 'reportAccessAt', label: 'Report access verified', type: 'date' as const, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' as const } } },
    { name: 'lastTestAt', label: 'Last test', type: 'date' as const, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' as const } } },
    { name: 'lastError', label: 'Last problem', type: 'text' as const, admin: { readOnly: true } },
  ],
})

export const AnalyticsSettings: GlobalConfig = {
  slug: 'analytics-settings',
  label: 'Analytics & tracking',
  admin: { group: false, description: 'Measurement and site-verification IDs. Tracking is always off on localhost, staging, previews, the admin and sign-in pages.' },
  access: { read: isStaff, update: manage },
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (data.ga4?.mode === 'gtm' && !data.gtm?.containerId) throw new Error('GA4 is set to “Managed in GTM” but no GTM container ID is saved.')
        if (data.meta?.mode === 'gtm' && !data.gtm?.containerId) throw new Error('Meta Pixel is set to “Managed in GTM” but no GTM container ID is saved.')
        if (data.ga4?.mode === 'direct' && !data.ga4?.measurementId) throw new Error('Add the GA4 Measurement ID or switch GA4 off.')
        if (data.meta?.mode === 'direct' && !data.meta?.pixelId) throw new Error('Add the Meta Pixel ID or switch the Pixel off.')
        for (const k of ['measurementId', 'propertyId'] as const) if (data.ga4?.[k]) data.ga4[k] = String(data.ga4[k]).trim()
        if (data.gtm?.containerId) data.gtm.containerId = String(data.gtm.containerId).trim().toUpperCase()
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req }) => {
        const pick = (d: typeof doc) => JSON.stringify({ ga4: d?.ga4 && { ...d.ga4, status: undefined }, gtm: d?.gtm && { ...d.gtm, status: undefined }, meta: d?.meta && { ...d.meta, status: undefined }, bing: d?.bingVerification, admins: d?.authorisedAdmins })
        if (pick(doc) !== pick(previousDoc)) await audit({ event: 'analytics.settings_changed', outcome: 'success', actorId: staffUser(req)?.id ?? null, details: { ga4: String(doc.ga4?.mode ?? 'off'), meta: String(doc.meta?.mode ?? 'off'), gtm: Boolean(doc.gtm?.containerId) } })
        const { invalidateAll } = await import('../site-pages/revalidate')
        await invalidateAll()
        return doc
      },
    ],
  },
  fields: [
    {
      name: 'snippet',
      type: 'ui',
      admin: { components: { Field: '/components/admin/analytics/SnippetPaste#SnippetPaste' } },
    },
    {
      name: 'ga4',
      label: 'Google Analytics 4',
      type: 'group',
      fields: [
        modeField('mode', 'GA4 tag'),
        { name: 'ga4Help', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'ga4Measurement' } } } } },
        { name: 'ga4PropertyHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'ga4Property' } } } } },
        { name: 'measurementId', label: 'Measurement ID (G-…)', type: 'text', validate: (v: unknown) => validateId('ga4', v), admin: { description: 'Admin → Data streams → Web → Measurement ID. Used by the tag.' } },
        { name: 'propertyId', label: 'Property ID (numbers)', type: 'text', validate: (v: unknown) => validateId('ga4Property', v), admin: { description: 'Admin → Property details. Used only for reports (Data API), never on the page.' } },
        status('status', 'GA4 status'),
      ],
    },
    {
      name: 'gtm',
      label: 'Google Tag Manager',
      type: 'group',
      fields: [
        { name: 'gtmHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'gtm' } } } } },
        { name: 'containerId', label: 'Container ID (GTM-…)', type: 'text', validate: (v: unknown) => validateId('gtm', v), admin: { description: 'Loaded only after the visitor consents. Use the custom event “page_view” as the GA4 trigger and switch off GTM’s History Change trigger to avoid double page views.' } },
        status('status', 'GTM status'),
      ],
    },
    {
      name: 'meta',
      label: 'Meta Pixel',
      type: 'group',
      fields: [modeField('mode', 'Meta Pixel'), { name: 'metaHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'metaPixel' } } } } }, { name: 'pixelId', label: 'Pixel ID', type: 'text', validate: (v: unknown) => validateId('metaPixel', v) }, status('status', 'Pixel status')],
    },
    {
      type: 'collapsible',
      label: 'Search engine verification',
      fields: [
        { name: 'searchConsoleHelp', type: 'ui', admin: { components: { Field: '/components/admin/analytics/VerificationHelp#VerificationHelp' } } },
        { name: 'bingHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'bing' } } } } },
        { name: 'bingVerification', label: 'Bing Webmaster verification (msvalidate.01, optional)', type: 'text', validate: (v: unknown) => validateId('bingVerification', v) },
      ],
    },
    {
      name: 'consent',
      label: 'Consent',
      type: 'group',
      admin: { description: 'Analytics and advertising consent are asked separately. Nothing loads until the visitor agrees; visitors can change their choice from the footer link at any time.' },
      fields: [
        { name: 'message', type: 'textarea', maxLength: 400, defaultValue: 'We use optional cookies to understand how the site is used (analytics) and to measure our ads (advertising). You can change this at any time.' },
        { name: 'privacyUrl', label: 'Privacy policy URL', type: 'text', defaultValue: '/privacy' },
      ],
    },
    {
      name: 'perf',
      label: 'Performance tests',
      type: 'group',
      fields: [
        {
          name: 'schedule',
          label: 'Scheduled lab tests',
          type: 'select',
          defaultValue: 'off',
          options: [
            { label: 'Off (tests run only when someone presses Run test)', value: 'off' },
            { label: 'Weekly mobile baseline of the key pages (local lab test)', value: 'weekly' },
          ],
        },
      ],
    },
    {
      name: 'authorisedAdmins',
      label: 'Admins allowed to manage analytics',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      filterOptions: { role: { equals: 'admin' } },
      access: { update: ownerOnly, create: ownerOnly },
      admin: { description: 'Owner only. SEO Helpers and Editors always get read-only reports.' },
    },
  ],
}
