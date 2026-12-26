import type { SalesOrder } from '@/types/inventory'

/** What the shop hears from the road. A Json column can arrive as text, depending on the DB driver. */
function record(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return null
    }
  }
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

const DELAY_TEXT: Record<string, string> = {
  TRAFFIC: 'heavy traffic',
  RAIN: 'rain',
  VEHICLE: 'a vehicle problem',
  SHOP: 'a long wait at a shop',
}

/** Farther than this from the customer's pin is worth a word. */
const FAR_M = 500

export interface RoadNote {
  key: 'closed' | 'waiting' | 'delay' | 'door' | 'late'
  tone: 'danger' | 'warning' | 'success'
  title: string
  message: string
}

type RoadOrder = Pick<
  SalesOrder,
  'status' | 'assignedDriver' | 'arrivedForPickupAt' | 'arrivedForDropAt' | 'deliveryDelay' | 'pickupProblem' | 'lateAlertLevel'
>

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()

/** The shop asked for more time to pack: until when, and how often. Null = not asked. */
export function packingDelay(order: Pick<SalesOrder, 'status' | 'deliveryDelay'>): { until: string; times: number } | null {
  const delay = order.status === 'CONFIRMED' ? record(order.deliveryDelay) : null
  return delay?.reason === 'PACKING' && typeof delay.until === 'string' ? { until: clock(delay.until), times: Number(delay.times) || 1 } : null
}

/** The part of the number that people say out loud: "0045" of NC-20261226-0045. */
export const bagNumber = (orderNumber: string) => orderNumber.split('-').at(-1) || orderNumber

/** The one thing worth knowing about this delivery right now; null when all is normal. */
export function roadNote(order: RoadOrder, now: number): RoadNote | null {
  const name = order.assignedDriver?.fullName
  const problem = record(order.pickupProblem)
  const problemAt = typeof problem?.at === 'string' ? clock(problem.at) : ''

  if (order.status === 'READY' && !name && problem?.reason === 'CLOSED') {
    return {
      key: 'closed',
      tone: 'danger',
      title: 'A driver found your shop closed',
      message: `They came at ${problemAt} and nobody could hand over the order. Is somebody there now? Then ask for a driver again. Until then the customer may cancel.`,
    }
  }
  if (!name) return null
  if (order.status === 'READY' && order.arrivedForPickupAt && problem?.reason === 'NOT_READY') {
    return { key: 'waiting', tone: 'danger', title: `${name} is waiting for this order`, message: `At your counter since ${clock(order.arrivedForPickupAt)}. Please hand it over now.` }
  }
  if (order.status === 'OUT_FOR_DELIVERY' && order.arrivedForDropAt) {
    return { key: 'door', tone: 'success', title: `${name} is at the customer's door`, message: `Since ${clock(order.arrivedForDropAt)}.` }
  }
  const delay = record(order.deliveryDelay)
  const coming = order.status === 'OUT_FOR_DELIVERY' || (order.status === 'READY' && !order.arrivedForPickupAt)
  if (coming && typeof delay?.until === 'string' && new Date(delay.until).getTime() > now) {
    const why = DELAY_TEXT[String(delay.reason)]
    return {
      key: 'delay',
      tone: 'warning',
      title: `${name} is running late`,
      message: `About ${String(delay.minutes)} minutes${why ? `, because of ${why}` : ''}. The customer knows.`,
    }
  }
  if (order.status === 'OUT_FOR_DELIVERY' && (order.lateAlertLevel ?? 0) > 0) {
    return { key: 'late', tone: 'warning', title: 'Not delivered yet', message: `This takes longer than it should. Call ${name} to ask.` }
  }
  return null
}

/** How the customer paid at the door, and whether the order was finished far from their pin. */
export function deliveredFacts(order: Pick<SalesOrder, 'status' | 'customerPaidBy' | 'deliveredDistanceM'>): { paid: string | null; far: string | null } {
  if (order.status !== 'DELIVERED') return { paid: null, far: null }
  const metres = order.deliveredDistanceM ?? 0
  return {
    paid: order.customerPaidBy === 'UPI' ? 'Customer paid the driver by UPI' : order.customerPaidBy === 'CASH' ? 'Customer paid the driver in cash' : null,
    far:
      metres > FAR_M
        ? `Finished about ${metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 50) * 50} m`} from the customer's place on the map. The place can be a little off. Look at the photo if the customer says nothing came.`
        : null,
  }
}
