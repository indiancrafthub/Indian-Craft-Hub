# Owner guide: Analytics, Speed and the AI assistant

This guide covers three tools in the admin panel:

- **Analytics & Tracking** (left menu)
- **Speed** (the *Speed* tab in the page editor, and the panel at the bottom of each post)
- **AI assistant** (Settings → AI assistant)

Nothing in this guide deploys the site. Run every command in PowerShell from `E:\indian-craft-hub`.

---

## 1. Tracking: GA4, Google Tag Manager, Meta Pixel

1. Open **Settings → Analytics & tracking**.
2. Easiest option: paste the snippet Google or Meta gave you into **Paste a snippet**. Only the IDs are read from it; the code itself is never saved or run. You can also type the IDs yourself:
   - **GA4 Measurement ID**: looks like `G-XXXXXXX`. Used for tracking.
   - **GA4 Property ID**: a number like `412345678`. Used for reports. Find it in GA4 → Admin → Property details.
   - **GTM Container ID**: looks like `GTM-XXXXXX`.
   - **Meta Pixel ID**: a 15–16 digit number.
3. For GA4 and Meta, choose how each is loaded:
   - **Direct**: this site loads the tag itself.
   - **Managed in GTM**: you set the tag up inside your GTM container. This site then does not load it directly, so nothing is counted twice.
   - **Off**.
4. In GA4, go to Data streams → Enhanced measurement and switch off these three options, because the site already sends them itself:
   - *Page changes based on browser history events*
   - *Outbound clicks*
   - *Form interactions*

**When tracking is off:**

- It is always off on `localhost`, on staging hosts, and on admin, Studio, preview and sign-in pages.
- Visitors first see a consent banner offering *Reject all*, *Save choices* or *Accept all*, with analytics and ads as separate choices. Nothing loads until they choose.
- Visitors can change or withdraw consent at any time with **Cookie settings** in the footer.

**What is sent:** only the events on Analytics & Tracking → **Event map**. Emails, phone numbers, message text and tokens are never sent.

- An enquiry counts as a conversion only after the server has accepted it.
- A newsletter sign-up counts only after the visitor confirms their email.
- Test entries (Mailpit) and previews are never counted.

## 2. Google Search Console and GA4 reports (read-only)

**One-time setup** (in Google Cloud Console):

1. Create an OAuth client of type *Web application*.
2. Add this redirect URI:
   `https://YOUR-DOMAIN/analytics-api/oauth-callback`
3. Put the client ID and secret in the server's `.env`:
   - `GOOGLE_OAUTH_CLIENT_ID=…`
   - `GOOGLE_OAUTH_CLIENT_SECRET=…`
4. Restart the server.

**Then, in the admin:**

1. Go to **Analytics & Tracking → Connections → Connect Google (read-only)**.
2. Sign in with a Google account that has access to Search Console and GA4.
   - Only read-only permissions are requested.
   - The token is stored encrypted on the server and is never shown in the audit log.
3. Click **Choose properties** and pick your Search Console property and your GA4 property.
4. Click **Test connection**. It reports three separate facts for each provider:
   - the ID is saved;
   - the tag was detected on the live site;
   - report access works.

**Using the reports:**

- **Search (GSC):**
  - Last 7, 28 or 90 days, or a custom range, always compared with the previous period.
  - Filter by page, keyword, country and device.
  - Click a keyword to see the pages that rank for it; click a page to see its keywords.
  - *Near first page* lists positions 11–20, sorted by impressions.
  - *Declining* lists rows that lost clicks.
  - Average position: lower is better. A change from 12.0 to 8.0 shows as **+4.0** (an improvement).
  - Recent days may be *preliminary*, meaning Google can still change them.
- **Traffic (GA4):** active users, sessions, engaged sessions, landing pages, source/medium and campaigns.
- **Landing pages:** GSC clicks, GA4 sessions and accepted enquiries, shown in separate columns. They come from different sources, so they are never added together.
- **Indexing & speed:**
  - On-demand URL Inspection: cached for 24 hours, with a daily limit.
  - Sitemap status.
  - Core Web Vitals field data (real Chrome users, p75). When Google has too little data it says **"Insufficient field data"** instead of showing a number.
- **UTM builder:** ready-made links for Instagram, Pinterest, Facebook, WhatsApp and Telegram.

**What each person can do:**

- Editors and SEO Helpers can read reports.
- Only the Owner (and any Admin the Owner adds under *Authorised admins*) can connect, disconnect or test.

**Every number shows** its source, date range, time zone and when it was last updated. When data is missing it says so instead of showing 0.

## 3. Speed tests (Mobile Performance Centre)

**Where to find them:**

- Page editor (Studio) → **Speed** tab
- Post editor → *Speed & accessibility*, at the bottom
- Analytics → **Indexing & speed**

**Running a test:**

1. Click **Run test**. Tests are queued, and a second click on the same page shows the test that is already queued.
2. The background worker runs them, so keep it running:

   ```powershell
   pnpm forms:worker
   ```

**Test types:**

- **Local lab test**: runs on this server with Edge/Chrome and never contacts Google.
- **PageSpeed Insights**: used only for the real public domain. Local, staging, preview and admin URLs are never sent to Google. It needs `GOOGLE_API_KEY`.

**Reading the report:**

- Category scores; LCP, CLS, TBT, FCP and Speed Index; the top 3 fixes (with a link to the block where possible); and every audit.
- "Estimated saving" is Lighthouse's estimate. Only **Before / after** compares two real measurements.
- INP (responsiveness) comes only from field data; it is never guessed from a lab test.

**Before / after:** in the history, click **Set as before** on the older test, then **View** on the newer one.

**Repeatable check of the key pages, with budgets:**

```powershell
pnpm build
pnpm exec next start -p 3100
pnpm perf:check
```

## 4. AI assistant (Claude)

**One-time setup:**

1. Get an API key from the Anthropic Console and put it in the server's `.env`:
   `ANTHROPIC_API_KEY=…`
2. Restart the server.
3. In **Settings → AI assistant**:
   - switch it on;
   - choose the model (Opus 5.5 is the default);
   - set the monthly budget, the per-person limits, the features and which roles may use it.

**Where it appears:**

| Place | What it suggests |
|---|---|
| Page editor → SEO | SEO title and description; also *page structure ideas* (advice only) |
| Post editor | SEO title and description; excerpt |
| Forms → Messages | Success message |
| Media | Image alt text (the AI looks at the image) |
| Analytics → Search | *Explain this table*: summary and next steps (advice only) |

**How it works: Suggest → preview → apply → undo**

- You see the current text and the suggestion side by side, and choose which changes to apply.
- **Apply** puts the text into the editor. Nothing is saved or published until you save.
- **Undo AI change** restores the previous text.
- Applied suggestions appear in the audit log.

**Safety:**

- The AI only sees content you yourself can open.
- A suggestion containing a price, rating, review count or any other number that is not in your content is **blocked** and cannot be applied.
- The monthly budget is reserved before each request and settled with the real cost afterwards. A failed request costs nothing.
- Current spend is shown in Settings → AI assistant.

---

## Commands

| What | Command |
|---|---|
| Unit tests | `pnpm test:analytics` · `pnpm test:seo` · `pnpm test:ai` |
| Admin dropdowns (dev server on :3000) | `pnpm test:dropdowns` |
| Tracking + contact form end-to-end | start `:3100` with `$env:ANALYTICS_INSPECT_LOCAL='true'`, then `pnpm test:tracking` |
| Speed budgets | `pnpm perf:check` (save a new baseline: `pnpm perf:check -- --baseline`) |
| See tracking events locally | open any page with `?ich_inspect=1` while `ANALYTICS_INSPECT_LOCAL=true` |

## What needs real credentials (cannot be tested locally)

Each of these needs real credentials or the live domain:

- Google OAuth connection, GSC/GA4 reports and URL Inspection
- PageSpeed Insights and CrUX field data
- Tag detection on the live site
- Real AI suggestions (`ANTHROPIC_API_KEY`)

Without credentials the admin shows clear messages ("not connected", "API key missing") instead of numbers.

## Logo size, tab icon and "How to get" help

- **Logo size:** Settings → General → *Logo & colours* has three heights in px: website header (24–96), admin menu (24–96) and sign-in screens (24–120). On phones the website logo is never taller than 44 px.
- **Tab icon:** the admin, Page Studio and sign-in tabs use the *Site icon* (else the logo, else a letter in the brand colours).
- **How to get:** every ID, code and key (GA4, GTM, Meta Pixel, Search Console, Bing, Google OAuth, Google API key, Anthropic key) has a *How to get* box with steps and official links. Analytics → Connections shows the links per provider. The slug and canonical fields link to Google's guidance.
- **AI slug:** *SEO title, description & slug* also suggests a slug, but only for pages and posts that were never published. A live URL is never changed by AI.
