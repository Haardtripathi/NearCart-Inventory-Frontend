import { useState } from 'react'
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui'
import { useAnswerGoodsPaymentMutation } from './goods-payments.api'
import { handoverAmount, refuseWarning, rupees, type DriverMoney } from './goods-payments.logic'
import { useMoneyAction } from './useMoneyAction'

/**
 * The two answers under "Did you get ₹400 from Ravi?". Yes is one click; No stops the driver, so it
 * is asked once more in the same place.
 */
export function GoodsQuestion({ money }: { money: DriverMoney }) {
  const { t } = useTranslation('goodsPayments')
  const run = useMoneyAction()
  const answer = useAnswerGoodsPaymentMutation()
  const asked = `${money.paymentId}:${money.payment.paidAt}`
  // Kept with the question it belongs to: when the driver pays again, it is asked from the start.
  const [refused, setRefused] = useState<string | null>(null)

  const send = async (received: boolean) => {
    const saved = await run(
      answer.mutateAsync({ orderId: money.orderId, received, paymentId: money.paymentId ?? undefined }),
      t(received ? 'saved.received' : 'saved.notReceived', { amount: rupees(handoverAmount(money)) }),
    )
    if (saved) setRefused(null)
  }
  const sending = answer.isPending ? answer.variables.received : undefined

  if (refused === asked) {
    return (
      <div className="space-y-3">
        <p className="text-sm font-medium text-slate-900" role="status">{t('reallyNot')} {refuseWarning(t, money)}</p>
        <div className="flex flex-wrap gap-2">
          <Button className="h-12 flex-1 text-base" disabled={sending === true} loading={sending === false} onClick={() => void send(false)} variant="destructive">{t('notReceived')}</Button>
          <Button className="h-12 flex-1 text-base" disabled={answer.isPending} onClick={() => setRefused(null)} variant="secondary">{t('goBack')}</Button>
        </div>
      </div>
    )
  }
  return (
    <div className="flex gap-2">
      <Button className="h-12 flex-1 border-rose-200 bg-rose-50 text-base text-rose-700 hover:border-rose-300 hover:bg-rose-100 hover:text-rose-800" disabled={answer.isPending} onClick={() => setRefused(asked)} variant="outline">{t('no')}</Button>
      <Button className="h-12 flex-[2] bg-emerald-700 text-base text-white shadow-none hover:bg-emerald-800" loading={sending === true} onClick={() => void send(true)}>
        <Check className="h-5 w-5" />
        {t('yes')}
      </Button>
    </div>
  )
}
