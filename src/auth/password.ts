import { hash, verify } from '@node-rs/argon2'
import { ZxcvbnFactory } from '@zxcvbn-ts/core'
import * as common from '@zxcvbn-ts/language-common'
import * as en from '@zxcvbn-ts/language-en'
import { createHash, randomBytes } from 'node:crypto'

import { AUTH } from './config'
import { AuthError } from './errors'

/** Argon2id with OWASP's recommended minimum cost (19 MiB, 2 iterations, 1 lane). */
const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const

export const hashPassword = (password: string) => hash(password, ARGON)

export async function verifyPassword(stored: string | null | undefined, password: string): Promise<boolean> {
  // Always do the work, even for unknown accounts, so response time doesn't reveal which emails exist.
  const target = stored ?? (await dummyHash())
  try {
    const ok = await verify(target, password)
    return Boolean(stored) && ok
  } catch {
    return false
  }
}

let dummy: Promise<string> | null = null
const dummyHash = () => (dummy ??= hash(randomBytes(24).toString('hex'), ARGON))

const zxcvbn = new ZxcvbnFactory({
  translations: en.translations,
  graphs: common.adjacencyGraphs,
  dictionary: { ...common.dictionary, ...en.dictionary },
})

/**
 * NIST SP 800-63B style policy: length 15–128, any characters (paste and password managers welcome),
 * no composition rules, reject common/guessable passwords and (optionally) known-breached ones.
 */
export async function assertStrongPassword(password: unknown, userInputs: string[] = []): Promise<string> {
  if (typeof password !== 'string') throw new AuthError('Password is required.')
  const length = [...password].length
  if (length < AUTH.passwordMinLength) {
    throw new AuthError(`Use at least ${AUTH.passwordMinLength} characters. A short phrase of several words works well.`, 400, 'weak_password')
  }
  if (length > AUTH.passwordMaxLength) {
    throw new AuthError(`Use at most ${AUTH.passwordMaxLength} characters.`, 400, 'weak_password')
  }

  const result = zxcvbn.check(password, userInputs.filter(Boolean))
  const inCommonList = result.sequence.some(
    (m) => m.pattern === 'dictionary' && 'dictionaryName' in m && m.dictionaryName === 'passwords' && m.token.length >= password.length * 0.6,
  )
  if (inCommonList || result.score < 3) {
    throw new AuthError('That password is too common or easy to guess. Try a longer, less predictable phrase.', 400, 'weak_password')
  }

  if (await isBreached(password)) {
    throw new AuthError('That password has appeared in a known data breach. Please choose a different one.', 400, 'breached_password')
  }
  return password
}

/**
 * Optional Have I Been Pwned check (k-anonymity: only the first 5 hex chars of the SHA-1 leave the server).
 * Off by default to keep everything local; enable with PASSWORD_BREACH_CHECK=hibp.
 */
async function isBreached(password: string): Promise<boolean> {
  if (process.env.PASSWORD_BREACH_CHECK !== 'hibp') return false
  const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase()
  const prefix = sha1.slice(0, 5)
  const suffix = sha1.slice(5)
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'indian-craft-hub-cms' },
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return false
    const body = await res.text()
    return body.split('\n').some((line) => {
      const [hashSuffix, count] = line.trim().split(':')
      return hashSuffix === suffix && Number(count) > 0
    })
  } catch {
    // Fail open on network errors: the local common-password check still applies.
    return false
  }
}
