/** An error whose message is safe to show to the person using the form. */
export class AuthError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = 'invalid_request',
    public extra: Record<string, unknown> = {},
  ) {
    super(message)
  }
}

export const tooMany = (message = 'Too many attempts. Please wait and try again.', retryAfterSeconds?: number) =>
  new AuthError(message, 429, 'rate_limited', retryAfterSeconds ? { retryAfterSeconds } : {})
