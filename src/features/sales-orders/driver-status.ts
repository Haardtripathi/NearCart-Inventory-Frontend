import type { SalesOrder } from '@/types/inventory'

/**
 * One line saying where the driver hand-off stands. The backend names a driver the moment an offer
 * goes out, before the driver has said yes — showing just the name read as "X is coming" when X
 * might decline or never answer (2026-12-10). `driverAcceptedAt` (null = still waiting) tells them
 * apart. Null when there's nothing to say (no driver, or the order is already handed over).
 */
export function driverStatusText(
  order: Pick<SalesOrder, 'status' | 'assignedDriver' | 'driverAcceptedAt' | 'arrivedForPickupAt'>,
): { text: string; tone: 'waiting' | 'ok' } | null {
  const name = order.assignedDriver?.fullName
  if (!name) return null
  if (order.status === 'OUT_FOR_DELIVERY') return { text: `${name} is delivering it`, tone: 'ok' }
  if (order.status !== 'READY') return null
  if (order.arrivedForPickupAt) return { text: `${name} is at the shop`, tone: 'ok' }
  // `undefined` = a backend that predates driverAcceptedAt: no signal, say nothing.
  if (order.driverAcceptedAt === undefined) return null
  if (order.driverAcceptedAt) return { text: `${name} accepted — on the way to the shop`, tone: 'ok' }
  return { text: `Waiting for ${name} to accept`, tone: 'waiting' }
}
