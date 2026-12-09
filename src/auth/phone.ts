import { parsePhoneNumberFromString } from 'libphonenumber-js'

import { AuthError } from './errors'

/**
 * Combine an editable calling code ("+91") with a national number and return E.164 ("+919876543210").
 * Mobile numbers are stored as unverified.
 */
export function normaliseMobile(countryCode: unknown, mobile: unknown): string {
  if (typeof countryCode !== 'string' || typeof mobile !== 'string') throw new AuthError('Enter your mobile number with its country code.')
  const cc = countryCode.trim().replace(/^00/, '+')
  if (!/^\+?\d{1,4}$/.test(cc)) throw new AuthError('Country code should look like +91.')
  const national = mobile.trim()
  if (!/^[\d\s().-]{4,20}$/.test(national) && !national.startsWith('+')) throw new AuthError('Enter a valid mobile number.')

  const input = national.startsWith('+') ? national : `+${cc.replace('+', '')}${national.replace(/^0+/, '')}`
  const parsed = parsePhoneNumberFromString(input)
  if (!parsed || !parsed.isValid()) throw new AuthError('That mobile number is not valid for the country code given.')
  return parsed.number
}
