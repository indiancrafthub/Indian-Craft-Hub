/**
 * Local Lighthouse runner (Node only: used by the worker and `pnpm perf:check`, never bundled for
 * the browser). Runs a headless Chromium (Chrome or Edge) against a URL and returns the raw LHR.
 */
import { existsSync } from 'node:fs'

export type Device = 'mobile' | 'desktop'

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean) as string[]

export function browserPath(): string | null {
  return CANDIDATES.find((p) => existsSync(p)) ?? null
}

/** Category set: the default five plus Agentic Browsing when the installed Lighthouse ships it. */
async function configFor(device: Device) {
  const extra: string[] = []
  let base: Record<string, unknown> = { extends: 'lighthouse:default' }
  try {
    const mod = (await import('lighthouse/core/config/agentic-browsing-config.js' as string)) as { default: Record<string, unknown> }
    base = mod.default
    extra.push('agentic-browsing')
  } catch {
    /* older Lighthouse: default categories only */
  }
  if (device === 'desktop') {
    const desk = (await import('lighthouse/core/config/desktop-config.js' as string)) as { default: { settings: Record<string, unknown> } }
    return { config: { ...base, settings: { ...((base.settings as object) ?? {}), ...desk.default.settings } }, extra }
  }
  return { config: base, extra }
}

export type RunOptions = { device: Device; timeoutMs?: number }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function runLighthouse(url: string, opts: RunOptions): Promise<any> {
  const chromePath = browserPath()
  if (!chromePath) throw new Error('No Chrome or Edge found. Set CHROME_PATH to a Chromium-based browser.')
  const [{ default: lighthouse }, chromeLauncher] = await Promise.all([import('lighthouse'), import('chrome-launcher')])
  const chrome = await chromeLauncher.launch({ chromePath, chromeFlags: ['--headless=new', '--no-first-run', '--disable-extensions', '--disable-gpu'] })
  try {
    const { config } = await configFor(opts.device)
    const run = lighthouse(url, { port: chrome.port, output: 'json', logLevel: 'error', maxWaitForLoad: 45_000 }, config as never)
    const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Lighthouse timed out')), opts.timeoutMs ?? 180_000))
    const result = await Promise.race([run, timeout])
    if (!result?.lhr) throw new Error('Lighthouse returned no report')
    return result.lhr
  } finally {
    await chrome.kill()
  }
}
