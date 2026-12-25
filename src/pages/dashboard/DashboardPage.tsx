import { Link } from 'react-router-dom'
import type { ComponentProps } from 'react'
import { ArrowRight, IndianRupee, ReceiptIndianRupee, ShoppingCart } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SetupCard } from '@/pages/dashboard/SetupCard'
import { WantedCard } from '@/pages/dashboard/WantedCard'
import { useDashboardQuery, useTodayQuery, type TodayFigures } from '@/features/dashboard/dashboard.api'
import { NoticeBanners } from '@/features/notices/NoticeBanners'
import { ShopStatusPanel } from '@/features/shop-status/ShopStatusPanel'
import { MovementReference } from '@/components/inventory/MovementReference'
import { CurrencyText, QuantityText } from '@/components/inventory/selectors'
import { Button, Card, CardContent } from '@/components/ui'
import { EmptyState, ErrorState, LoadingState, MetricCard, PageHeader, SectionCard, StatusBadge } from '@/components/common'
import { getPaymentStatusLabel } from '@/lib/labels'
import { formatCurrency, formatDateTime, getDisplayName } from '@/lib/utils'

/** A figure that opens the page behind it. */
function FigureLink({ to, ...card }: { to: string } & ComponentProps<typeof MetricCard>) {
  return (
    <Link to={to} className="block rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
      <MetricCard {...card} className="h-full transition hover:border-slate-300 hover:shadow-md" />
    </Link>
  )
}

function TodayCards({ totalProducts, lowStock }: { totalProducts: number; lowStock: number }) {
  const { t } = useTranslation('dashboard')
  const { data } = useTodayQuery()
  const sales = (day: TodayFigures['today']) => day?.sales ?? day?.orders ?? 0
  const average = (day: TodayFigures['today']) => (sales(day) > 0 ? Math.round(Number(day?.revenue) / sales(day)) : 0)
  const wait = '…'

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <FigureLink
          to="/sales-orders"
          label={t('ordersToday')}
          value={data ? (data.today?.orders ?? 0) : wait}
          caption={t('yesterdayValue', { value: data?.yesterday?.orders ?? 0 })}
          icon={<ShoppingCart className="h-5 w-5" />}
          tone="bg-violet-50 text-violet-700"
        />
        <FigureLink
          to="/sales-report"
          label={t('salesToday')}
          value={data ? formatCurrency(data.today?.revenue ?? 0) : wait}
          caption={t('yesterdayValue', { value: formatCurrency(data?.yesterday?.revenue ?? 0) })}
          icon={<IndianRupee className="h-5 w-5" />}
          tone="bg-emerald-50 text-emerald-700"
        />
        <FigureLink
          to="/sales-report"
          label={t('averageOrder')}
          value={data ? formatCurrency(average(data.today)) : wait}
          caption={t('yesterdayValue', { value: formatCurrency(average(data?.yesterday ?? null)) })}
          icon={<ReceiptIndianRupee className="h-5 w-5" />}
          tone="bg-slate-100 text-slate-700"
        />
      </div>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <FigureLink
          to="/sales-orders?status=PENDING"
          label={t('newOrders')}
          value={data?.newOrders ?? wait}
          caption={t('newOrdersHint')}
        />
        <FigureLink to="/sales-orders?status=CONFIRMED" label={t('preparing')} value={data?.preparing ?? wait} caption={t('preparingHint')} />
        <FigureLink to="/sales-orders?status=READY" label={t('ready')} value={data?.ready ?? wait} caption={t('readyHint')} />
        <FigureLink to="/inventory/balances?lowStock=1" label={t('lowStockItems')} value={lowStock} caption={t('lowStockHint')} />
        <FigureLink to="/products" label={t('totalProducts')} value={totalProducts} caption={t('totalProductsHint')} />
      </div>
    </div>
  )
}

export function DashboardPage() {
  const { t } = useTranslation(['dashboard', 'common'])
  const dashboardQuery = useDashboardQuery()

  if (dashboardQuery.isLoading) {
    return <LoadingState label={t('loadingData', { ns: 'common' })} variant="dashboard" />
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return <ErrorState description="The dashboard could not be loaded right now." onRetry={() => void dashboardQuery.refetch()} />
  }

  const dashboard = dashboardQuery.data

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button asChild variant="outline">
            <Link to="/master-catalog">
              {t('browseMasterCatalog')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />

      <NoticeBanners />

      <SetupCard />

      <ShopStatusPanel />

      <TodayCards totalProducts={dashboard.totalProducts} lowStock={dashboard.lowStockItemsTotal} />

      <WantedCard />

      <div className="grid gap-6 xl:grid-cols-3">
        <SectionCard title={t('lowStockPreview')} description={t('lowStockPreviewDescription')}>
          {dashboard.lowStockItems.length ? (
            <div className="space-y-3">
              {dashboard.lowStockItems.map((row) => (
                <div key={row.id} className="rounded-md border border-amber-100 bg-amber-50/80 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">{getDisplayName(row.product)}</p>
                      <p className="text-sm text-slate-500">{getDisplayName(row.variant)} · {row.branch.name}</p>
                    </div>
                    <StatusBadge value="LOW_STOCK" />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-600">
                    <span>{t('onHand')}: <QuantityText value={row.onHand} /></span>
                    <span>{t('available')}: <QuantityText value={row.available} /></span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title={t('noLowStockTitle')} description={t('noLowStockDescription')} />
          )}
        </SectionCard>

        <SectionCard title={t('recentMovements')} description={t('recentMovementsDescription')}>
          {dashboard.recentMovements.length ? (
            <div className="space-y-3">
              {dashboard.recentMovements.map((entry) => (
                <div key={entry.id} className="rounded-md border border-slate-200 bg-slate-50/80 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">{getDisplayName(entry.product)}</p>
                      <p className="text-sm text-slate-500">{entry.branch.name} · {formatDateTime(entry.createdAt)}</p>
                    </div>
                    <StatusBadge value={entry.movementType} />
                  </div>
                  <p className="mt-3 text-sm text-slate-600">
                    {t('quantityLabel')}: <QuantityText value={entry.quantityDelta} /> · <MovementReference id={entry.referenceId} type={entry.referenceType} />
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title={t('noRecentMovementsTitle')} description={t('noRecentMovementsDescription')} />
          )}
        </SectionCard>

        <SectionCard title={t('recentOrders')} description={t('recentOrdersDescription')}>
          {dashboard.recentOrders.length ? (
            <div className="space-y-3">
              {dashboard.recentOrders.map((order) => (
                <Link key={order.id} to={`/sales-orders/${order.id}`} className="block rounded-md border border-slate-200 bg-slate-50/80 p-4 transition hover:border-slate-300 hover:bg-white">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900">{order.orderNumber}</p>
                      <p className="text-sm text-slate-500">{order.branch.name} · {formatDateTime(order.createdAt)}</p>
                    </div>
                    <StatusBadge value={order.status} />
                  </div>
                  <p className="mt-3 text-sm text-slate-600">
                    {t('paymentLabel')}: {getPaymentStatusLabel(t, order.paymentStatus)} · {t('total', { ns: 'common' })}: <CurrencyText value={order.total} />
                  </p>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState title={t('noRecentOrdersTitle')} description={t('noRecentOrdersDescription')} />
          )}
        </SectionCard>
      </div>

      <SectionCard title={t('importedItems')} description={t('importedDescription')}>
        {dashboard.importedMasterProducts.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {dashboard.importedMasterProducts.slice(0, 8).map((product) => (
              <Card key={product.id} className="border-dashed">
                <CardContent className="p-4">
                  <p className="font-medium text-slate-900">{getDisplayName(product)}</p>
                  <p className="mt-1 text-sm text-slate-500">{product.masterCatalogItem?.canonicalName ?? t('importedFallback')}</p>
                  <div className="mt-3">
                    <StatusBadge value={product.sourceType} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState title={t('noImportedTitle')} description={t('noImportedDescription')} />
        )}
      </SectionCard>
    </div>
  )
}
