/**
 * Many phones run minutes fast or slow. Times from the server must not be compared with such a
 * clock: a driver whose phone was 4 minutes fast took every new offer for an old one and never saw
 * it. Every answer of the server carries its time, so the difference is learned from those.
 */
const IGNORE_MS = 20_000 // a slow connection, not a wrong clock

let offsetMs = 0

export function learnServerTime(dateHeader: unknown): void {
  const server = typeof dateHeader === 'string' ? Date.parse(dateHeader) : NaN
  if (Number.isNaN(server)) return
  const difference = server - Date.now()
  offsetMs = Math.abs(difference) < IGNORE_MS ? 0 : difference
}

/** Now, by the server's clock. Use it wherever a time from the server is compared with now. */
export const serverNow = () => Date.now() + offsetMs
