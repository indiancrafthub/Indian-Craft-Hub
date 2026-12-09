import type { Access, GlobalConfig } from 'payload'

import { audit } from '@/auth/audit'
import { hasRole, staffUser } from '@/auth/roles'

/**
 * AI assistant settings (Anthropic Claude). The API key is never stored here: it lives in the
 * server environment (ANTHROPIC_API_KEY). Every suggestion is a proposal: preview → diff → apply,
 * and every applied change can be undone.
 */
const ownerOnly: Access = ({ req }) => hasRole(req, 'owner')
const managers: Access = ({ req }) => hasRole(req, 'owner', 'admin')

export const AI_FEATURES = [
  { value: 'seo_meta', label: 'SEO title & description (Pages, Posts)' },
  { value: 'post_excerpt', label: 'Post excerpt (Posts)' },
  { value: 'page_outline', label: 'Page outline ideas (Pages, read-only suggestions)' },
  { value: 'form_copy', label: 'Form success message (Forms)' },
  { value: 'media_alt', label: 'Image alt text (Media)' },
  { value: 'analytics_summary', label: 'Explain Search Console data (Analytics, read-only)' },
] as const
export type AiFeature = (typeof AI_FEATURES)[number]['value']

export const AI_MODELS = [
  { value: 'claude-opus-5-5', label: 'Claude Opus 5.5 (best quality, $4 / $20 per million tokens)' },
  { value: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (faster, $2 / $10 per million tokens)' },
  { value: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (cheapest, $0.10 / $0.50 per million tokens)' },
] as const

export const AiSettings: GlobalConfig = {
  slug: 'ai-settings',
  label: 'AI assistant',
  admin: { group: false, description: 'Claude suggestions for pages, posts, forms, SEO, media and analytics. Suggestions are never applied without a preview, and can be undone.' },
  access: { read: managers, update: ownerOnly },
  fields: [
    { name: 'keyHelp', type: 'ui', admin: { components: { Field: { path: '/components/admin/HowToGet#HowToGetField', clientProps: { topic: 'anthropic' } } } } },
    { name: 'enabled', label: 'Enable the AI assistant', type: 'checkbox', defaultValue: false, admin: { description: 'Requires ANTHROPIC_API_KEY in the server environment. Nothing is sent to Anthropic while this is off.' } },
    { name: 'model', type: 'select', defaultValue: 'claude-opus-5-5', options: AI_MODELS.map((m) => ({ ...m })) },
    {
      name: 'effort',
      type: 'select',
      defaultValue: 'medium',
      options: [
        { label: 'Low (fastest, cheapest)', value: 'low' },
        { label: 'Medium (recommended)', value: 'medium' },
        { label: 'High (more careful, slower)', value: 'high' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'monthlyBudgetUsd', label: 'Monthly budget (USD)', type: 'number', defaultValue: 10, min: 0, max: 10000, required: true, admin: { width: '33%', description: 'Requests are refused once this month’s spend (plus requests in progress) would exceed it.' } },
        { name: 'perUserDaily', label: 'Requests per person per day', type: 'number', defaultValue: 30, min: 1, max: 1000, required: true, admin: { width: '33%' } },
        { name: 'perUserPerMinute', label: 'Requests per person per minute', type: 'number', defaultValue: 4, min: 1, max: 60, required: true, admin: { width: '33%' } },
      ],
    },
    { name: 'features', label: 'Enabled features', type: 'select', hasMany: true, defaultValue: AI_FEATURES.map((f) => f.value), options: AI_FEATURES.map((f) => ({ ...f })) },
    {
      name: 'roles',
      label: 'Who may use it',
      type: 'select',
      hasMany: true,
      defaultValue: ['owner', 'admin', 'editor', 'seo_helper'],
      options: [
        { label: 'Owner', value: 'owner' },
        { label: 'Admin', value: 'admin' },
        { label: 'Editor', value: 'editor' },
        { label: 'Author (own posts only)', value: 'author' },
        { label: 'SEO Helper', value: 'seo_helper' },
      ],
      admin: { description: 'People can only apply a suggestion to content they are already allowed to edit.' },
    },
    { name: 'usage', type: 'ui', admin: { components: { Field: '/components/admin/ai/AiUsage#AiUsage' } } },
  ],
  hooks: {
    afterChange: [
      async ({ req }) => {
        const u = staffUser(req)
        await audit({ event: 'ai.settings_changed', outcome: 'info', actorId: u?.id ?? null, details: {} })
      },
    ],
  },
}
