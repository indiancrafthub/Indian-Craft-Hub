# Indian Craft Hub: Phase 1 blog

Payload CMS 3 + Next.js App Router + PostgreSQL + Tailwind CSS, in one app. The requirements are in [SPEC.md](SPEC.md).

- Site: <http://localhost:3000>
- Admin: <http://localhost:3000/admin>

## Prerequisites (Windows)

- Node.js 22.23.5+ / 24.22.3+ / 26 LTS: `winget install OpenJS.NodeJS.LTS`
- pnpm 10: `npm install -g pnpm@10` (or `corepack enable` on Node versions that still ship corepack)
- Git, and PostgreSQL 16+: `winget install PostgreSQL.PostgreSQL.16`

## First-time setup (PowerShell)

```powershell
# 1. Install dependencies
pnpm install

# 2. Create .env from the example, then edit DATABASE_URL and PAYLOAD_SECRET
Copy-Item .env.example .env
# A random secret for PAYLOAD_SECRET:
-join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })

# 3. Create the database user and database (asks for your postgres superuser password)
& 'C:\Program Files\PostgreSQL\16\bin\psql.exe' -U postgres -h 127.0.0.1 -c "CREATE ROLE ich_app WITH LOGIN PASSWORD 'choose-a-password';"
& 'C:\Program Files\PostgreSQL\16\bin\psql.exe' -U postgres -h 127.0.0.1 -c "CREATE DATABASE indian_craft_hub OWNER ich_app;"
#    Put the same password in DATABASE_URL in .env.

# 4. Create the tables, then load demo content (safe to run more than once)
pnpm migrate
pnpm seed:demo

# 5. Build and run
pnpm build
pnpm start          # production server on http://localhost:3000
# or, while developing:
pnpm dev
```

Optional: `docker compose up -d` starts PostgreSQL 16 in Docker on port **5433** instead of a local install. See `docker-compose.yml`.

## First admin and first post

1. Open <http://localhost:3000/admin>. The first visit shows **Create first user**. Enter your email, name and a strong password. That account is an admin.
   (Alternatively: set `$env:SEED_ADMIN_EMAIL` and `$env:SEED_ADMIN_PASSWORD`, then run `pnpm seed:admin`.)
2. Go to **Posts → Create new**. Fill in the title, an excerpt and the content, and pick a category in the sidebar.
3. **Save draft** keeps it private (it won't appear on the site or in the sitemap). **Publish** makes it live at `/blog/<slug>`.
4. Changing the slug of a published post automatically adds a permanent redirect from the old URL (see **Redirects**).

## Listing mode

Go to **Admin → Globals → Site Settings → Listing mode**. Choose either **Numbered pagination** or a **Load more button**. Both use real `?page=N` links, so they work without JavaScript. The change takes effect immediately (no rebuild). **Posts per page** is set there too.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Develop / production build / production server |
| `pnpm typecheck` | TypeScript check |
| `pnpm migrate` | Apply pending migrations |
| `pnpm migrate:create <name>` | Create a migration after changing collections/globals (then commit it) |
| `pnpm seed:demo` | Demo categories, 9 published posts and 1 draft (idempotent) |
| `pnpm seed:admin` | Optional first admin from env vars |
| `pnpm generate:types` | Regenerate `src/payload-types.ts` |

Schema changes always go through migrations (`push` is disabled), so production uses the same SQL you tested.

## Verify

With `pnpm start` running and the demo seed loaded:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\verify.ps1
```

This checks the 9 items in SPEC.md section 6 against the real HTML (curl). It renames one demo post and toggles the listing mode temporarily, then restores both.

## Environment variables

| Name | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PAYLOAD_SECRET` | Signs admin sessions (long random string) |
| `NEXT_PUBLIC_SERVER_URL` | Public base URL for canonical links, sitemap and robots (no trailing slash) |
| `ROBOTS_NOINDEX` | `true` adds `noindex` everywhere and blocks all crawlers (for staging) |

`.env` is gitignored. Never commit it.
