import { postgresAdapter } from '@payloadcms/db-postgres'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { AuditLogs } from './collections/AuditLogs'
import { Categories } from './collections/Categories'
import { Media } from './collections/Media'
import { Posts } from './collections/Posts'
import { Redirects } from './collections/Redirects'
import { SeoSuggestions } from './collections/SeoSuggestions'
import { Users } from './collections/Users'
import { SiteSettings } from './globals/SiteSettings'
import { migrations } from './migrations'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || ''

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: { titleSuffix: ' | Admin' },
    components: {
      // Sign-out goes through /auth/logout, which revokes the server-side session.
      logout: { Button: '/components/admin/LogoutButton#LogoutButton' },
      afterNavLinks: ['/components/admin/SecurityNav#SecurityNav', '/components/admin/Brand#BrandStyle'],
      // Business name, logo and colours come from Site Settings.
      graphics: { Icon: '/components/admin/Brand#BrandIcon', Logo: '/components/admin/Brand#BrandLogo' },
    },
  },
  serverURL,
  // Only our own origin may call the CMS with cookies (Payload checks this for its endpoints too).
  cors: serverURL ? [serverURL] : [],
  csrf: serverURL ? [serverURL] : [],
  collections: [Posts, Categories, Media, SeoSuggestions, Redirects, Users, AuditLogs],
  globals: [SiteSettings],
  editor: lexicalEditor(),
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
