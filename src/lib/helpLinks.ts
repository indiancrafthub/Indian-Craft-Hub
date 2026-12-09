/**
 * "Where do I get this?" help for every ID, code and key the admin asks for. One registry, so the
 * settings screens, the Connections table and the editors all show the same steps and links.
 * Links point only at the official consoles and help pages (checked 2026-12-09).
 */
export type HelpKey =
  | 'ga4Measurement'
  | 'ga4Property'
  | 'gtm'
  | 'metaPixel'
  | 'searchConsole'
  | 'googleVerification'
  | 'bing'
  | 'googleOAuth'
  | 'googleApiKey'
  | 'anthropic'
  | 'slug'
  | 'canonical'
  | 'schema'

export type Help = { title: string; steps: string[]; links: { label: string; href: string }[] }

export const HELP: Record<HelpKey, Help> = {
  ga4Measurement: {
    title: 'GA4 Measurement ID (G-…)',
    steps: ['Open Google Analytics → Admin (gear, bottom left).', 'Data collection and modification → Data streams → choose your Web stream.', 'Copy the “Measurement ID” at the top right (starts with G-).'],
    links: [
      { label: 'Open Google Analytics', href: 'https://analytics.google.com/' },
      { label: 'Google help: find your tag ID', href: 'https://support.google.com/analytics/answer/9539598' },
    ],
  },
  ga4Property: {
    title: 'GA4 Property ID (numbers only)',
    steps: ['Google Analytics → Admin → Property → Property details.', 'Copy the “Property ID” (only digits, e.g. 412345678). It is used for reports only, never on the website.'],
    links: [
      { label: 'Open Google Analytics', href: 'https://analytics.google.com/' },
      { label: 'Google help: property ID', href: 'https://developers.google.com/analytics/devguides/reporting/data/v1/property-id' },
    ],
  },
  gtm: {
    title: 'Google Tag Manager Container ID (GTM-…)',
    steps: ['Open Tag Manager and choose (or create) a Web container for this domain.', 'The ID is shown at the top, next to “Workspace” (starts with GTM-).', 'Only the ID is needed: this site adds the container code itself, after consent.'],
    links: [
      { label: 'Open Tag Manager', href: 'https://tagmanager.google.com/' },
      { label: 'Google help: create a container', href: 'https://support.google.com/tagmanager/answer/6103696' },
    ],
  },
  metaPixel: {
    title: 'Meta Pixel ID',
    steps: ['Open Meta Events Manager → Data sources → choose your Pixel (or “Connect data” → Web to create one).', 'Copy the Dataset / Pixel ID (15–16 digits) from Settings.', 'Choose “Install code manually” only if Meta asks: here you just paste the ID.'],
    links: [
      { label: 'Open Events Manager', href: 'https://business.facebook.com/events_manager2' },
      { label: 'Meta help: set up the Pixel', href: 'https://www.facebook.com/business/help/952192354843755' },
    ],
  },
  searchConsole: {
    title: 'Google Search Console',
    steps: ['Add the property in Search Console (Domain property is recommended).', 'Verify ownership (DNS TXT record, or the HTML tag token in SEO & indexing).', 'Then connect it here with “Connect Google (read-only)” and choose the property.'],
    links: [
      { label: 'Open Search Console', href: 'https://search.google.com/search-console' },
      { label: 'Google help: verify ownership', href: 'https://support.google.com/webmasters/answer/9008080' },
    ],
  },
  googleVerification: {
    title: 'Search Console verification token (HTML tag)',
    steps: [
      'Search Console → Add property → “URL prefix” → enter https://your-domain.',
      'Choose “HTML tag”. Google shows <meta name="google-site-verification" content="ABC…">.',
      'Paste only the content value (ABC…) here, save, publish, then press Verify in Search Console.',
      'For a Domain property use the DNS TXT record instead: nothing is needed on this site.',
    ],
    links: [
      { label: 'Open Search Console', href: 'https://search.google.com/search-console' },
      { label: 'Google help: verify ownership', href: 'https://support.google.com/webmasters/answer/9008080' },
    ],
  },
  bing: {
    title: 'Bing Webmaster verification (msvalidate.01)',
    steps: ['Bing Webmaster Tools → Add a site (or import it from Search Console, which needs no code).', 'Choose “HTML Meta Tag” and copy only the content value of msvalidate.01.'],
    links: [{ label: 'Open Bing Webmaster Tools', href: 'https://www.bing.com/webmasters' }],
  },
  googleOAuth: {
    title: 'Google OAuth client (for read-only reports)',
    steps: [
      'Google Cloud Console → create or choose a project.',
      'APIs & Services → Library: enable “Google Search Console API”, “Google Analytics Data API” and “Google Analytics Admin API”.',
      'OAuth consent screen: set it up (internal or external).',
      'Credentials → Create credentials → OAuth client ID → Web application. Authorised redirect URI: https://your-domain/analytics-api/oauth-callback',
      'Put the client ID and secret in the server .env (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET) and restart. Never paste the secret into the admin.',
    ],
    links: [
      { label: 'Open Cloud credentials', href: 'https://console.cloud.google.com/apis/credentials' },
      { label: 'API library', href: 'https://console.cloud.google.com/apis/library' },
      { label: 'Google help: OAuth for web apps', href: 'https://developers.google.com/identity/protocols/oauth2/web-server' },
    ],
  },
  googleApiKey: {
    title: 'Google API key (PageSpeed Insights and field data)',
    steps: [
      'Google Cloud Console → APIs & Services → Library: enable “PageSpeed Insights API” and “Chrome UX Report API”.',
      'Credentials → Create credentials → API key. Restrict it to those two APIs.',
      'Put it in the server .env as GOOGLE_API_KEY and restart.',
    ],
    links: [
      { label: 'Open Cloud credentials', href: 'https://console.cloud.google.com/apis/credentials' },
      { label: 'Google help: PageSpeed API', href: 'https://developers.google.com/speed/docs/insights/v5/get-started' },
    ],
  },
  anthropic: {
    title: 'Anthropic API key (AI assistant)',
    steps: [
      'Sign in to the Claude Console (Anthropic) with the business account.',
      'Settings → API keys → Create key. Set a monthly spend limit there as well.',
      'Put it in the server .env as ANTHROPIC_API_KEY and restart. Never paste the key into the admin.',
    ],
    links: [{ label: 'Open Claude Console: API keys', href: 'https://console.anthropic.com/settings/keys' }],
  },
  slug: {
    title: 'Slug (the URL of the page)',
    steps: [
      'Short, lower-case words joined by hyphens, describing the page: e.g. madhubani-painting-guide.',
      'Avoid dates, IDs, stop words and repeating the category name.',
      'Changing the slug of a published page creates a redirect from the old URL automatically, but links shared before still pass through that redirect: choose it well before publishing.',
    ],
    links: [{ label: 'Google: URL structure best practices', href: 'https://developers.google.com/search/docs/crawling-indexing/url-structure' }],
  },
  canonical: {
    title: 'Canonical URL',
    steps: [
      'Leave it empty: the page then points to itself, which is right for almost every page.',
      'Fill it only when this page is a copy of another page (e.g. the same article published twice). Use the full URL of the original.',
      'A canonical that points elsewhere removes this page from the sitemap.',
    ],
    links: [{ label: 'Google: canonical URLs', href: 'https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls' }],
  },
  schema: {
    title: 'Check structured data (schema)',
    steps: ['After publishing, test the live URL. Ratings and reviews are only added when real, visible reviews exist on the page.'],
    links: [
      { label: 'Google Rich Results Test', href: 'https://search.google.com/test/rich-results' },
      { label: 'Schema.org validator', href: 'https://validator.schema.org/' },
    ],
  },
}
