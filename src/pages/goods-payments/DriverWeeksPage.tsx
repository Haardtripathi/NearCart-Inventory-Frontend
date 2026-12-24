import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { EmptyState, ErrorState, InlineNotice, LoadingState, PageHeader } from '@/components/common'
import { Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from '@/components/ui'
import { useDriverWeeksQuery, useSettleWeekMutation, type DriverWeek } from '@/features/goods-payments/driver-cash.api'
import { rupees } from '@/features/goods-payments/goods-payments.logic'
import { useAuth } from '@/hooks/useAuth'
import { cn, formatDate, parseApiError } from '@/lib/utils'

const DAY_MS = 24 * 60 * 60_000
/** Before the first driver week there is. */
const FIRST_DAY = '2026-01-01'
/** Today in India, where the weeks are counted. */
const todayInIndia = () => new Date(Date.now() + 5.5 * 60 * 60_000).toISOString().slice(0, 10)
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** What NearCart and each driver owe each other, week by week. */
export function DriverWeeksPage() {
  const { t } = useTranslation(['driverCash', 'goodsPayments'])
  const { role } = useAuth()
  // Opens on the last finished week: that is the one to settle.
  const [day, setDay] = useState(() => addDays(todayInIndia(), -7))
  const [settling, setSettling] = useState<DriverWeek | null>(null)
  const query = useDriverWeeksQuery(day)

  if (role !== 'SUPER_ADMIN') return <EmptyState description={t('restrictedText')} title={t('restricted')} />
  if (query.data === null) return <EmptyState description={t('goodsPayments:notAvailableText')} title={t('goodsPayments:notAvailable')} />

  const week = query.data
  const running = week ? todayInIndia() <= week.end : false
  const open = week?.items.filter((item) => !item.settledAt) ?? []
  const nearCartOwes = open.reduce((sum, item) => sum + Math.max(item.balance, 0), 0)
  const driversOwe = open.reduce((sum, item) => sum + Math.max(-item.balance, 0), 0)

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader description={t('weeks.description')} title={t('weeks.title')} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex max-w-full items-center gap-2">
          <Button aria-label={t('weeks.previous')} onClick={() => setDay(addDays(week?.start ?? day, -7))} size="icon" title={t('weeks.previous')} variant="outline">
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <p aria-live="polite" className="min-w-0 flex-1 text-center sm:min-w-[11.5rem] text-lg font-semibold text-slate-900">
            {week ? `${formatDate(week.start, 'DD MMM')} – ${formatDate(week.end)}` : '…'}
          </p>
          <Button aria-label={t('weeks.next')} disabled={!week || running} onClick={() => setDay(addDays(week?.start ?? day, 7))} size="icon" title={t('weeks.next')} variant="outline">
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          {t('weeks.pick')}
          <Input
            className="w-auto"
            max={todayInIndia()}
            min={FIRST_DAY}
            onChange={({ target }) => {
              // Any day opens its week. A half-typed year is not a day yet.
              if (target.value >= FIRST_DAY && target.value <= todayInIndia()) setDay(target.value)
            }}
            type="date"
            value={week?.start ?? day}
          />
        </label>
      </div>

      {query.isLoading ? (
        <LoadingState variant="list" />
      ) : !week ? (
        <ErrorState description={parseApiError(query.error).message} onRetry={() => void query.refetch()} />
      ) : week.items.length === 0 ? (
        <EmptyState description={t('weeks.emptyText')} title={t('weeks.empty')} />
      ) : (
        <>
          {running ? <InlineNotice>{t('weeks.thisWeek')}</InlineNotice> : null}
          <dl className="grid grid-cols-2 gap-2 sm:gap-4">
            {([['totalNearCart', nearCartOwes], ['totalDrivers', driversOwe]] as const).map(([label, amount]) => (
              <Card className="flex flex-col-reverse justify-end p-3 sm:p-4" key={label}>
                <dt className="text-sm text-slate-600">{t(`weeks.${label}`)}</dt>
                <dd className={cn('text-xl font-bold sm:text-2xl', amount > 0 ? 'text-slate-900' : 'text-slate-500')}>{rupees(amount)}</dd>
              </Card>
            ))}
          </dl>
          <ul className="space-y-3">
            {week.items.map((item) => <li key={item.driver.id}><WeekCard item={item} onSettle={running ? undefined : () => setSettling(item)} /></li>)}
          </ul>
        </>
      )}
      {settling && week ? <SettleDialog item={settling} onClose={() => setSettling(null)} weekStart={week.start} /> : null}
    </div>
  )
}

function whoPays(item: DriverWeek) {
  const values = { driver: item.driver.fullName, amount: rupees(Math.abs(item.balance)) }
  if (item.balance > 0) return { key: 'nearCartPays', confirm: 'confirmNearCartPays', values } as const
  if (item.balance < 0) return { key: 'driverPays', confirm: 'confirmDriverPays', values } as const
  return { key: 'even', confirm: 'confirmEven', values } as const
}

function WeekCard({ item, onSettle }: { item: DriverWeek; onSettle?: () => void }) {
  const { t } = useTranslation('driverCash')
  const { key, values } = whoPays(item)
  return (
    <Card className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:p-5">
      <div className="min-w-0 basis-full lg:basis-auto lg:flex-1">
        <p className="text-lg font-semibold leading-7 text-slate-900">{t(`weeks.${key}`, values)}</p>
        <p className="text-sm text-slate-600">
          {item.driver.fullName} · <a className="underline" href={`tel:${item.driver.phone}`}>{item.driver.phone}</a>
        </p>
      </div>
      <dl className="flex gap-6">
        {([['collected', item.deliveryCollected], ['earned', item.earned]] as const).map(([label, amount]) => (
          <div key={label}>
            <dt className="text-sm text-slate-600">{t(`weeks.${label}`)}</dt>
            <dd className="font-semibold text-slate-900">{rupees(amount)}</dd>
          </div>
        ))}
      </dl>
      <div className="ml-auto text-right">
        {item.settledAt ? (
          <>
            <p className="font-semibold text-emerald-700">{t('weeks.settled', { date: formatDate(item.settledAt) })}</p>
            {item.note ? <p className="max-w-[18rem] text-sm text-slate-600 [overflow-wrap:anywhere]">{item.note}</p> : null}
          </>
        ) : onSettle ? (
          <Button className="h-11 min-w-24" onClick={onSettle}>{t('weeks.settle')}</Button>
        ) : (
          <p className="text-sm text-slate-600">{t('weeks.notOver')}</p>
        )}
      </div>
    </Card>
  )
}

/** The money changes hands outside the app; this only writes it down, once and for good. */
function SettleDialog({ item, weekStart, onClose }: { item: DriverWeek; weekStart: string; onClose: () => void }) {
  const { t } = useTranslation('driverCash')
  const [note, setNote] = useState('')
  const settle = useSettleWeekMutation()
  const { key, confirm, values } = whoPays(item)
  return (
    <Dialog onOpenChange={(next) => (next || settle.isPending ? undefined : onClose())} open>
      <DialogContent className="max-w-lg space-y-4">
        <DialogHeader>
          <DialogTitle className="pr-10">{t('weeks.confirmTitle', values)}</DialogTitle>
          <DialogDescription>{formatDate(weekStart, 'DD MMM')} – {formatDate(addDays(weekStart, 6))}</DialogDescription>
        </DialogHeader>
        <p className="text-lg font-semibold text-slate-900">{t(`weeks.${key}`, values)}</p>
        <p className="rounded-md border border-amber-200 bg-amber-50 p-4 leading-6 text-amber-900">{t(`weeks.${confirm}`, values)} {t('weeks.cannotUndo')}</p>
        <label className="block text-sm font-semibold text-slate-900">
          {t('weeks.note')}
          <Input className="mt-2" maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder={t('weeks.notePlaceholder')} value={note} />
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            className="h-11 flex-1"
            loading={settle.isPending}
            onClick={async () => {
              try {
                await settle.mutateAsync({ driverId: item.driver.id, weekStart, note: note.trim() || undefined })
                toast.success(t('weeks.saved', values))
                onClose()
              } catch (error) {
                toast.error(parseApiError(error).message)
              }
            }}
          >
            {t('weeks.confirm')}
          </Button>
          <Button className="h-11 flex-1" disabled={settle.isPending} onClick={onClose} variant="secondary">{t('weeks.cancel')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
