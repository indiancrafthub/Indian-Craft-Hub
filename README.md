# Indian Craft Hub: blog + CMS

Payload CMS 3 + Next.js App Router + PostgreSQL + Tailwind CSS, in one app. The requirements are in [SPEC.md](SPEC.md).

| What | URL |
|---|---|
| Site | <http://localhost:3000> |
| Admin dashboard | <http://localhost:3000/admin> |
| Staff sign-in | <http://localhost:3000/auth/login> |
| Account security (MFA, email, sessions) | <http://localhost:3000/auth/account> |
| Staff & invitations (Owner/Admin) | <http://localhost:3000/auth/staff> |
| Mailpit (local inbox, catches every email) | <http://localhost:8025> |

## Prerequisites (Windows)

- Node.js 22.23.5+ / 24.22.3+ / 26 LTS: `winget install OpenJS.NodeJS.LTS`
- pnpm 10: `npm install -g pnpm@10` (or `corepack enable` on Node versions that still ship corepack)
- Git, and PostgreSQL 16+: `winget install PostgreSQL.PostgreSQL.16`
- Mailpit (local SMTP catcher): `winget install axllent.mailpit`

## First-time setup (PowerShell)

```powershell
# 1. Install dependencies
pnpm install

# 2. Create .env from the example
Copy-Item .env.example .env
# Generate secrets (run once per value, paste into .env for PAYLOAD_SECRET, AUTH_SECRET and MFA_ENCRYPTION_KEY):
$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') })

# 3. Create the database user and database (asks for your postgres superuser password)
& 'C:\Program Files\PostgreSQL\16\bin\psql.exe' -U postgres -h 127.0.0.1 -c "CREATE ROLE ich_app WITH LOGIN PASSWORD 'choose-a-password';"
& 'C:\Program Files\PostgreSQL\16\bin\psql.exe' -U postgres -h 127.0.0.1 -c "CREATE DATABASE indian_craft_hub OWNER ich_app;"
#    Put the same password in DATABASE_URL in .env.

# 4. Create the tables, then load demo content (safe to run more than once)
pnpm migrate
pnpm seed:demo

# 5. Build
pnpm build
```

Optional: `docker compose up -d` starts PostgreSQL 16 in Docker on port **5433** instead of a local install. See `docker-compose.yml`.

## Starting everything (each command in its own PowerShell window)

```powershell
pnpm mailpit        # local inbox: SMTP 127.0.0.1:1025, web UI http://localhost:8025
pnpm start          # production server on http://localhost:3000 (after pnpm build)
```

While developing, use `pnpm dev` instead of `pnpm start`.

## Creating the owner account (first run only)

Nobody can make themselves owner from the website: there is no "create first user" screen, and Payload's own sign-up, login and user-creation endpoints are blocked. The first owner is created with a one-time link that only someone with access to this computer can generate:

```powershell
pnpm auth:owner-setup
```

It prints a link like `http://localhost:3000/setup#t=…`. The link is valid for **30 minutes**, works **once**, and running the command again cancels the previous link. Then:

1. Open the link. Enter your full name, email, mobile number (edit the country code if you are not in India) and a password of **at least 15 characters**. Pasting from a password manager is fine.
2. A 6-digit code is emailed to you. Locally it lands in Mailpit (<http://localhost:8025>). Enter it on the next screen. Codes expire after 5 minutes. You can request a new one after 60 seconds, and fix a mistyped email on the same screen.
3. Set up two-step verification: a **passkey** (fingerprint, face or security key) or an **authenticator app** (scan the QR code).
4. Save the 10 **recovery codes** shown once. Each works once if you lose your phone or passkey.
5. You land on the dashboard.

If you stop part-way, the unfinished sign-up stays powerless and expires: unverified sign-ups after 24 hours, and verified-but-no-MFA accounts after 24 hours. To start over sooner, run `pnpm auth:owner-setup --restart`. Once an owner exists the command refuses to run.

## Staff and roles

Owners and Admins invite people from **Account → Staff & invitations** (link in the admin sidebar, or <http://localhost:3000/auth/staff>). An invitation is for one email address and one role, expires after 72 hours, and works once. The invited person sets a password, verifies their email and sets up MFA, exactly like the owner.

| Role | Can do |
|---|---|
| Owner | Everything, including inviting Admins/Owners and changing anyone's role |
| Admin | Invite Editors, Authors and SEO Helpers; change their roles; disable them; publish; site settings |
| Editor | Create, edit and **publish** any post; approve SEO suggestions; categories, media, redirects |
| Author | Write posts and edit **their own drafts**; mark a draft "Submitted for review"; cannot publish |
| SEO Helper | Read everything; save **SEO suggestions** (title, description, noindex, canonical) for an Editor to approve; cannot edit posts or live noindex/canonical |
| Visitor | Reads published posts; no account needed |

The last active Owner can't be demoted or disabled. Role changes, email changes, replacing MFA and new recovery codes ask you to confirm your password and second factor again (valid for 10 minutes). Every invitation, email-code outcome, sign-in, recovery and role change is recorded in **Audit logs** (Owners/Admins), without passwords, codes, tokens or recovery codes.

## Signing in, sessions and passwords

- Sign in at <http://localhost:3000/auth/login> (the admin sends you there). Password first, then passkey, authenticator code or a recovery code.
- Sessions are server-side: HttpOnly cookies (also `Secure` and `__Host-` prefixed when `NEXT_PUBLIC_SERVER_URL` is https), 12-hour maximum, 2 hours idle. **Sign out everywhere** is on the Account page.
- **Forgot password** (link on the sign-in page) emails a 6-digit code. Resetting the password signs out all sessions but **does not remove MFA**: you still need your second factor.

## Owner recovery (lost phone/passkey AND recovery codes)

Run this on the computer that hosts the site. It removes the owner's authenticator, passkeys and recovery codes, signs out all their sessions, and keeps their password, email and role:

```powershell
pnpm auth:owner-recovery --email you@example.com
```

Then sign in with the password and you will be asked to set up MFA again, with new recovery codes. If the password is also lost, use **Forgot password** first (it needs access to the email inbox). Both steps are recorded in the audit log.

## Real email (instead of Mailpit)

Set these in `.env` and restart the server. Use your provider's SMTP settings (for example Brevo, Mailgun, Amazon SES, Postmark, Zoho or Google Workspace):

```
SMTP_HOST=smtp.your-provider.com
SMTP_PORT=587            # STARTTLS. For port 465 also set SMTP_SECURE=true
SMTP_SECURE=false
SMTP_USER=your-smtp-username
SMTP_PASS=your-smtp-password
MAIL_FROM=Indian Craft Hub <no-reply@your-domain.com>
```

Send from a domain you control, with SPF and DKIM set up as your provider explains. If an email can't be sent, the sign-up is not activated and nothing is locked: the person can press **Send a new code** again. For invitations, the inviter also sees the link to share privately.

## First post

1. In the admin go to **Posts → Create new**. Fill in the title, an excerpt and the content, and pick a category in the sidebar.
2. **Save draft** keeps it private (it won't appear on the site or in the sitemap). **Publish** (Editors and above) makes it live at `/blog/<slug>`.
3. Changing the slug of a published post automatically adds a permanent redirect from the old URL (see **Redirects**).
4. Under **SEO**, Editors can tick **noindex** (hides the post from search engines and the sitemap) or set a **canonical URL**.

## Listing mode

Go to **Admin → Globals → Site Settings → Listing mode**. Choose either **Numbered pagination** or a **Load more button**. Both use real `?page=N` links, so they work without JavaScript. The change takes effect immediately (no rebuild). **Posts per page** is set there too.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Develop / production build / production server |
| `pnpm mailpit` | Local SMTP catcher + inbox UI on <http://localhost:8025> |
| `pnpm auth:owner-setup [--restart]` | One-time owner setup link (first run only) |
| `pnpm auth:owner-recovery --email <email>` | Reset a locked-out owner's MFA (local only) |
| `pnpm auth:cleanup` | Expire abandoned sign-ups now (also runs automatically) |
| `pnpm test:auth` | End-to-end security tests (fresh install, server + Mailpit running) |
| `pnpm typecheck` | TypeScript check |
| `pnpm migrate` | Apply pending migrations |
| `pnpm migrate:create <name>` | Create a migration after changing collections/globals (then commit it) |
| `pnpm seed:demo` | Demo categories, 9 published posts and 1 draft (idempotent) |
| `pnpm generate:types` | Regenerate `src/payload-types.ts` |

Schema changes always go through migrations (`push` is disabled), so production uses the same SQL you tested.

## Verify

With `pnpm start` running and the demo seed loaded:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\verify.ps1
```

This checks the 9 items in SPEC.md section 6 against the real HTML (curl). It renames one demo post and toggles the listing mode temporarily, then restores both.

Authentication and permissions (run on a fresh install **before** creating your real owner, with `pnpm mailpit` and `pnpm start` running):

```powershell
pnpm test:auth
```

It creates test accounts on `@example.test`, runs about 200 checks over HTTP, and then removes everything, returning the site to "no owner yet". It refuses to run if real users exist.

## Environment variables

| Name | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PAYLOAD_SECRET` | Payload's internal secret (long random string) |
| `NEXT_PUBLIC_SERVER_URL` | Public base URL: canonical links, sitemap, robots, cookie security, CSRF origin and passkey origin (no trailing slash) |
| `ROBOTS_NOINDEX` | `true` adds `noindex` everywhere and blocks all crawlers (for staging) |
| `AUTH_SECRET` | 64 hex chars. Keys the HMACs of email codes, recovery codes and rate-limit keys |
| `MFA_ENCRYPTION_KEY` | 64 hex chars. Encrypts authenticator-app secrets at rest |
| `WEBAUTHN_RP_ID` / `WEBAUTHN_RP_NAME` | Passkey domain (host name of the site, e.g. `localhost`) and display name |
| `TRUST_PROXY_HOPS` | Reverse proxies in front of the app (0 locally); used to find the client IP for rate limits |
| `PASSWORD_BREACH_CHECK` | `off` (default) or `hibp` to also reject passwords found in data breaches (Have I Been Pwned, k-anonymity) |
| `SMTP_HOST` `SMTP_PORT` `SMTP_SECURE` `SMTP_USER` `SMTP_PASS` `MAIL_FROM` | Outgoing email (Mailpit by default) |

`.env` is gitignored. Never commit it. Changing `AUTH_SECRET` invalidates outstanding codes and recovery codes; changing `MFA_ENCRYPTION_KEY` breaks existing authenticator apps (owners would need `auth:owner-recovery`).
