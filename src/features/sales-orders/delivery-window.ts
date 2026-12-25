import type { SalesOrder } from '@/types/inventory'

/** "Order for later": one-hour windows, always on the full hour. Phones and shops are in India. */

interface DeliverySlot {
  from: string
  until: string
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayText(iso: string, now = new Date()): string {
  const date = new Date(iso)
  const midnight = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const days = Math.round((midnight(date) - midnight(now)) / 86_400_000)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`
}

function clock(iso: string): [string, string] {
  const date = new Date(iso)
  const minutes = date.getMinutes()
  return [`${date.getHours() % 12 || 12}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''}`, date.getHours() < 12 ? 'AM' : 'PM']
}

/** "8–9 AM", "11 AM–12 PM" */
function hoursText({ from, until }: DeliverySlot): string {
  const [start, startHalf] = clock(from)
  const [end, endHalf] = clock(until)
  return `${start}${startHalf === endHalf ? '' : ` ${startHalf}`}–${end} ${endHalf}`
}

/** "tomorrow, 8–9 AM". Null = as soon as possible. */
export function windowText(order: { deliverFrom?: string | null; deliverUntil?: string | null }): string | null {
  if (!order.deliverFrom || !order.deliverUntil) return null
  return `${dayText(order.deliverFrom)}, ${hoursText({ from: order.deliverFrom, until: order.deliverUntil })}`
}

/** "8:40 AM", "tomorrow 8:40 AM": after "by". */
function timeText(iso: string): string {
  const day = dayText(iso)
  return [day === 'today' ? '' : day, ...clock(iso)].filter(Boolean).join(' ')
}

/** "at 8:40 AM", "tomorrow at 8:40 AM" */
export function atText(iso: string): string {
  const day = dayText(iso)
  return `${day === 'today' ? '' : `${day} `}at ${clock(iso).join(' ')}`
}

/** An order for later that no driver is called for yet: what happens when. */
export function laterText(order: Pick<SalesOrder, 'status' | 'assignedDriver' | 'driverCalledAt' | 'driverDispatchMode'>, now: number): string | null {
  if (!order.driverCalledAt || order.assignedDriver || Date.parse(order.driverCalledAt) <= now) return null
  if (order.status === 'CONFIRMED') return `Have it packed by ${timeText(order.driverCalledAt)}`
  if (order.status !== 'READY') return null
  const at = atText(order.driverCalledAt)
  return order.driverDispatchMode === 'OWN_DRIVER' ? `Packed. We remind you ${at} to send your driver` : `Packed. We call a driver ${at}`
}
