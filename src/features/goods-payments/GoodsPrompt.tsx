import { useMemo, useState } from 'react'
import { Banknote, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router-dom'

import { Card } from '@/components/ui'
import { useAuth } from '@/hooks/useAuth'
import { useOpenGoodsPaymentsQuery } from './goods-payments.api'
import { groupHandovers, moneyWords, type Handover } from './goods-payments.logic'
import { GoodsQuestion } from './GoodsQuestion'

const keyOf = ({ items, money }: Handover) => `${items[0].id}:${money.payment.paidAt}`

/**
 * "Did you get ₹400 from Ravi?" on top of whatever page is open, as soon as the driver says so. It
 * stays until it is answered or put away, and is not shown where the same question is on the page.
 */
export function GoodsPrompt() {
  const { t } = useTranslation('goodsPayments')
  const { role } = useAuth()
  const { pathname } = useLocation()
  const items = useOpenGoodsPaymentsQuery().data?.items
  const [putAway, setPutAway] = useState<string[]>([])

  const waiting = useMemo(
    () => groupHandovers((items ?? []).filter((item) => item.todo === 'ANSWER')).reverse().filter((question) => !putAway.includes(keyOf(question))),
    [items, putAway],
  )
  const onPage = (question: Handover) =>
    pathname === '/driver-money' || question.items.some((item) => pathname === `/sales-orders/${item.order.id}`)
  // NearCart's own people look into shops too; they did not stand at the counter.
  const current = role === 'SUPER_ADMIN' ? undefined : waiting.find((question) => !onPage(question))
  if (!current) return null

  const words = moneyWords(t, current.money)
  const severalBranches = new Set(items?.map((item) => item.branch.id)).size > 1
  return (
    <Card
      className="animate-fade-in-up fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 space-y-4 border-2 border-primary p-4 shadow-[0_18px_48px_rgba(15,23,42,0.28)] sm:left-auto sm:right-6 sm:w-[26rem] lg:bottom-6"
      key={keyOf(current)}
      role="region"
      aria-label={words.title}
      aria-live="assertive"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Banknote aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold leading-6 text-slate-900">{words.title}</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">{words.text}</p>
          <p className="text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
            {current.items.map((item, index) => (
              <span key={item.id}>
                {index > 0 ? ', ' : ''}
                <Link className="underline hover:text-primary" to={`/sales-orders/${item.order.id}`}>{item.order.orderNumber}</Link>
              </span>
            ))}
            {severalBranches ? ` · ${current.items[0].branch.name}` : ''}
          </p>
        </div>
        <button
          aria-label={t('answerLater')}
          className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          onClick={() => setPutAway((keys) => [...keys, keyOf(current)])}
          title={t('answerLater')}
          type="button"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <GoodsQuestion money={current.money} />
      {waiting.length > 1 ? <p className="text-center text-sm text-slate-600">{t('moreToAnswer', { count: waiting.length - 1 })}</p> : null}
    </Card>
  )
}
