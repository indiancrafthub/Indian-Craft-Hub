import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { FormBlock } from './blocks/FormBlock'
import { AuditLogs } from './collections/AuditLogs'
import { Categories } from './collections/Categories'
import { Forms } from './collections/Forms'
import { Menus } from './collections/Menus'
import { Pages } from './collections/Pages'
import { PageTemplates } from './collections/PageTemplates'
import { Media } from './collections/Media'
import { Posts } from './collections/Posts'
import { Redirects } from './collections/Redirects'
import { SeoSuggestions } from './collections/SeoSuggestions'
import { Users } from './collections/Users'
import { FormEmailSettings } from './globals/FormEmailSettings'
import { AiSettings } from './globals/AiSettings'
import { AnalyticsSettings } from './globals/AnalyticsSettings'
import { SeoSettings } from './globals/SeoSettings'
import { SiteSettings } from './globals/SiteSettings'
import { migrations } from './migrations'
import { invalidateAll } from './site-pages/revalidate'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || ''

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    // Tab icon from Site Settings (site icon, else logo, else a monogram): see app/brand-icon.
    meta: { titleSuffix: ' | Admin', icons: [{ rel: 'icon', url: '/brand-icon' }] },
    components: {
      // Sign-out goes through /auth/logout, which revokes the server-side session.
      logout: { Button: '/components/admin/LogoutButton#LogoutButton' },
      // Top of the menu: logo + business name; the menu stays open on laptop/desktop screens.
      beforeNavLinks: ['/components/admin/SecurityNav#NavBrand', '/components/admin/NavClient#NavKeepOpen'],
      afterNavLinks: ['/components/admin/pages/PagesAdmin#PagesNav', '/components/admin/forms/FormsAdmin#FormsNav', '/components/admin/analytics/AnalyticsNav#AnalyticsNav', '/components/admin/SecurityNav#SecurityNav', '/components/admin/Brand#BrandStyle'],
      beforeDashboard: ['/components/admin/Dashboard#Dashboard'],
      // Business name, logo and colours come from Site Settings.
      // Forms → Submissions (entries, exports, email retries) is a custom admin screen.
      views: {
        formSubmissions: { Component: '/components/admin/forms/SubmissionsView#SubmissionsView', path: '/forms/submissions' },
        analytics: { Component: '/components/admin/analytics/AnalyticsView#AnalyticsView', path: '/analytics' },
      },
      graphics: { Icon: '/components/admin/Brand#BrandIcon', Logo: '/components/admin/Brand#BrandLogo' },
    },
  },
  serverURL,
  // Only our own origin may call the CMS with cookies (Payload checks this for its endpoints too).
  cors: serverURL ? [serverURL] : [],
  csrf: serverURL ? [serverURL] : [],
  collections: [Pages, Posts, Categories, Media, SeoSuggestions, Redirects, Menus, Forms, PageTemplates, Users, AuditLogs],
  // Site name, tagline and logo appear on every cached page, so a settings change refreshes them all.
  globals: [{ ...SiteSettings, hooks: { ...SiteSettings.hooks, afterChange: [...(SiteSettings.hooks?.afterChange ?? []), () => invalidateAll()] } }, FormEmailSettings, SeoSettings, AnalyticsSettings, AiSettings],
  // The "Form" block places a published form inside post content.
  editor: lexicalEditor({ features: ({ defaultFeatures }) => [...defaultFeatures, BlocksFeature({ blocks: [FormBlock] })] }),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  email: nodemailerAdapter({
    defaultFromAddress: (process.env.MAIL_FROM || 'no-reply@indiancrafthub.local').replace(/^.*<|>$/g, ''),
    defaultFromName: process.env.MAIL_FROM_NAME || 'Admin',
    transportOptions: {
      host: process.env.SMTP_HOST || '127.0.0.1',
      port: Number(process.env.SMTP_PORT || 1025),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
    },
    skipVerify: true,
  }),
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL || '' },
    // Schema changes always go through committed migrations (pnpm migrate:create / pnpm migrate).
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
    prodMigrations: migrations,
  }),
  sharp,
})
