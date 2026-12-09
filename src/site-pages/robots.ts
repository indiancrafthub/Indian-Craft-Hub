/**
 * Effective robots for a page or post: what the editor requested, what actually applies, and why.
 * Shared by server metadata, the sitemap and the editor, so all three agree.
 */
export type IndexChoice = 'inherit' | 'index' | 'noindex'
export type FollowChoice = 'inherit' | 'follow' | 'nofollow'

/** Paths robots.txt disallows on an indexable site (also used to warn about blocked noindex pages). */
export const ROBOTS_DISALLOW = ['/admin', '/api', '/studio', '/preview', '/forms/preview']

export type EffectiveRobots = {
  requested: { index: IndexChoice; follow: FollowChoice }
  index: boolean
  follow: boolean
  indexReason: string
  followReason: string
  /** robots.txt stops crawlers fetching the page, so they cannot see a noindex on it. */
  robotsTxtBlocked: boolean
  warnings: string[]
}

export function robotsTxtBlocks(path: string, envNoindex: boolean) {
  if (envNoindex) return true
  return ROBOTS_DISALLOW.some((p) => path === p || path.startsWith(`${p}/`))
}

export function effectiveRobots(input: {
  index?: string | null
  follow?: string | null
  /** Legacy posts checkbox. */
  legacyNoindex?: boolean | null
  siteIndex?: string | null
  siteFollow?: string | null
  envNoindex: boolean
  envReason?: string
  path: string
}): EffectiveRobots {
  const reqIndex: IndexChoice = input.index === 'index' || input.index === 'noindex' ? input.index : input.legacyNoindex ? 'noindex' : 'inherit'
  const reqFollow: FollowChoice = input.follow === 'follow' || input.follow === 'nofollow' ? input.follow : 'inherit'
  const siteIndex = input.siteIndex === 'noindex' ? 'noindex' : 'index'
  const siteFollow = input.siteFollow === 'nofollow' ? 'nofollow' : 'follow'
  const env = input.envReason ?? 'local or staging environment'

  let index: boolean
  let indexReason: string
  if (input.envNoindex) {
    index = false
    indexReason = `Noindex — ${env}`
  } else if (reqIndex === 'noindex') {
    index = false
    indexReason = 'Noindex — page override'
  } else if (reqIndex === 'index') {
    index = true
    indexReason = 'Index — page override'
  } else {
    index = siteIndex === 'index'
    indexReason = `${index ? 'Index' : 'Noindex'} — site default`
  }

  let follow: boolean
  let followReason: string
  if (input.envNoindex) {
    follow = false
    followReason = `Nofollow — ${env}`
  } else if (reqFollow !== 'inherit') {
    follow = reqFollow === 'follow'
    followReason = `${follow ? 'Follow' : 'Nofollow'} — page override`
  } else {
    follow = siteFollow === 'follow'
    followReason = `${follow ? 'Follow' : 'Nofollow'} — site default`
  }

  const robotsTxtBlocked = robotsTxtBlocks(input.path, input.envNoindex)
  const warnings: string[] = []
  if (!index && robotsTxtBlocked && !input.envNoindex) warnings.push('robots.txt blocks this URL, so crawlers cannot read its noindex. Remove the robots.txt block if the URL is already indexed.')
  return { requested: { index: reqIndex, follow: reqFollow }, index, follow, indexReason, followReason, robotsTxtBlocked, warnings }
}
