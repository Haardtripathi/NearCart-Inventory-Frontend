import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { Download, Plus } from 'lucide-react'

import { fetchAllSalesOrdersForExport, useSalesOrdersQuery } from '@/features/sales-orders/sales-orders.api'
import { dispatchHoldText, useNow } from '@/features/sales-orders/delivery-batching'
import { WaitingReportsNotice } from '@/features/order-cases/WaitingReportsNotice'
import { useOpenGoodsPaymentsQuery } from '@/features/goods-payments/goods-payments.api'
import { customerPaymentLabel, moneyOfOrder } from '@/features/goods-payments/goods-payments.logic'
import { OpenMoneyNotice } from '@/features/goods-payments/OpenMoneyNotice'
import { OrderMoneyLines } from '@/features/goods-payments/OrderMoneyLines'
import { DeliveryChips } from '@/features/sales-orders/DeliveryChips'
import { laterText } from '@/features/sales-orders/delivery-window'
import { historyText } from '@/features/customers/customer-history'
import { NoticeBanners } from '@/features/notices/NoticeBanners'
import { driverStatusText } from '@/features/sales-orders/driver-status'
import { BranchSelector, CurrencyText } from '@/components/inventory/selectors'
import { DataTable, EmptyState, ErrorState, FilterBar, LoadingState, PageHeader, PaginationControls, SearchInput, StatusBadge } from '@/components/common'
import { Badge, Button, OptionSelect } from '@/components/ui'
import { PAYMENT_STATUSES, SALES_ORDER_STATUSES, type PaymentStatus, type SalesOrderStatus } from '@/types/common'
import { formatDateTime, parseApiError, failed } from '@/lib/utils'
import { exportRowsAsCsv } from '@/lib/csv-export'
import { getPaymentStatusLabel, getSalesOrderStatusLabel } from '@/lib/labels'

export function SalesOrdersPage() {
  const { t } = useTranslation(['common', 'orders'])
  const { t: tMoney } = useTranslation('goodsPayments')
  const openMoney = useOpenGoodsPaymentsQuery().data?.items
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [branchId, setBranchId] = useState('')
  // The dashboard's figures link here with ?status=…
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<SalesOrderStatus | ''>(
    () => SALES_ORDER_STATUSES.find((value) => value === searchParams.get('status')) ?? '',
  )
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('')
  const [isExporting, setIsExporting] = useState(false)

  const filters = {
    search: search || undefined,
    branchId: branchId || undefined,
    status: status || undefined,
    paymentStatus: paymentStatus || undefined,
  }

  const ordersQuery = useSalesOrdersQuery({ page, limit: 20, ...filters })
  // Only ticks while a text that depends on the time is on screen.
  const now = useNow(30_000, (ordersQuery.data?.items ?? []).some((order) => order.dispatchHold || order.driverCalledAt))

  // Exports every order matching the CURRENT filters, not just the 20-row page on screen — a shop
  // owner reconciling a day's/month's sales wants the whole filtered set in one file, not a manual
  // page-by-page copy. Re-fetches directly (bypassing the paginated on-screen query/cache) since
  // this needs every page, not just the one currently rendered.
  async function handleExport() {
    setIsExporting(true)
    try {
      const orders = await fetchAllSalesOrdersForExport(filters)
      if (orders.length === 0) {
        toast.error('No sales orders match the current filters.')
        return
      }
      exportRowsAsCsv(`sales-orders-${new Date().toISOString().slice(0, 10)}.csv`, orders, [
        { header: 'Order number', accessor: (order) => order.orderNumber },
        { header: 'Date', accessor: (order) => formatDateTime(order.createdAt) },
        { header: 'Customer', accessor: (order) => order.customer?.name ?? 'Walk-in' },
        { header: 'Branch', accessor: (order) => order.branch.name },
        { header: 'Source', accessor: (order) => order.source },
        { header: 'Status', accessor: (order) => order.status },
        { header: 'Payment status', accessor: (order) => order.paymentStatus },
        { header: 'Subtotal', accessor: (order) => order.subtotal },
        { header: 'Tax', accessor: (order) => order.taxTotal },
        { header: 'Discount', accessor: (order) => order.discountTotal },
        { header: 'Total', accessor: (order) => order.total },
        { header: 'Items', accessor: (order) => order.items.length },
      ])
      toast.success(`Exported ${orders.length} order${orders.length === 1 ? '' : 's'}.`)
    } catch (error) {
      toast.error(parseApiError(error).message || 'Could not export sales orders.')
    } finally {
      setIsExporting(false)
    }
  }

  if (ordersQuery.isLoading) {
    return <LoadingState label="Loading sales orders..." variant="list" />
  }

  if (failed(ordersQuery)) {
    return <ErrorState description="Sales orders could not be loaded right now." onRetry={() => void ordersQuery.refetch()} />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title="Sales orders"
        description="Confirm new orders, pack them and follow the delivery."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => void handleExport()} disabled={isExporting}>
              <Download className="h-4 w-4" />
              {isExporting ? 'Exporting…' : 'Export CSV'}
            </Button>
            <Button asChild>
              <Link to="/sales-orders/new">
                <Plus className="h-4 w-4" />
                New sales order
              </Link>
            </Button>
          </div>
        }
      />
      <NoticeBanners />
      <WaitingReportsNotice />
      <OpenMoneyNotice />
      <FilterBar className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SearchInput value={search} onChange={(event) => {
          setPage(1)
          setSearch(event.target.value)
        }} placeholder={t('searchOrdersPlaceholder', { ns: 'common' })} />
        <BranchSelector includeAll value={branchId} onChange={(value) => {
          setPage(1)
          setBranchId(value)
        }} />
        <OptionSelect
          value={status}
          onValueChange={(value) => {
            setPage(1)
            setStatus(value as SalesOrderStatus | '')
          }}
          emptyLabel={t('allStatuses', { ns: 'common' })}
          options={SALES_ORDER_STATUSES.map((item) => ({ value: item, label: getSalesOrderStatusLabel(t, item) }))}
        />
        <OptionSelect
          value={paymentStatus}
          onValueChange={(value) => {
            setPage(1)
            setPaymentStatus(value as PaymentStatus | '')
          }}
          emptyLabel={t('allPaymentStatuses', { ns: 'common' })}
          options={PAYMENT_STATUSES.map((item) => ({ value: item, label: getPaymentStatusLabel(t, item) }))}
        />
      </FilterBar>
      <div className="rows-animate-in">
        <DataTable
          columns={[
            {
              key: 'order',
              header: 'Order number',
              render: (order) => (
                <div className="flex flex-col items-start gap-1">
                  <Link className="font-medium text-slate-900 hover:text-primary" to={`/sales-orders/${order.id}`}>{order.orderNumber}</Link>
                  {order.unreadMessages ? (
                    <span className="ml-2 whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                      {order.unreadMessages} new message{order.unreadMessages === 1 ? '' : 's'}
                    </span>
                  ) : null}
                  <DeliveryChips order={order} />
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Customer',
              render: (order) => {
                const history = historyText(order.customerHistory)
                return (
                  <div>
                    {order.customer?.name ?? 'Walk-in'}
                    {history ? <p className={`text-xs ${history.tone === 'danger' ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{history.label}</p> : null}
                  </div>
                )
              },
            },
            { key: 'branch', header: 'Branch', render: (order) => order.branch.name },
            { key: 'source', header: 'Source', render: (order) => order.source },
            {
              key: 'status',
              header: 'Status',
              render: (order) => {
                const hold = dispatchHoldText(order, now) ?? laterText(order, now)
                const driver = driverStatusText(order)
                return (
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge value={order.status} />
                    {hold ? <span className="max-w-[16rem] text-xs leading-5 text-slate-500">{hold}</span> : null}
                    {driver ? (
                      <span className={`max-w-[16rem] text-xs leading-5 ${driver.tone === 'waiting' ? 'text-amber-700' : 'text-slate-500'}`}>
                        {driver.text}
                      </span>
                    ) : null}
                  </div>
                )
              },
            },
            {
              key: 'payment',
              header: 'Payment',
              render: (order) => {
                const customer = customerPaymentLabel(tMoney, order)
                return (
                  <div className="flex flex-col items-start gap-1.5">
                    {customer ? <Badge tone={customer.paid ? 'success' : 'warning'}>{customer.label}</Badge> : <StatusBadge value={order.paymentStatus} />}
                    <OrderMoneyLines money={moneyOfOrder(order, openMoney)} />
                  </div>
                )
              },
            },
            { key: 'total', header: 'Total', render: (order) => <CurrencyText value={order.total} /> },
            { key: 'createdAt', header: 'Created', render: (order) => formatDateTime(order.createdAt) },
          ]}
          items={ordersQuery.data?.items ?? []}
          empty={<EmptyState title="No sales orders yet" description="Create an order to reserve and move stock through fulfillment." />}
          rowKey={(order) => order.id}
        />
      </div>
      <PaginationControls pagination={ordersQuery.data?.pagination} onPageChange={setPage} />
    </div>
  )
}
