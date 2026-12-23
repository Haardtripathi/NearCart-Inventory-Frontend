import { Banknote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { useOpenGoodsPaymentsQuery } from './goods-payments.api'
import { groupHandovers, rupees } from './goods-payments.logic'

/** On the orders page: money between the shop and drivers that still has to change hands. */
export function OpenMoneyNotice() {
  const { t } = useTranslation('goodsPayments')
  const data = useOpenGoodsPaymentsQuery().data
  if (!data) return null
  const { waitingForAnswer, refundsToGive, owedAfterDelivery } = data.totals
  const questions = groupHandovers(data.items.filter((item) => item.todo === 'ANSWER')).length
  const lines = [
    questions > 0 ? t('notice.ask', { count: questions, amount: rupees(waitingForAnswer) }) : null,
    refundsToGive > 0 ? t('notice.giveBack', { amount: rupees(refundsToGive) }) : null,
    owedAfterDelivery > 0 ? t('notice.owed', { amount: rupees(owedAfterDelivery) }) : null,
  ].filter(Boolean)
  if (lines.length === 0) return null
  return (
    <Link className="flex items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 hover:bg-amber-100" to="/driver-money">
      <Banknote aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className="font-semibold">{lines.map((line) => <span className="block" key={line}>{line}</span>)}</span>
      <span className="ml-auto underline">{t('notice.open')}</span>
    </Link>
  )
}
