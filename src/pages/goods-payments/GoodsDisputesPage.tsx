import { useState, type FormEvent } from 'react'
import { Phone } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { EmptyState, ErrorState, LoadingState, PageHeader, PaginationControls } from '@/components/common'
import { Button, Card, Textarea } from '@/components/ui'
import { useGoodsDisputesQuery, useResolveDisputeMutation, type DisputeOutcome, type GoodsDispute } from '@/features/goods-payments/driver-cash.api'
import { rupees } from '@/features/goods-payments/goods-payments.logic'
import { useAuth } from '@/hooks/useAuth'
import { cn, formatDateTime, parseApiError } from '@/lib/utils'

/** NearCart's desk: a shop and a driver do not agree about the money for the goods. */
export function GoodsDisputesPage() {
  const { t } = useTranslation(['driverCash', 'goodsPayments'])
  const { role } = useAuth()
  const [page, setPage] = useState(1)
  const query = useGoodsDisputesQuery(page)

  if (role !== 'SUPER_ADMIN') return <EmptyState description={t('restrictedText')} title={t('restricted')} />
  if (query.data === null) return <EmptyState description={t('goodsPayments:notAvailableText')} title={t('goodsPayments:notAvailable')} />

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader description={t('disputes.description')} title={t('disputes.title')} />
      {query.isLoading ? (
        <LoadingState variant="list" />
      ) : !query.data ? (
        <ErrorState description={parseApiError(query.error).message} onRetry={() => void query.refetch()} />
      ) : query.data.items.length === 0 ? (
        <EmptyState
          action={page > 1 ? <Button onClick={() => setPage(1)}>{t('goodsPayments:goBack')}</Button> : undefined}
          description={t('disputes.emptyText')}
          title={t('disputes.empty')}
        />
      ) : (
        <>
          <ul className="space-y-5">
            {query.data.items.map((dispute) => <li key={dispute.id}><DisputeCard dispute={dispute} /></li>)}
          </ul>
          <PaginationControls onPageChange={setPage} pagination={query.data.pagination} />
        </>
      )}
    </div>
  )
}

function DisputeCard({ dispute }: { dispute: GoodsDispute }) {
  const { t } = useTranslation('driverCash')
  const { shop, driver, order } = dispute
  const values = { amount: rupees(dispute.amount), driver: driver.fullName }
  const shopName = shop.organizationName === shop.name ? shop.name : `${shop.organizationName}, ${shop.name}`
  return (
    <Card className="overflow-hidden">
      <div className="space-y-1 border-b border-slate-200 p-4 sm:p-5">
        <h2 className="text-lg font-semibold leading-7 text-slate-900">{t(`disputes.reason.${dispute.reason ?? 'unknown'}`, values)}</h2>
        <p className="text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">
          {shopName} · {order.orderNumber}
          {dispute.since ? ` · ${t('disputes.since', { date: formatDateTime(dispute.since) })}` : ''}
        </p>
        {dispute.paidTogether ? (
          <p className="text-sm leading-6 text-slate-600">
            {t('disputes.togetherNote', { amount: rupees(dispute.paidTogether.amount), count: dispute.paidTogether.orders, own: rupees(dispute.amount) })}
          </p>
        ) : null}
      </div>
      <div className="grid gap-6 p-4 sm:p-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <section>
            <h3 className="text-sm font-semibold text-slate-900">{t('disputes.call')}</h3>
            <dl className="mt-2 space-y-2">
              <Contact label={t('disputes.shop')} name={shopName} phone={shop.phone} />
              <Contact label={t('disputes.driver')} name={driver.fullName} phone={driver.phone} />
            </dl>
          </section>
          <History dispute={dispute} shopName={shop.name} />
        </div>
        <DecideForm dispute={dispute} />
      </div>
    </Card>
  )
}

function Contact({ label, name, phone }: { label: string; name: string; phone: string | null }) {
  const { t } = useTranslation('driverCash')
  return (
    <div className="flex flex-wrap items-center gap-x-3">
      <dt className="w-14 text-sm text-slate-600">{label}</dt>
      <dd className="min-w-0 font-medium text-slate-900">
        {name}{' '}
        {phone ? (
          <a className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap underline" href={`tel:${phone}`}>
            <Phone aria-hidden="true" className="h-4 w-4" />
            {phone}
          </a>
        ) : (
          <span className="text-sm font-normal text-slate-600">({t('disputes.noPhone')})</span>
        )}
      </dd>
    </div>
  )
}

function History({ dispute, shopName }: { dispute: GoodsDispute; shopName: string }) {
  const { t, i18n } = useTranslation('driverCash')
  const who = { DRIVER: dispute.driver.fullName, SHOP: shopName, ADMIN: t('disputes.you'), SYSTEM: t('disputes.system') }
  // Types and notes this page does not know yet are shown as they come.
  const known = (key: string) => i18n.exists(key, { ns: 'driverCash' })
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-900">{t('disputes.history')}</h3>
      <ol className="mt-3 space-y-3 border-l-2 border-slate-200 pl-4">
        {dispute.events.map((event, index) => {
          const key = `disputes.event.${event.type}`
          const noteKey = `disputes.eventNote.${event.note}`
          return (
            <li key={index}>
              <p className="text-sm text-slate-600">
                <span className="font-semibold text-slate-900">{who[event.side] ?? event.side}</span> · {formatDateTime(event.createdAt)}
              </p>
              <p className="text-slate-800 [overflow-wrap:anywhere]">
                {known(key) ? t(key as 'disputes.event.PAID', { amount: rupees(event.amount) }) : event.type}
                {event.note ? ` (${known(noteKey) ? t(noteKey as 'disputes.eventNote.CASH') : event.note})` : ''}
              </p>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function DecideForm({ dispute }: { dispute: GoodsDispute }) {
  const { t } = useTranslation('driverCash')
  const [outcome, setOutcome] = useState<DisputeOutcome | null>(null)
  const [note, setNote] = useState('')
  const resolve = useResolveDisputeMutation()
  const values = { amount: rupees(dispute.amount), driver: dispute.driver.fullName }
  const goodsAreGone = !dispute.refund && ['OUT_FOR_DELIVERY', 'DELIVERED'].includes(dispute.order.status)
  const chosen = outcome && dispute.outcomes.includes(outcome) ? outcome : null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!chosen || !note.trim() || resolve.isPending) return
    try {
      await resolve.mutateAsync({ paymentId: dispute.id, outcome: chosen, note: note.trim() })
      toast.success(t('disputes.saved'))
    } catch (error) {
      const { message, statusCode } = parseApiError(error)
      toast.error(statusCode === 409 ? t('disputes.changed') : message)
    }
  }

  return (
    <form className="space-y-4 self-start rounded-md border border-slate-200 bg-slate-50 p-4" onSubmit={(event) => void submit(event)}>
      <fieldset className="space-y-2">
        <legend className="mb-2 font-semibold text-slate-900">{t('disputes.decide')}</legend>
        {dispute.outcomes.map((value) => {
          const refund = value === 'PAID' && dispute.refund ? '_refund' : ''
          const effect = value === 'NOT_PAID' && goodsAreGone ? 'NOT_PAID_goods' : (`${value}${refund}` as DisputeOutcome)
          return (
            <label
              className={cn('flex cursor-pointer items-start gap-3 rounded-md border bg-white p-3', chosen === value ? 'border-primary ring-2 ring-primary/20' : 'border-slate-200 hover:border-slate-300')}
              key={value}
            >
              <input checked={chosen === value} className="mt-1.5" name={`outcome-${dispute.id}`} onChange={() => setOutcome(value)} type="radio" />
              <span>
                <span className="block font-medium text-slate-900">{t(`disputes.outcome.${value}`, values)}</span>
                <span className="block text-sm leading-6 text-slate-600">{t(`disputes.effect.${effect}`, values)}</span>
              </span>
            </label>
          )
        })}
      </fieldset>
      <label className="block text-sm font-semibold text-slate-900">
        {t('disputes.note')}
        <Textarea className="mt-2 min-h-[84px] bg-white" maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder={t('disputes.notePlaceholder')} required value={note} />
        <span className="mt-1 block font-normal text-slate-600">{t('disputes.noteHint')}</span>
      </label>
      <Button className="h-11 w-full" disabled={!chosen || !note.trim()} loading={resolve.isPending} type="submit">{t('disputes.save')}</Button>
    </form>
  )
}
