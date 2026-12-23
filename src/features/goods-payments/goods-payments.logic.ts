import type { TFunction } from 'i18next'
import { Ban, Banknote, CircleCheck, Clock, Hand, Hourglass, Search, Undo2, type LucideIcon } from 'lucide-react'

import { formatCurrency, formatDateTime } from '@/lib/utils'
import type { SalesOrderStatus } from '@/types/common'
import type { GoodsPayment, SalesOrder } from '@/types/inventory'
import type { GoodsPaymentItem } from './goods-payments.api'

// The Partner app has the same rules in src/features/goods-payments/goods-payments.logic.ts.

/** One payment as every page shows it, whether it came with an order or from the money list. */
export interface DriverMoney {
  /** null while the driver has not paid yet. */
  paymentId: string | null
  orderId: string
  orderStatus: SalesOrderStatus
  driverName: string | null
  driverPhone: string | null
  payment: Omit<GoodsPayment, 'paymentId'>
  withNearCart: boolean
}

export type MoneyState =
  | 'NOTHING_TO_PAY'
  | 'PAYS_AT_PICKUP'
  | 'PAYS_LATER'
  | 'OWES_YOU'
  | 'DID_YOU_GET_IT'
  | 'GOT_IT'
  | 'NOT_GOT_IT'
  | 'NOT_GOT_IT_CHECK'
  | 'NOT_PAID'
  | 'GIVE_BACK'
  | 'GAVE_BACK'
  | 'DRIVER_GOT_IT_BACK'
  | 'REFUND_CHECK'

export function moneyState({ payment, orderStatus }: Pick<DriverMoney, 'payment' | 'orderStatus'>): MoneyState {
  switch (payment.refund?.status) {
    case 'DUE':
      return 'GIVE_BACK'
    case 'GIVEN':
      return 'GAVE_BACK'
    case 'RECEIVED':
      return 'DRIVER_GOT_IT_BACK'
    case 'DISPUTED':
      return payment.status === 'NOT_RECEIVED' ? 'NOT_GOT_IT_CHECK' : 'REFUND_CHECK'
  }
  switch (payment.status) {
    case 'PAID':
      return 'DID_YOU_GET_IT'
    case 'RECEIVED':
      return 'GOT_IT'
    case 'NOT_RECEIVED':
      if (orderStatus === 'READY') return 'NOT_GOT_IT'
      return orderStatus === 'OUT_FOR_DELIVERY' || orderStatus === 'DELIVERED' ? 'NOT_GOT_IT_CHECK' : 'NOT_PAID'
    case 'DUE':
      if (orderStatus === 'DELIVERED') return 'OWES_YOU'
      if (payment.mode === 'AFTER_DELIVERY') return 'PAYS_LATER'
      // Paying at pickup, but the goods are gone: NearCart decided that the driver did not pay.
      return orderStatus === 'READY' ? 'PAYS_AT_PICKUP' : 'OWES_YOU'
    default:
      return 'NOTHING_TO_PAY'
  }
}

/** ₹400, and ₹400.50 only where there are paise. */
export const rupees = (value: number | string | null | undefined) => formatCurrency(value ?? 0).replace(/\.00$/, '')

/** What changed hands: the whole handover when the driver paid several orders at once. */
export const handoverAmount = ({ payment }: Pick<DriverMoney, 'payment'>) => payment.paidTogether?.amount ?? payment.amount

export type MoneyTone = 'neutral' | 'warning' | 'danger' | 'ask' | 'success' | 'info'

/** Card border and icon, and the small line in the order list. */
export const MONEY_TONE: Record<MoneyTone, { border: string; icon: string; text: string }> = {
  neutral: { border: 'border-slate-200', icon: 'bg-slate-100 text-slate-600', text: 'text-slate-600' },
  warning: { border: 'border-amber-300', icon: 'bg-amber-50 text-amber-700', text: 'text-amber-800' },
  danger: { border: 'border-rose-400', icon: 'bg-rose-50 text-rose-700', text: 'text-rose-700' },
  ask: { border: 'border-primary', icon: 'bg-primary/10 text-primary', text: 'text-slate-900' },
  success: { border: 'border-slate-200', icon: 'bg-emerald-50 text-emerald-700', text: 'text-emerald-700' },
  info: { border: 'border-blue-300', icon: 'bg-blue-50 text-blue-700', text: 'text-blue-700' },
}

const LOOK: Record<MoneyState, { tone: MoneyTone; icon: LucideIcon }> = {
  NOTHING_TO_PAY: { tone: 'neutral', icon: Banknote },
  PAYS_AT_PICKUP: { tone: 'warning', icon: Banknote },
  PAYS_LATER: { tone: 'warning', icon: Clock },
  OWES_YOU: { tone: 'danger', icon: Banknote },
  DID_YOU_GET_IT: { tone: 'ask', icon: Banknote },
  GOT_IT: { tone: 'success', icon: CircleCheck },
  NOT_GOT_IT: { tone: 'danger', icon: Hand },
  NOT_GOT_IT_CHECK: { tone: 'danger', icon: Search },
  NOT_PAID: { tone: 'neutral', icon: Ban },
  GIVE_BACK: { tone: 'danger', icon: Undo2 },
  GAVE_BACK: { tone: 'info', icon: Hourglass },
  DRIVER_GOT_IT_BACK: { tone: 'success', icon: CircleCheck },
  REFUND_CHECK: { tone: 'danger', icon: Search },
}

export interface MoneyWords {
  title: string
  text: string
  tone: MoneyTone
  icon: LucideIcon
}

/** The names and amounts every sentence uses. `t` is the `goodsPayments` namespace. */
export function moneyValues(t: TFunction<'goodsPayments'>, money: DriverMoney) {
  return {
    driver: money.driverName ?? t('theDriver'),
    Driver: money.driverName ?? t('TheDriver'),
    amount: rupees(money.payment.amount),
    handover: rupees(handoverAmount(money)),
  }
}

export function moneyWords(t: TFunction<'goodsPayments'>, money: DriverMoney): MoneyWords {
  const { payment } = money
  const state = moneyState(money)
  const values = moneyValues(t, money)
  return { ...LOOK[state], title: t(`words.${state}.title`, values), text: text() }

  function text(): string {
    const together = payment.paidTogether
    switch (state) {
      case 'DID_YOU_GET_IT': {
        const how = t(payment.method === 'UPI' ? 'ask.UPI' : 'ask.CASH')
        return together ? `${how} ${t(together.orders === 2 ? 'ask.together_two' : 'ask.together_many', { count: together.orders })}` : how
      }
      case 'GOT_IT': {
        const how = t(`how.${payment.method ?? 'unknown'}`)
        return [together ? `${how} ${t('forOrders', { count: together.orders })}` : how, payment.answeredAt ? formatDateTime(payment.answeredAt) : null]
          .filter(Boolean)
          .join(' · ')
      }
      case 'OWES_YOU':
        return t(payment.mode === 'AFTER_DELIVERY' ? 'words.OWES_YOU.text' : 'words.OWES_YOU.textDecided', values)
      case 'NOT_GOT_IT':
        return t(together ? 'words.NOT_GOT_IT.textTogether' : 'words.NOT_GOT_IT.text', values)
      case 'GIVE_BACK':
        return payment.refund?.reason ? t(`refundReason.${payment.refund.reason}`, values) : t('words.GIVE_BACK.text', values)
      default:
        return t(`words.${state}.text`, values)
    }
  }
}

/** What "No" does, asked once more before it is sent. */
export function refuseWarning(t: TFunction<'goodsPayments'>, money: DriverMoney): string {
  const values = moneyValues(t, money)
  if (money.orderStatus !== 'READY' || money.payment.refund) return t('nearCartChecks', values)
  return t(money.payment.paidTogether ? 'stopsDriverTogether' : 'stopsDriver', values)
}

export const moneyFromItem = (item: GoodsPaymentItem): DriverMoney => ({
  paymentId: item.id,
  orderId: item.order.id,
  orderStatus: item.order.status,
  driverName: item.driver.fullName,
  driverPhone: item.driver.phone,
  payment: item,
  withNearCart: item.withNearCart,
})

const lastAnswer = (payment: DriverMoney['payment']) => Math.max(Date.parse(payment.paidAt ?? '') || 0, Date.parse(payment.answeredAt ?? '') || 0)

/**
 * Who owes what on one order: the current driver first, then drivers who paid earlier and still
 * have to get their money back (the order itself only knows its current driver). The open list is
 * read more often than the order, so a payment that is newer there wins.
 */
export function moneyOfOrder(
  order: Pick<SalesOrder, 'id' | 'status' | 'goodsPayment' | 'assignedDriver'>,
  open: GoodsPaymentItem[] | undefined,
): DriverMoney[] {
  const current = order.goodsPayment
  const items = (open ?? []).filter((item) => item.order.id === order.id)
  const known = current
    ? items.find((item) => (current.paymentId ? item.id === current.paymentId : !item.refund && item.driver.id === order.assignedDriver?.id))
    : undefined
  const others = items.filter((item) => item !== known).map((item) => ({ ...moneyFromItem(item), orderStatus: order.status }))
  if (!current) return others
  const newer = known && lastAnswer(known) > lastAnswer(current) ? known : null
  return [
    {
      paymentId: newer?.id ?? current.paymentId,
      orderId: order.id,
      orderStatus: order.status,
      driverName: order.assignedDriver?.fullName ?? known?.driver.fullName ?? null,
      driverPhone: order.assignedDriver?.phone ?? known?.driver.phone ?? null,
      payment: newer ?? current,
      withNearCart: known?.withNearCart ?? false,
    },
    ...others,
  ]
}

/** Money the shop has from the current driver, which goes back when the order does not go out. */
export function giveBackNote(t: TFunction<'goodsPayments'>, order: SalesOrder): string | null {
  const payment = order.goodsPayment
  if (!payment || payment.refund || (payment.status !== 'PAID' && payment.status !== 'RECEIVED')) return null
  return t('giveBackNote', { Driver: order.assignedDriver?.fullName ?? t('TheDriver'), driver: order.assignedDriver?.fullName ?? t('theDriver'), amount: rupees(payment.amount) })
}

/**
 * Who has the customer's cash. With a driver who pays the shop it never comes to the shop, so
 * "PAID" would be misleading there. Null = show the payment status as always.
 */
export function customerPaymentLabel(t: TFunction<'goodsPayments'>, order: SalesOrder): { label: string; paid: boolean } | null {
  const payment = order.goodsPayment
  if (!payment || payment.mode === 'NONE' || payment.refund) return null
  if (order.paymentStatus === 'PAID') return { label: t('customer.paidDriver'), paid: true }
  if (order.paymentStatus === 'UNPAID' && ['READY', 'OUT_FOR_DELIVERY'].includes(order.status)) return { label: t('customer.paysDriver'), paid: false }
  return null
}

export interface Handover {
  items: GoodsPaymentItem[]
  money: DriverMoney
}

const SAME_HANDOVER_MS = 60_000

/** Orders paid with one handover are one question. */
export function groupHandovers(items: GoodsPaymentItem[]): Handover[] {
  const groups: GoodsPaymentItem[][] = []
  for (const item of items) {
    const together = item.paidTogether
    const group = together
      ? groups.find(
          ([first]) =>
            first.paidTogether?.amount === together.amount &&
            first.paidTogether.orders === together.orders &&
            first.driver.id === item.driver.id &&
            first.branch.id === item.branch.id &&
            Math.abs(Date.parse(first.paidAt ?? '') - Date.parse(item.paidAt ?? '')) < SAME_HANDOVER_MS,
        )
      : undefined
    if (group) group.push(item)
    else groups.push([item])
  }
  return groups.map((group) => ({ items: group, money: moneyFromItem(group[0]) }))
}

export const orderNumbers = (items: GoodsPaymentItem[]) => items.map((item) => item.order.orderNumber).join(', ')
