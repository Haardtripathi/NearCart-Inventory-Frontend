import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { DataTable, EmptyState, ErrorState, InlineNotice, LoadingState, PageHeader, PaginationControls } from '@/components/common'
import { Button, Card } from '@/components/ui'
import { useGoodsPaymentHistoryQuery, useOpenGoodsPaymentsQuery, type GoodsPaymentItem } from '@/features/goods-payments/goods-payments.api'
import { groupHandovers, MONEY_TONE, moneyFromItem, moneyState, moneyValues, moneyWords, rupees } from '@/features/goods-payments/goods-payments.logic'
import { GoodsPaymentCard } from '@/features/goods-payments/GoodsPaymentCard'
import { cn, formatDateTime, parseApiError } from '@/lib/utils'

/** Open payments in the order the shop has to deal with them. */
const SECTIONS: Array<{ title: string; text?: string; has: (item: GoodsPaymentItem) => boolean }> = [
  { title: 'answer', has: (item) => item.todo === 'ANSWER' },
  { title: 'giveBack', has: (item) => item.todo === 'GIVE_BACK' },
  { title: 'notPaid', text: 'notPaidText', has: (item) => item.todo === 'WAIT_FOR_DRIVER' && !item.refund && item.status === 'NOT_RECEIVED' },
  { title: 'owed', has: (item) => item.todo === 'WAIT_FOR_DRIVER' && !item.refund && item.status !== 'NOT_RECEIVED' },
  { title: 'waiting', text: 'waitingText', has: (item) => item.todo === 'WAIT_FOR_DRIVER' && Boolean(item.refund) },
  { title: 'withNearCart', has: (item) => !item.todo },
]

/** Money with drivers: what drivers paid for the goods, still owe, and get back. */
export function DriverMoneyPage() {
  const { t } = useTranslation('goodsPayments')
  const [tab, setTab] = useState<'open' | 'history'>('open')
  const open = useOpenGoodsPaymentsQuery()

  if (open.data === null) {
    return <EmptyState description={t('notAvailableText')} title={t('notAvailable')} />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader description={t('pageDescription')} title={t('pageTitle')} />
      <div aria-label={t('pageTitle')} className="flex gap-2" role="group">
        {(['open', 'history'] as const).map((value) => (
          <Button aria-pressed={tab === value} key={value} onClick={() => setTab(value)} variant={tab === value ? 'default' : 'outline'}>
            {t(`tabs.${value}`)}
            {value === 'open' && open.data?.pagination.totalItems ? ` (${open.data.pagination.totalItems})` : ''}
          </Button>
        ))}
      </div>
      {tab === 'open' ? <OpenPayments /> : <PaymentHistory />}
    </div>
  )
}

function OpenPayments() {
  const { t } = useTranslation('goodsPayments')
  const open = useOpenGoodsPaymentsQuery()

  if (open.isLoading) return <LoadingState variant="list" />
  if (!open.data) return <ErrorState description={parseApiError(open.error).message} onRetry={() => void open.refetch()} />

  const { items, totals, pagination } = open.data
  const severalBranches = new Set(items.map((item) => item.branch.id)).size > 1
  return (
    <>
      {open.isError ? <InlineNotice tone="warning">{parseApiError(open.error).message}</InlineNotice> : null}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2 sm:gap-4">
        {([
          ['check', totals.waitingForAnswer, 'text-primary'],
          ['owed', totals.owedAfterDelivery, 'text-emerald-700'],
          ['giveBack', totals.refundsToGive, 'text-rose-700'],
        ] as const).map(([label, amount, color]) => (
          <Card className="flex flex-col-reverse justify-end p-3 sm:p-4" key={label}>
            <dt className="text-sm text-slate-600">{t(`totals.${label}`)}</dt>
            <dd className={cn('text-xl font-bold sm:text-2xl', amount > 0 ? color : 'text-slate-500')}>{rupees(amount)}</dd>
          </Card>
        ))}
      </dl>
      {items.length === 0 ? <EmptyState description={t('nothingOpenText')} title={t('nothingOpen')} /> : null}
      {SECTIONS.map(({ title, text, has }) => {
        const rows = items.filter(has)
        if (rows.length === 0) return null
        const cards = title === 'answer' ? groupHandovers(rows) : rows.map((item) => ({ items: [item], money: moneyFromItem(item) }))
        return (
          <section className="space-y-3" key={title}>
            <div>
              <h2 className="text-xl font-semibold text-slate-900">{t(`sections.${title}`)}</h2>
              {text ? <p className="text-sm text-slate-600">{t(`sections.${text}`)}</p> : null}
            </div>
            <div className="grid items-start gap-4 xl:grid-cols-2">
              {cards.map(({ items: orders, money }) => (
                <GoodsPaymentCard
                  detail={[severalBranches ? orders[0].branch.name : null, formatDateTime(orders[0].paidAt ?? orders[0].createdAt)].filter(Boolean).join(' · ')}
                  key={orders[0].id}
                  money={money}
                  orders={orders}
                />
              ))}
            </div>
          </section>
        )
      })}
      {pagination.totalPages > 1 ? <p className="text-center text-sm text-slate-600">{t('newestOnly', { count: items.length })}</p> : null}
    </>
  )
}

function PaymentHistory() {
  const { t } = useTranslation('goodsPayments')
  const [page, setPage] = useState(1)
  const history = useGoodsPaymentHistoryQuery(page, true)

  if (history.isLoading) return <LoadingState variant="list" />
  if (!history.data) return <ErrorState description={parseApiError(history.error).message} onRetry={() => void history.refetch()} />

  return (
    <>
      <DataTable
        columns={[
          {
            key: 'payment',
            header: t('column.payment'),
            render: (item) => {
              // One line per order here, so its own amount, also when several were paid together.
              const money = { ...moneyFromItem(item), payment: { ...item, paidTogether: null } }
              const { title, tone, icon: Icon } = moneyWords(t, money)
              return (
                <span className={cn('flex items-start gap-2 font-semibold', MONEY_TONE[tone].text)}>
                  <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {moneyState(money) === 'DID_YOU_GET_IT' ? t('driverSays', moneyValues(t, money)) : title}
                    {item.withNearCart ? <span className="block text-xs font-medium text-blue-700">{t('withNearCart')}</span> : null}
                  </span>
                </span>
              )
            },
          },
          { key: 'order', header: t('column.order'), render: (item) => <Link className="font-medium text-slate-900 underline hover:text-primary" to={`/sales-orders/${item.order.id}`}>{item.order.orderNumber}</Link> },
          { key: 'driver', header: t('column.driver'), render: (item) => item.driver.fullName },
          { key: 'branch', header: t('column.branch'), render: (item) => item.branch.name },
          { key: 'date', header: t('column.date'), render: (item) => formatDateTime(item.paidAt ?? item.createdAt) },
        ]}
        empty={<EmptyState description={t('noHistoryText')} title={t('noHistory')} />}
        items={history.data.items}
        rowKey={(item) => item.id}
      />
      <PaginationControls onPageChange={setPage} pagination={history.data.pagination} />
    </>
  )
}
