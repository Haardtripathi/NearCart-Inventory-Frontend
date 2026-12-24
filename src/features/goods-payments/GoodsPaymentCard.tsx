import { useState } from 'react'
import { Check, CircleAlert, Phone, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { useAllowPayAfterDeliveryMutation, useAnswerGoodsPaymentMutation, useNoCashAlertQuery, useRefundGivenMutation, type GoodsPaymentItem } from './goods-payments.api'
import { handoverAmount, MONEY_TONE, moneyState, moneyValues, moneyWords, refuseWarning, rupees, type DriverMoney, type MoneyState } from './goods-payments.logic'
import { GoodsQuestion } from './GoodsQuestion'
import { useMoneyAction } from './useMoneyAction'

const CALL_DRIVER = new Set<MoneyState>(['OWES_YOU', 'GIVE_BACK', 'NOT_GOT_IT', 'NOT_GOT_IT_CHECK', 'REFUND_CHECK'])

/** Who owes what on one payment, with what the shop can do about it. */
export function GoodsPaymentCard({
  money,
  orders,
  detail,
  hasDriver = true,
}: {
  money: DriverMoney
  /** The order(s) it is about, where the card does not stand on the order's own page. */
  orders?: GoodsPaymentItem[]
  detail?: string
  /** false = the order is ready but no driver has it now. */
  hasDriver?: boolean
}) {
  const { t } = useTranslation('goodsPayments')
  const { canManageSalesOrderLifecycle: canManage } = usePermissions()
  const run = useMoneyAction()
  const answer = useAnswerGoodsPaymentMutation()
  const refund = useRefundGivenMutation()
  const [refusing, setRefusing] = useState(false)
  const [trusting, setTrusting] = useState(false)

  const state = moneyState(money)
  const values = moneyValues(t, money)
  const waitsForDriver = state === 'PAYS_AT_PICKUP' && !hasDriver
  const noCashAlert = useNoCashAlertQuery(money.orderId, waitsForDriver).data === true
  const noCash = waitsForDriver && noCashAlert
  const words = noCash
    ? { ...moneyWords(t, money), title: t('later.noCashTitle'), text: t('later.noCashText', values), icon: CircleAlert }
    : moneyWords(t, money)
  const look = MONEY_TONE[words.tone]
  const Icon = words.icon
  const target = { orderId: money.orderId, paymentId: money.paymentId ?? undefined }

  const gotIt = (label: string, clear: boolean) => (
    <Button
      className={cn('h-11', clear && 'bg-emerald-700 text-white shadow-none hover:bg-emerald-800')}
      loading={answer.isPending && answer.variables.received}
      disabled={answer.isPending}
      onClick={() => void run(answer.mutateAsync({ ...target, received: true }), t('saved.received', { amount: rupees(handoverAmount(money)) }))}
      variant={clear ? 'default' : 'outline'}
    >
      <Check className="h-4 w-4" />
      {label}
    </Button>
  )

  return (
    <Card className={cn('flex flex-col gap-4 border-2 p-4 sm:p-5', look.border)}>
      <div className="flex items-start gap-3">
        <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg', look.icon)}>
          <Icon aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold leading-6 text-slate-900">{words.title}</h3>
          {orders ? (
            <p className="mt-1 text-sm text-slate-600 [overflow-wrap:anywhere]">
              {orders.map((item, index) => (
                <span key={item.id}>
                  {index > 0 ? ', ' : ''}
                  <Link className="font-medium text-slate-900 underline hover:text-primary" to={`/sales-orders/${item.order.id}`}>{item.order.orderNumber}</Link>
                </span>
              ))}
              {detail ? ` · ${detail}` : ''}
            </p>
          ) : null}
          {words.text ? <p className="mt-1 text-sm leading-6 text-slate-600">{words.text}</p> : null}
          {money.withNearCart && state !== 'NOT_GOT_IT_CHECK' && state !== 'REFUND_CHECK' ? (
            <p className="mt-1 text-sm font-medium text-blue-700">{t('withNearCart')}</p>
          ) : null}
        </div>
      </div>

      {state === 'DID_YOU_GET_IT' ? <GoodsQuestion money={money} /> : null}

      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {state === 'OWES_YOU' && money.paymentId ? gotIt(t('gotTheMoney'), true) : null}
        {state === 'NOT_GOT_IT' || state === 'NOT_GOT_IT_CHECK' ? gotIt(t('didGetTheMoney'), false) : null}

        {(state === 'GIVE_BACK' || state === 'REFUND_CHECK') && !refusing ? (
          <>
            {canManage ? (
              <Button
                className="h-11"
                loading={refund.isPending}
                onClick={() => void run(refund.mutateAsync(target), t('saved.gaveBack', values))}
                variant={state === 'GIVE_BACK' ? 'default' : 'outline'}
              >
                <Check className="h-4 w-4" />
                {t('gaveItBack')}
              </Button>
            ) : state === 'GIVE_BACK' ? (
              <p className="text-sm text-slate-600">{t('managerGivesBack')}</p>
            ) : null}
            {/* The driver only SAID it was paid; the shop never answered. */}
            {money.payment.status === 'PAID' ? (
              <Button className="h-11 text-rose-700 hover:text-rose-800" onClick={() => setRefusing(true)} variant="outline">{t('neverGot')}</Button>
            ) : null}
          </>
        ) : null}
        {refusing && money.payment.refund ? (
          <>
            <p className="w-full text-sm font-medium text-slate-900" role="status">{t('reallyNever')} {refuseWarning(t, money)}</p>
            <Button
              className="h-11"
              loading={answer.isPending}
              onClick={() => void run(answer.mutateAsync({ ...target, received: false }), t('saved.nearCartChecks')).then((saved) => saved && setRefusing(false))}
              variant="destructive"
            >
              {t('neverReceived')}
            </Button>
            <Button className="h-11" disabled={answer.isPending} onClick={() => setRefusing(false)} variant="secondary">{t('goBack')}</Button>
          </>
        ) : null}

        {state === 'PAYS_AT_PICKUP' ? (
          canManage ? (
            <Button className="h-11" onClick={() => setTrusting(true)} variant={noCash ? 'default' : 'outline'}>{t('later.button')}</Button>
          ) : noCash ? (
            <p className="text-sm text-slate-600">{t('later.manager')}</p>
          ) : null
        ) : null}

        {money.driverPhone && CALL_DRIVER.has(state) ? (
          <a className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold text-slate-900 underline" href={`tel:${money.driverPhone}`}>
            <Phone aria-hidden="true" className="h-4 w-4" />
            {t('call', values)}: {money.driverPhone}
          </a>
        ) : null}
      </div>

      <PayAfterDeliveryDialog money={money} onClose={() => setTrusting(false)} open={trusting} />
    </Card>
  )
}

/** The shop gives the goods away on trust, so it says so before the click that does it. */
function PayAfterDeliveryDialog({ open, money, onClose }: { open: boolean; money: DriverMoney; onClose: () => void }) {
  const { t } = useTranslation('goodsPayments')
  const allow = useAllowPayAfterDeliveryMutation()
  const run = useMoneyAction()
  return (
    <Dialog onOpenChange={(next) => (next || allow.isPending ? undefined : onClose())} open={open}>
      <DialogContent className="max-w-lg space-y-4">
        <DialogHeader>
          <DialogTitle className="pr-10">{t('later.title')}</DialogTitle>
          <DialogDescription>{t('later.onlyThis')}</DialogDescription>
        </DialogHeader>
        <p className="flex gap-3 rounded-md border border-amber-200 bg-amber-50 p-4 leading-6 text-amber-900">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          {t('later.warning', moneyValues(t, money))}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="h-11 flex-1"
            loading={allow.isPending}
            onClick={() => void run(allow.mutateAsync({ orderId: money.orderId }), t('saved.later')).then((saved) => saved && onClose())}
          >
            {t('later.yes')}
          </Button>
          <Button className="h-11 flex-1" disabled={allow.isPending} onClick={onClose} variant="secondary">{t('later.no')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
