# Contributing: performance, analytics and privacy rules

These rules keep the public site fast on mobile and keep visitor data safe. Check them before you merge a change that touches the public site (`src/app/(frontend)`, `src/builder`, `src/blocks`, `src/components`).

## Performance (public pages)

1. **Measure before and after.** Run a production build on port 3100, then run the check:

   ```powershell
   pnpm build
   pnpm exec next start -p 3100
   pnpm perf:check
   ```

   `perf:check` takes the median of 3 mobile lab runs for each route in `perf/routes.json`. It fails if a budget in `perf/budgets.json` is exceeded. Save a new baseline (`pnpm perf:check -- --baseline`) only on purpose, and say so in the change description.
2. **Lab is not field.** Local Lighthouse results are labelled "Local lab test". Never describe them as real-user data. INP only exists as field data (CrUX), so never estimate it from a lab run.
3. **Images:**
   - Every `<img>` and `next/image` needs `width` and `height` (or a fixed aspect ratio), so nothing shifts when it loads.
   - Mark only the first, above-the-fold image as `priority`; the Builder does this through `meta.lcpBlock`.
   - Block images carry `data-block="<block id>"`, so Speed findings can link back to the CMS block. Keep that attribute when you change a block.
4. **JavaScript:**
   - Public pages must not import admin, Studio, Puck editor, Lighthouse or AI code.
   - Put new interactivity in small client components.
   - Tracking tags load asynchronously, and only after consent.
   - Lighthouse runs only in the background worker (`src/perf/runner.ts`) and is listed in `serverExternalPackages`.
5. **Headers:** Payload's `Critical-CH` client-hint header is limited to `/admin` in `next.config.ts`. On public pages it costs a full extra round trip on first visits, so do not re-enable it there.
6. **Interaction checks:** at 360 px and 390 px widths, menus, consent buttons and forms must stay usable. Targets are at least 44 px, nothing scrolls sideways, and the contact form submits exactly one enquiry. Run `pnpm test:dropdowns` for admin selects.

## Analytics and privacy

- Tracking is off on localhost, staging, admin, Studio, preview and auth routes (`src/analytics/config.ts`). Do not add exceptions.
- Send only the events in `EVENT_MAP` (`src/analytics/events.ts`). A new event needs an entry there, with its trigger, allow-listed parameters and de-duplication rule.
- Never send names, emails, phone numbers, message text or tokens. `sanitizeEvent` drops unknown parameters and redacts patterns, but keep personal data out of event parameters in the first place.
- A conversion counts only after the server accepts it: `generate_lead` needs a submission reference, and `sign_up` needs a confirmed, signed newsletter opt-in.
- Reports show their source, date range, time zone and freshness. Missing provider data is shown as missing, never as `0`. Fixture data (`ANALYTICS_FIXTURES=true`, local only) is always labelled.
- Google OAuth tokens and API keys stay on the server (encrypted at rest). Only read-only scopes are requested, and secrets never appear in audit logs.

## Tests

```powershell
pnpm test:analytics
pnpm test:seo
pnpm test:dropdowns
pnpm exec tsc --noEmit
```
