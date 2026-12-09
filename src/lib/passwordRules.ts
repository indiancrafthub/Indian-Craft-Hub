/** Password rules shared by the forms (live checklist) and the server (enforced). */
export const PASSWORD_MIN_LENGTH = 6
export const PASSWORD_MAX_LENGTH = 128

export type PasswordRule = { key: 'length' | 'upper' | 'lower' | 'number' | 'special'; label: string; short: string; test: (p: string) => boolean }

export const PASSWORD_RULES: PasswordRule[] = [
  { key: 'length', label: `At least ${PASSWORD_MIN_LENGTH} characters`, short: `at least ${PASSWORD_MIN_LENGTH} characters`, test: (p) => [...p].length >= PASSWORD_MIN_LENGTH },
  { key: 'upper', label: 'One capital letter (A–Z)', short: 'a capital letter', test: (p) => /[A-Z]/.test(p) },
  { key: 'lower', label: 'One small letter (a–z)', short: 'a small letter', test: (p) => /[a-z]/.test(p) },
  { key: 'number', label: 'One number (0–9)', short: 'a number', test: (p) => /[0-9]/.test(p) },
  { key: 'special', label: 'One special character (! @ # $ % & * …)', short: 'a special character', test: (p) => /[^A-Za-z0-9\s]/.test(p) },
]

export const missingPasswordRules = (p: string) => PASSWORD_RULES.filter((r) => !r.test(p))

/** "Password needs a capital letter and a number." or null when every rule is met. */
export function passwordRulesMessage(p: string): string | null {
  const missing = missingPasswordRules(p).map((r) => r.short)
  if (!missing.length) return null
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}`
  return `Password needs ${list}.`
}
