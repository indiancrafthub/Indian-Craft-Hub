# Indian Craft Hub — Phase 1 Specification

> **Status: DRAFT for owner review.** The original requirements file was not
> received, so this spec was written from the owner's instructions in chat.
> Edit anything that differs from your intent before the build starts.

## 1. Goal

A fast, SEO-friendly blog about Indian crafts (textiles, pottery, block
printing, metalwork, woodwork and more), managed through an admin panel. Phase 1
covers the blog engine only: no shop, no user accounts for readers, no comments.

## 2. Stack

- **Payload CMS 3.x** (latest stable) and **Next.js App Router** in one app,
  with the Next.js version taken from Payload's peer dependencies.
- **TypeScript** (strict), **Tailwind CSS**, **@payloadcms/db-postgres**.
- **pnpm**, with the version pinned through `packageManager` (corepack).
- **Local PostgreSQL 16+** is the only required database setup.
  `docker-compose.yml` (Postgres 16) is included as an optional alternative
  and is never required.
- Node.js 22 LTS or newer.

## 3. Content model

### Collections

| Collection | Key fields |
|---|---|
| `users` | email, name, role (`admin` / `editor`). Used for admin login and as post authors. |
| `posts` | title, slug (unique, auto from title, editable), excerpt, content (rich text), coverImage → media, category → categories, tags (text array), author → users, publishedAt, SEO group (metaTitle, metaDescription, ogImage). **Drafts enabled** (Payload versions + `_status`). |
| `categories` | name, slug (unique), description |
| `media` | upload with required `alt` text; image sizes for card and hero |
| `redirects` | from (path), to (path), type (301/308). Created **automatically** when a published post's slug changes. Old → new chains are collapsed so there's never a redirect to a redirect. |

### Globals

| Global | Fields |
|---|---|
| `site-settings` | siteName, tagline, defaultMetaDescription, **listingMode** (`pagination` \| `load-more`), postsPerPage (default 6). The absolute site URL comes from `NEXT_PUBLIC_SERVER_URL` in `.env`. |

## 4. Public site (routes)

| Route | Behaviour |
|---|---|
| `/` | Home: intro and the latest published posts |
| `/blog` | All published posts, newest first, listed according to `listingMode` |
| `/blog?page=N` | Server-rendered page N. Works with JavaScript disabled. Out-of-range or invalid `page` → 404 (`page=1` is canonicalised to `/blog`). |
| `/blog/[slug]` | Post page: title, author, date, cover image, content, category link |
| `/category/[slug]` | Published posts in one category, paginated the same way |
| `/sitemap.xml` | Every published post and category, plus home and blog, as absolute URLs with `lastmod` |
| `/robots.txt` | Allows the site, disallows `/admin` and `/api`, and points to the sitemap |
| `/admin` | Payload admin panel |

### Listing modes

- `pagination`: numbered pagination with Previous/Next links (`<a href="?page=N">`).
- `load-more`: a "Load more" button that fetches the next page client-side. It
  is a real `<a href="?page=N+1">` link, so it still works without JavaScript.
- Switched in **Admin → Globals → Site Settings → Listing mode**. Takes effect
  on the next request; no rebuild is needed.

### SEO rules

- Every public page has a `<title>`, a meta description and an absolute
  `<link rel="canonical">`.
  - Paginated pages self-canonicalise (`/blog?page=2` → `/blog?page=2`).
- Posts include Open Graph tags and `BlogPosting` JSON-LD.
- Draft posts are never visible publicly: not listed, not in the sitemap, and
  their URL returns 404.
- `ROBOTS_NOINDEX=true` in `.env` adds `noindex` site-wide and makes
  robots.txt disallow everything (for staging).

## 5. Repository deliverables

- `pnpm-lock.yaml` committed.
- Payload **migrations** committed under `src/migrations`. Production uses
  migrations, not schema push.
- Seed scripts:
  - `pnpm seed:admin` creates the first admin from `SEED_ADMIN_EMAIL` and
    `SEED_ADMIN_PASSWORD` set in the shell, if no user exists yet. It is
    optional; the first admin can also be created at `/admin`.
  - `pnpm seed:demo` creates demo categories, published posts (enough for at
    least 2 pages) and one draft. **Idempotent**: running it twice creates no
    duplicates (upsert by slug).
- `.env.example` with every variable and no secrets. `.env` is gitignored.
- `docker-compose.yml` (optional Postgres 16).
- `README.md`: short, Windows PowerShell commands, in order.
- Scripts: `dev`, `build`, `start`, `typecheck`, `migrate`,
  `migrate:create`, `seed:admin`, `seed:demo`.

## 6. Acceptance checks (verified against real HTML from the production server)

Run after `pnpm build` and `pnpm start`, using `Invoke-WebRequest` or `curl`.
None of these checks may rely on JavaScript.

1. **Home and blog render.** `/` and `/blog` return 200 with published post
   titles in the server HTML.
2. **Post page.** `/blog/<published-slug>` returns 200 with the title, content,
   meta description, OG tags and JSON-LD.
3. **Drafts hidden.** The seeded draft is absent from `/`, `/blog`, its
   category page and `/sitemap.xml`; `/blog/<draft-slug>` returns 404.
4. **Sitemap.** `/sitemap.xml` is valid XML with absolute URLs for every
   published post and category and no drafts.
5. **Robots.** `/robots.txt` disallows `/admin` and `/api` and contains a
   `Sitemap:` line with an absolute URL.
6. **Canonical.** Home, blog, a post, a category and `/blog?page=2` each have
   exactly one absolute `rel="canonical"` pointing to themselves.
7. **Slug redirect.** After a published post's slug is changed, the old URL
   returns a 301 or 308 to the new URL, and the new URL returns 200.
8. **Pagination without JS.** `/blog?page=2` returns 200 with a different set of
   posts than page 1 plus working Previous/Next `<a href>` links.
   `/blog?page=999` returns 404.
9. **Listing mode switch.** Changing `listingMode` in Site Settings changes the
   server HTML between numbered pagination and a "Load more" `<a href="?page=2">`
   link, with no rebuild. `/admin` returns 200.

Also verified, outside the 9 checks: migrations apply cleanly on an empty
database, `pnpm seed:demo` run twice leaves identical row counts, and
`pnpm typecheck` and `pnpm build` pass.

## 7. Out of scope for Phase 1

Deployment, the live domain, e-commerce, reader accounts, comments, search,
newsletter, i18n and analytics.
