function readToken(token: string): { userId?: unknown; iat?: unknown } {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')))
  } catch {
    return {}
  }
}

/**
 * Whether `next` is a newer login of the same person as `current`. The browser cache can hand back
 * an old answer's `x-renewed-token`, and that login may belong to whoever used the site before.
 */
export function isNewerLoginOfSameUser(current: string, next: string) {
  const now = readToken(current)
  const renewed = readToken(next)
  return typeof now.userId === 'string' && now.userId === renewed.userId && Number(renewed.iat) > Number(now.iat)
}
