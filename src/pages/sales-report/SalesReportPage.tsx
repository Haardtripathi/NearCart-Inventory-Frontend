import { useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { ArrowDownRight, ArrowUpRight, Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, InlineNotice, LoadingState, PageHeader, SectionCard } from '@/components/common'
import { BranchSelector } from '@/components/inventory/selectors'
import { Button, Card, DatePicker } from '@/components/ui'
import { useBranchesQuery } from '@/features/branches/branches.api'
import { BarChart } from '@/features/sales-report/BarChart'
import { useSalesReportQuery, type SalesReport } from '@/features/sales-report/sales-report.api'
import { hourBars, percentChange, PRESETS, presetRange, toBars, type ChartBar } from '@/features/sales-report/sales-report.logic'
import { exportRowsAsCsv } from '@/lib/csv-export'
import { getOrderSourceLabel } from '@/lib/labels'
import { cn, formatCurrency, formatNumber, parseApiError } from '@/lib/utils'

const TOP_ITEMS = 10
const DAY = 'YYYY-MM-DD'
/** The server answers for at most a year. */
const MAX_DAYS = 366

/** "Bread" and "400 g", or just "Bread" when the variant says nothing new. */
function itemName({ productName, variantName }: { productName: string; variantName: string }) {
  return variantName && !/^default/i.test(variantName) && variantName !== productName ? `${productName} · ${variantName}` : productName
}

/** Paise only on small amounts: ₹12,29,959.00 does not fit a tile on a phone. */
function shortRupees(value: string) {
  return Number(value) >= 1000 ? `₹${formatNumber(value, 0)}` : formatCurrency(value)
}

export function SalesReportPage() {
  const { t } = useTranslation('salesReport')
  const [range, setRange] = useState(() => presetRange('days30'))
  const [branchId, setBranchId] = useState('')
  const hasBranches = (useBranchesQuery({ page: 1, limit: 100 }).data?.items.length ?? 0) > 1
  const report = useSalesReportQuery({ ...range, branchId: branchId || undefined })

  function choose(side: 'from' | 'to', date?: Date) {
    if (!date) return
    const day = dayjs(date)
    setRange((current) => {
      const next = { ...current, [side]: day.format(DAY) }
      const days = dayjs(next.to).diff(next.from, 'day')
      if (days >= 0 && days < MAX_DAYS) return next
      // The other end moves along, so the period always makes sense.
      const other = days < 0 ? day : side === 'from' ? day.add(MAX_DAYS - 1, 'day') : day.subtract(MAX_DAYS - 1, 'day')
      return { ...next, [side === 'from' ? 'to' : 'from']: other.format(DAY) }
    })
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader description={t('description')} title={t('title')} />

      <div className="flex flex-wrap items-center gap-2">
        <div aria-label={t('period')} className="flex flex-wrap gap-2" role="group">
          {PRESETS.map((preset) => {
            const days = presetRange(preset)
            const isOn = days.from === range.from && days.to === range.to
            return (
              <Button aria-pressed={isOn} key={preset} onClick={() => setRange(days)} variant={isOn ? 'default' : 'outline'}>
                {t(`range.${preset}`)}
              </Button>
            )
          })}
        </div>
        {(['from', 'to'] as const).map((side) => (
          <div aria-label={t(side)} className="flex items-center gap-2 text-sm text-slate-600" key={side} role="group">
            {t(side)}
            <DatePicker className="w-auto" onChange={(date) => choose(side, date)} toDate={new Date()} value={dayjs(range[side]).toDate()} />
          </div>
        ))}
        {hasBranches ? <div className="w-full sm:w-56"><BranchSelector includeAll onChange={setBranchId} value={branchId} /></div> : null}
      </div>

      {report.isLoading ? <LoadingState variant="dashboard" /> : null}
      {report.isError ? (
        report.data ? <InlineNotice tone="warning">{parseApiError(report.error).message}</InlineNotice>
          : <ErrorState description={parseApiError(report.error).message} onRetry={() => void report.refetch()} />
      ) : null}
      {report.data ? (
        <div className={cn('space-y-6 transition-opacity', report.isPlaceholderData && 'opacity-60')}>
          <Report report={report.data} />
        </div>
      ) : null}
    </div>
  )
}

function Report({ report }: { report: SalesReport }) {
  const { t } = useTranslation('salesReport')
  const { t: tCommon } = useTranslation('common')
  const [showsAll, setShowsAll] = useState(false)
  const days = useMemo(() => toBars(report.byDay), [report.byDay])
  const hours = useMemo(() => hourBars(report.byHour), [report.byHour])
  const { totals, previous, notCompleted, items, notSelling } = report
  const stopped = notCompleted.REJECTED + notCompleted.CANCELLED + notCompleted.RETURNED
  const fileName = (part: string) => `${t('file')}-${part}-${report.from}-${report.to}.csv`
  const isByWeek = days.length < report.byDay.length

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile change={{ now: totals.revenue, before: previous.revenue }} label={t('sales')} value={shortRupees(totals.revenue)} />
        <Tile change={{ now: totals.sales, before: previous.sales }} label={t('orders')} value={formatNumber(totals.sales)} />
        <Tile label={t('averageOrder')} value={totals.averageOrder ? formatCurrency(totals.averageOrder) : '—'} />
        <Tile
          label={t('notCompleted')}
          note={stopped ? t('notCompletedParts', { rejected: notCompleted.REJECTED, cancelled: notCompleted.CANCELLED, returned: notCompleted.RETURNED }) : undefined}
          value={formatNumber(stopped)}
        />
      </dl>

      {totals.sales === 0 ? <EmptyState description={t('noSalesText')} title={t('noSales')} /> : (
        <>
          <SectionCard
            action={(
              <DownloadButton
                label={t('downloadDays')}
                onClick={() => exportRowsAsCsv(fileName('days'), report.byDay, [
                  { header: t('day'), accessor: (day) => day.date },
                  { header: t('orders'), accessor: (day) => day.sales },
                  { header: t('amount'), accessor: (day) => day.revenue },
                ])}
              />
            )}
            description={t('salesByDayText')}
            title={t(isByWeek ? 'salesByWeek' : 'salesByDay')}
          >
            <BarChart
              bars={days}
              describe={(bar) => ({ value: formatCurrency(bar.value), note: t('orderCount', { count: bar.sales }) })}
              formatAxis={(value) => `₹${value >= 10_000 ? `${formatNumber(value / 1000)}K` : formatNumber(value)}`}
              label={t(isByWeek ? 'salesByWeek' : 'salesByDay')}
            />
            <NumbersTable bars={days} first={t('day')} withAmount />
          </SectionCard>

          <div className="grid items-start gap-6 xl:grid-cols-2">
            <SectionCard description={t('busyHoursText')} title={t('busyHours')}>
              <BarChart
                bars={hours}
                describe={(bar) => ({ value: t('orderCount', { count: bar.sales }), note: '' })}
                formatAxis={(value) => formatNumber(value)}
                label={t('busyHours')}
                wholeNumbers
              />
              <NumbersTable bars={hours} first={t('time')} />
            </SectionCard>
            <SectionCard title={t('sources')}>
              <ul className="space-y-4">
                {report.bySource.map((row) => (
                  <li key={row.source}>
                    <div className="flex justify-between gap-4 text-sm">
                      <span className="font-medium text-slate-900">{getOrderSourceLabel(tCommon, row.source)}</span>
                      <span className="text-slate-600">{t('orderCount', { count: row.sales })} · {formatCurrency(row.revenue)}</span>
                    </div>
                    <div aria-hidden="true" className="mt-1.5 h-2 rounded bg-slate-100">
                      <div className="h-2 rounded bg-primary-hover" style={{ width: `${(row.sales / totals.sales) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>

          <SectionCard
            action={(
              <DownloadButton
                label={t('downloadItems')}
                onClick={() => exportRowsAsCsv(fileName('items'), items, [
                  { header: t('item'), accessor: itemName },
                  { header: 'SKU', accessor: (item) => item.sku },
                  { header: t('quantity'), accessor: (item) => item.quantity },
                  { header: t('amount'), accessor: (item) => item.revenue },
                ])}
              />
            )}
            description={t('bestSellersText', { count: report.itemsTotal })}
            title={t('bestSellers')}
          >
            <ItemTable
              amount={t('amount')}
              count={t('quantity')}
              rows={(showsAll ? items : items.slice(0, TOP_ITEMS)).map((item) => ({ item, count: item.quantity, amount: item.revenue }))}
            />
            {items.length > TOP_ITEMS ? (
              <Button className="mt-4" onClick={() => setShowsAll((shown) => !shown)} variant="outline">
                {showsAll ? t('showLess') : t('showAll', { count: items.length })}
              </Button>
            ) : null}
          </SectionCard>
        </>
      )}

      <SectionCard description={notSelling.total ? t('notSellingText', { count: notSelling.total }) : t('everythingSold')} title={t('notSelling')}>
        {notSelling.total ? (
          <ItemTable
            amount={t('worth')}
            count={t('inStock')}
            rows={notSelling.items.slice(0, TOP_ITEMS).map((item) => ({ item, count: item.onHand, amount: item.value }))}
          />
        ) : null}
      </SectionCard>
    </>
  )
}

function Tile({ label, value, note, change }: { label: string; value: string; note?: string; change?: { now: string | number; before: string | number } }) {
  const { t } = useTranslation('salesReport')
  const percent = change ? percentChange(change.now, change.before) : null
  const isUp = percent !== null && percent > 0
  const Icon = isUp ? ArrowUpRight : ArrowDownRight
  return (
    <Card className="p-4">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-slate-900 sm:text-3xl">{value}</dd>
      {change ? (
        <dd className={cn('mt-1 flex items-start gap-1 text-sm', !percent ? 'text-slate-600' : isUp ? 'text-emerald-700' : 'text-rose-700')}>
          {percent ? <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> : null}
          {percent === null ? t('noneBefore') : percent === 0 ? t('same') : t(isUp ? 'up' : 'down', { percent: formatNumber(Math.abs(percent)) })}
        </dd>
      ) : note ? <dd className="mt-1 text-sm text-slate-600">{note}</dd> : null}
    </Card>
  )
}

type Item = { productId: string; variantId: string; productName: string; variantName: string }

/** Name, how many, how much. A real table on phones too: cards would make ten items ten screens long. */
function ItemTable({ rows, count, amount }: { rows: Array<{ item: Item; count: number; amount: string }>; count: string; amount: string }) {
  const { t } = useTranslation('salesReport')
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-slate-500">
          <th className="py-2 text-left font-medium" scope="col">{t('item')}</th>
          <th className="py-2 pl-3 text-right font-medium" scope="col">{count}</th>
          <th className="py-2 pl-3 text-right font-medium" scope="col">{amount}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ item, ...row }) => (
          <tr className="border-b border-slate-100 last:border-0" key={item.variantId}>
            <th className="py-3 text-left font-medium" scope="row">
              <Link className="text-slate-900 underline hover:text-primary" to={`/products/${item.productId}`}>{itemName(item)}</Link>
            </th>
            <td className="py-3 pl-3 text-right tabular-nums text-slate-700">{formatNumber(row.count)}</td>
            <td className="py-3 pl-3 text-right tabular-nums text-slate-700">{formatCurrency(row.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function DownloadButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button onClick={onClick} variant="outline">
      <Download aria-hidden="true" className="h-4 w-4" />
      {label}
    </Button>
  )
}

/** The chart's numbers for anyone who can't use the picture. */
function NumbersTable({ bars, first, withAmount = false }: { bars: ChartBar[]; first: string; withAmount?: boolean }) {
  const { t } = useTranslation('salesReport')
  return (
    <details className="mt-4 text-sm text-slate-700">
      <summary className="w-fit cursor-pointer py-2 font-medium text-slate-600 hover:text-slate-900">{t('showTable')}</summary>
      <table className="mt-2 w-full max-w-md tabular-nums">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="py-2 font-medium" scope="col">{first}</th>
            <th className="py-2 text-right font-medium" scope="col">{t('orders')}</th>
            {withAmount ? <th className="py-2 text-right font-medium" scope="col">{t('amount')}</th> : null}
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr className="border-b border-slate-100" key={bar.key}>
              <th className="py-2 text-left font-normal" scope="row">{bar.title}</th>
              <td className="py-2 text-right">{bar.sales}</td>
              {withAmount ? <td className="py-2 text-right">{formatCurrency(bar.value)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
