import { useEffect, useState } from 'react'

import type { SalesOrder } from '@/types/inventory'
import { serverNow } from '@/lib/clock'

/** Shown wherever own-driver / manual driver assignment would have been offered for a
 *  combinedDelivery order (the server refuses OWN_DRIVER dispatch for these). */
export const COMBINED_DELIVERY_NOTE = "Delivered together with this customer's order from another shop — NearCart's driver collects both."

/**
 * A packed order held on purpose so it can share a driver trip. Only meaningful while it's READY
 * with no driver — it replaces any "no driver / assign a driver" wording. Minutes round up, so a
 * still-held order never reads "up to 0 min".
 */
export function dispatchHoldText(order: Pick<SalesOrder, 'status' | 'assignedDriver' | 'dispatchHold'>, now: number): string | null {
  const hold = order.dispatchHold
  if (!hold || order.status !== 'READY' || order.assignedDriver) return null
  const releaseMs = new Date(hold.releaseAt).getTime()
  const upTo = Number.isFinite(releaseMs) ? ` (up to ${Math.max(1, Math.ceil((releaseMs - now) / 60_000))} min)` : ''
  return hold.reason === 'WAITING_FOR_SAVER_PARTNER'
    ? `Saver order — waiting to share a driver${upTo}`
    : `Waiting to combine with the customer's other shop${upTo}`
}

/** Re-renders every `intervalMs` so the "up to N min" countdown stays honest between polls
 *  (a poll that returns identical data doesn't re-render thanks to structural sharing). */
export function useNow(intervalMs = 30_000, enabled = true) {
  const [now, setNow] = useState(serverNow)
  useEffect(() => {
    if (!enabled) return
    const tick = () => setNow(serverNow())
    // First tick right away (a hold can appear long after mount via polling), then every interval.
    const first = window.setTimeout(tick, 0)
    const timer = window.setInterval(tick, intervalMs)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [intervalMs, enabled])
  return now
}
