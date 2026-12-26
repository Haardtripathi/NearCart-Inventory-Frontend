import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'

import {
  useAssignSalesOrderDriverMutation,
  useCancelSalesOrderMutation,
  useConfirmSalesOrderMutation,
  useDeliverSalesOrderMutation,
  useDispatchSalesOrderMutation,
  useReplaceSalesOrderDriverMutation,
  useMarkSalesOrderReadyMutation,
  useProposePartialSalesOrderMutation,
  useRejectSalesOrderMutation,
  useSalesOrderQuery,
  useTakeOffItemsMutation,
} from '@/features/sales-orders/sales-orders.api'
import { useOwnDriverPickerQuery, useVerifiedDriversQuery } from '@/features/drivers/drivers.api'
import { PhotoItemsPanel } from '@/features/sales-orders/PhotoItems'
import { PartialFulfilmentDialog, PartialFulfilmentSummary } from '@/features/sales-orders/PartialFulfilment'
import { COMBINED_DELIVERY_NOTE, dispatchHoldText, useNow } from '@/features/sales-orders/delivery-batching'
import { useOpenGoodsPaymentsQuery } from '@/features/goods-payments/goods-payments.api'
import { customerPaymentLabel, giveBackNote, moneyOfOrder, rupees } from '@/features/goods-payments/goods-payments.logic'
import { GoodsPaymentCard } from '@/features/goods-payments/GoodsPaymentCard'
import { DeliveryChips } from '@/features/sales-orders/DeliveryChips'
import { driverStatusText } from '@/features/sales-orders/driver-status'
import { atText, laterText } from '@/features/sales-orders/delivery-window'
import { useBlockCustomerMutation, useUnblockCustomerMutation } from '@/features/customers/blocked-customers.api'
import { historyText } from '@/features/customers/customer-history'
import { bagNumber, deliveredFacts, packingDelay, roadNote } from '@/features/sales-orders/order-road'
import { MoreTimeDialog } from '@/features/sales-orders/MoreTimeDialog'
import { CurrencyText, QuantityText } from '@/components/inventory/selectors'
import { ConfirmDialog, DataTable, DetailGrid, DetailItem, EmptyState, ErrorState, InlineNotice, LoadingState, PageHeader, SectionCard, StatusBadge } from '@/components/common'
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, OptionSelect } from '@/components/ui'
import { usePermissions } from '@/hooks/usePermissions'
import { formatDateTime, formatNumber, parseApiError, failed } from '@/lib/utils'
import type { SalesOrder, SalesOrderItem } from '@/types/inventory'
import { OrderChats } from '@/features/chat/OrderChats'

/** The stock count says the branch can't supply all of this item. */
const isShort = (item: SalesOrderItem) => item.stockLeft != null && item.stockLeft < Number(item.quantity)

export function SalesOrderDetailPage() {
  const { t } = useTranslation('orders')
  const { t: tMoney } = useTranslation('goodsPayments')
  const openMoney = useOpenGoodsPaymentsQuery().data?.items
  const [cancelOpen, setCancelOpen] = useState(false)
  const [moreTimeOpen, setMoreTimeOpen] = useState(false)
  const { id } = useParams()
  const permissions = usePermissions()
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [selectedDriverId, setSelectedDriverId] = useState('')
  const [partialOpen, setPartialOpen] = useState(false)
  // Mark-ready dispatch choice for app orders (Partner app's DriverDispatchSheet).
  const [readyOpen, setReadyOpen] = useState(false)
  /** Set when the driver dialog is replacing the current driver, not marking the order ready. */
  const [replacing, setReplacing] = useState<SalesOrder['driverReplacement']>(null)
  const [replacementReason, setReplacementReason] = useState('')
  const [readyMode, setReadyMode] = useState<'NEARCART' | 'OWN_DRIVER'>('NEARCART')
  const [readyDriverId, setReadyDriverId] = useState('')
  const [blockOpen, setBlockOpen] = useState(false)
  const blockMutation = useBlockCustomerMutation(id ?? '')
  const unblockMutation = useUnblockCustomerMutation()
  const queryClient = useQueryClient()
  const proposeMutation = useProposePartialSalesOrderMutation()
  const takeOffMutation = useTakeOffItemsMutation()
  const orderQuery = useSalesOrderQuery(id)
  const confirmMutation = useConfirmSalesOrderMutation()
  const rejectMutation = useRejectSalesOrderMutation()
  const cancelMutation = useCancelSalesOrderMutation()
  const deliverMutation = useDeliverSalesOrderMutation()
  const markReadyMutation = useMarkSalesOrderReadyMutation()
  const assignDriverMutation = useAssignSalesOrderDriverMutation()
  // Only needed once the order is READY and doesn't already have a driver — avoid firing this on
  // every order-detail view (DRAFT/CONFIRMED/DELIVERED orders never render the assign-driver UI).
  // Delivery batching: a combinedDelivery order can only go with NearCart's driver, and a held
  // order is waiting on purpose to share a trip — neither gets the manual assign-driver picker.
  const holdNow = useNow(30_000, Boolean(orderQuery.data?.dispatchHold || orderQuery.data?.deliveryDelay || orderQuery.data?.driverCalledAt))
  const holdText = orderQuery.data ? dispatchHoldText(orderQuery.data, holdNow) : null
  const later = orderQuery.data ? laterText(orderQuery.data, holdNow) : null
  /** Packed long before the hour the customer chose: only who delivers is settled now. */
  const calledAt = orderQuery.data?.driverCalledAt && Date.parse(orderQuery.data.driverCalledAt) > holdNow ? atText(orderQuery.data.driverCalledAt) : null
  const driverStatus = orderQuery.data ? driverStatusText(orderQuery.data) : null
  const road = orderQuery.data ? roadNote(orderQuery.data, holdNow) : null
  const facts = orderQuery.data ? deliveredFacts(orderQuery.data) : { paid: null, far: null }
  const assignLocked = orderQuery.data?.combinedDelivery === true || Boolean(holdText) || Boolean(later)
  const dispatchMutation = useDispatchSalesOrderMutation()
  const replaceDriverMutation = useReplaceSalesOrderDriverMutation()
  const ownDriversQuery = useOwnDriverPickerQuery(orderQuery.data?.branchId, readyOpen && readyMode === 'OWN_DRIVER' && !calledAt)
  const verifiedDriversQuery = useVerifiedDriversQuery(
    permissions.canManageSalesOrderLifecycle && orderQuery.data?.status === 'READY' && !orderQuery.data.assignedDriver && !assignLocked,
    { branchId: orderQuery.data?.branchId, shopOnly: orderQuery.data?.driverDispatchMode === 'OWN_DRIVER' },
  )

  if (orderQuery.isLoading) {
    return <LoadingState label="Loading sales order..." variant="detail" />
  }

  if (failed(orderQuery)) {
    return <ErrorState description="Sales order details could not be loaded right now." onRetry={() => void orderQuery.refetch()} />
  }

  if (!orderQuery.data) {
    return <EmptyState title="Sales order not found" />
  }

  const order = orderQuery.data
  const shortItems = order?.items.filter(isShort) ?? []
  // A revised order is out with the customer: the backend refuses Confirm until they answer.
  const partialState = order.partialFulfilment?.state ?? null
  const awaitingCustomer = order.status === 'PENDING' && partialState === 'AWAITING_CUSTOMER'
  // Photo items must be priced and answered before the order can be confirmed or revised.
  const addingItems = order.status === 'PENDING' && Boolean(order.addingItems)
  const money = moneyOfOrder(order, openMoney)
  const customerPays = customerPaymentLabel(tMoney, order)
  // The driver already paid: cancelling or changing the driver means giving that back.
  const giveBack = giveBackNote(tMoney, order)
  const cancelOrder = async () => {
    try {
      await cancelMutation.mutateAsync(order.id)
      toast.success('Order cancelled')
      setCancelOpen(false)
    } catch (error) {
      toast.error(parseApiError(error).message || 'Could not cancel order')
    }
  }
  const history = historyText(order.customerHistory)
  const unwanted = (driverId: string) => (order.unwantedDriverIds?.includes(driverId) ? ' · the customer asked for someone else' : '')
  const offersSomething = Boolean(order.partialFulfilment?.replacements?.length)
  const takesOffer = Boolean(order.partialFulfilment?.replacements?.some((item) => item.accepted))
  const running = !['DELIVERED', 'CANCELLED', 'REJECTED', 'RETURNED'].includes(order.status)
  const changeBlock = async (change: () => Promise<unknown>, done: string) => {
    try {
      await change()
      toast.success(done)
      setBlockOpen(false)
    } catch (error) {
      toast.error(parseApiError(error).message)
    }
  }
  const packing = packingDelay(order)
  const photoItemsOpen = Boolean(order.photoItems) && order.photoItems?.state !== 'ANSWERED'

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title={`Order ${order.orderNumber}`}
        description={`Created ${formatDateTime(order.createdAt)} · Branch ${order.branch.name}`}
        actions={
          <div className="flex flex-wrap gap-2">
            {permissions.canManageSalesOrderLifecycle && (order.status === 'DRAFT' || order.status === 'PENDING') ? (
              <>
                {awaitingCustomer || photoItemsOpen || addingItems ? null : (
                <Button loading={confirmMutation.isPending} loadingText="Confirming..." onClick={async () => {
                  try {
                    await confirmMutation.mutateAsync(order.id)
                    toast.success('Order confirmed')
                  } catch (error) {
                    // Confirm commonly fails for a specific, actionable reason (e.g. insufficient
                    // stock) - surface the backend's real message instead of a generic one that
                    // leaves staff with no idea what to fix (see parseApiError usage pattern
                    // already established elsewhere in this app, e.g. LoginPage/ProductFormPage).
                    toast.error(parseApiError(error).message || 'Could not confirm order')
                  }
                }}>
                  {partialState === 'CUSTOMER_ACCEPTED' ? 'Confirm revised order' : 'Confirm'}
                </Button>
                )}
                <Button variant="destructive" onClick={() => setRejectOpen(true)}>
                  Reject
                </Button>
              </>
            ) : null}
            {/* Only a NearCart customer can answer a revised order — a counter sale has nobody to ask. */}
            {permissions.canManageSalesOrderLifecycle && order.source === 'APP' && order.status === 'PENDING' && !partialState && !photoItemsOpen && !addingItems && order.items.length > 0 ? (
              <Button variant="outline" onClick={() => setPartialOpen(true)}>
                Some items unavailable
              </Button>
            ) : null}
            {/* After accepting, up to pickup, until the driver has paid for it. Whoever packs may do it. */}
            {order.takenOff !== undefined && (order.status === 'CONFIRMED' || order.status === 'READY') && !['PAID', 'RECEIVED'].includes(order.goodsPayment?.status ?? '') && order.items.length > 0 ? (
              <Button variant="outline" onClick={() => setPartialOpen(true)}>
                Something is missing
              </Button>
            ) : null}
            {/* Whoever packs may ask. An order for a chosen hour has its own time. */}
            {order.source === 'APP' && order.status === 'CONFIRMED' && !order.deliverFrom && (packing?.times ?? 0) < 2 ? (
              <Button variant="outline" onClick={() => setMoreTimeOpen(true)}>
                {packing ? 'Need even more time' : 'Need more time'}
              </Button>
            ) : null}
            {permissions.canManageSalesOrderLifecycle && order.status === 'CONFIRMED' ? (
              <Button loading={markReadyMutation.isPending && !readyOpen} loadingText="Marking ready..." onClick={async () => {
                // App orders go out with a driver, so staff choose who delivers — except a combined
                // basket, which only NearCart's driver can carry (the backend refuses OWN_DRIVER).
                // Counter sales keep the one-click mark-ready.
                if (order.source === 'APP' && !order.combinedDelivery) {
                  setReadyMode('NEARCART')
                  setReadyDriverId('')
                  setReplacing(null)
                  setReadyOpen(true)
                  return
                }
                try {
                  await markReadyMutation.mutateAsync(order.source === 'APP' ? { id: order.id, dispatchMode: 'NEARCART' } : { id: order.id })
                  toast.success(order.combinedDelivery ? "Order ready — NearCart's driver collects it with the customer's other order" : 'Order marked ready')
                } catch (error) {
                  toast.error(parseApiError(error).message || 'Could not mark order ready')
                }
              }}>
                Mark ready
              </Button>
            ) : null}
            {/* A new order is rejected, not cancelled: two red buttons for one thing only confused. */}
            {permissions.canManageSalesOrderLifecycle && order.status !== 'PENDING' && order.status !== 'DRAFT' && order.status !== 'CANCELLED' && order.status !== 'REJECTED' && order.status !== 'DELIVERED' && order.status !== 'RETURNED' ? (
              <Button variant="destructive" loading={cancelMutation.isPending} loadingText="Cancelling..." onClick={() => (giveBack ? setCancelOpen(true) : void cancelOrder())}>
                Cancel
              </Button>
            ) : null}
            {/* Counter sales (walk-in/phone/WhatsApp) are handed over at the shop — without this they could
                only be marked ready and then sat in READY forever on the web (mobile already allowed it). */}
            {permissions.canManageSalesOrderLifecycle &&
            (order.status === 'OUT_FOR_DELIVERY' || (order.source !== 'APP' && (order.status === 'CONFIRMED' || order.status === 'READY'))) ? (
              <Button loading={deliverMutation.isPending} loadingText="Delivering..." onClick={async () => {
                try {
                  await deliverMutation.mutateAsync(order.id)
                  toast.success('Order delivered')
                } catch (error) {
                  toast.error(parseApiError(error).message || 'Could not deliver order')
                }
              }}>
                Deliver
              </Button>
            ) : null}
          </div>
        }
      />
      {addingItems ? (
        <InlineNotice tone="warning">
          The customer is adding more items. Please wait: you can confirm as soon as they are done, in {Math.ceil(order.addingItems!.secondsLeft / 60)} min at the latest.
        </InlineNotice>
      ) : null}
      {order.addedItems?.length ? (
        <InlineNotice tone="success">
          Customer added after ordering: {order.addedItems.map((item) => `${item.quantity} × ${item.name ?? 'item'}`).join(', ')}
        </InlineNotice>
      ) : null}
      {packing ? <InlineNotice tone="warning">You asked for more time. The customer expects it packed by {packing.until}.</InlineNotice> : null}
      {order.source === 'APP' && order.status === 'CONFIRMED' ? (
        <InlineNotice>
          Write <strong>{bagNumber(order.orderNumber)}</strong> on the bag. The driver looks for this number.
        </InlineNotice>
      ) : null}
      {moreTimeOpen ? <MoreTimeDialog orderId={order.id} onClose={() => setMoreTimeOpen(false)} /> : null}
      <PhotoItemsPanel key={order.id} order={order} canPrice={permissions.canManageSalesOrderLifecycle && !addingItems} />
      {money.map((entry) => (
        <GoodsPaymentCard hasDriver={Boolean(order.assignedDriver)} key={entry.paymentId ?? 'current'} money={entry} />
      ))}
      <OrderChats orderId={order.id} />
      <SectionCard title="Order summary" description="Customer, branch, payment, and totals.">
        <DetailGrid>
          <DetailItem label="Status" value={<StatusBadge value={order.status} />} />
          {order.rejectionReason ? <DetailItem label="Reason" value={order.rejectionReason} /> : null}
          <DetailItem label="Payment" value={customerPays ? <Badge tone={customerPays.paid ? 'success' : 'warning'}>{customerPays.label}</Badge> : <StatusBadge value={order.paymentStatus} />} />
          <DetailItem
            label="Customer"
            value={order.customer?.name ?? 'Walk-in'}
            hint={history ? <span className={history.tone === 'danger' ? 'font-semibold text-rose-700' : ''}>{history.label}</span> : undefined}
          />
          <DetailItem label="Total" value={<CurrencyText value={order.total} />} />
        </DetailGrid>
        {customerPays ? <p className="mt-3 text-sm text-slate-600">{tMoney('customer.note', { amount: rupees(order.goodsPayment?.amount) })}</p> : null}
        <DeliveryChips order={order} className="mt-4" />
        {order.combinedDelivery && !['REJECTED', 'CANCELLED', 'RETURNED', 'DELIVERED'].includes(order.status) ? (
          <InlineNotice className="mt-4">{COMBINED_DELIVERY_NOTE}</InlineNotice>
        ) : null}
        {order.status === 'CONFIRMED' && later ? <InlineNotice className="mt-4">{later}. That is when we call the driver.</InlineNotice> : null}
        {order.notes ? <InlineNotice className="mt-4">{order.notes}</InlineNotice> : null}
        {order.wishes?.ifMissing === 'SEND_REST' && order.status === 'PENDING' ? (
          <InlineNotice className="mt-4">If something is missing: send the rest, no need to ask.</InlineNotice>
        ) : null}
        {order.customerHistory?.blockedId ? (
          <InlineNotice className="mt-4" tone="warning">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <strong>Blocked.</strong> This customer can't place new orders with you.
              </span>
              {permissions.canManageSalesOrderLifecycle ? (
                <Button
                  size="sm"
                  variant="outline"
                  loading={unblockMutation.isPending}
                  onClick={() => void changeBlock(() => unblockMutation.mutateAsync(order.customerHistory!.blockedId!), 'They can order again')}
                >
                  Allow again
                </Button>
              ) : null}
            </div>
          </InlineNotice>
        ) : order.customerHistory && permissions.canManageSalesOrderLifecycle ? (
          <button type="button" className="mt-4 block text-sm font-medium text-rose-700 underline-offset-4 hover:underline" onClick={() => setBlockOpen(true)}>
            Block this customer
          </button>
        ) : null}
        {awaitingCustomer ? (
          <InlineNotice className="mt-4" tone="warning">
            {offersSomething
              ? "You offered them something else. Don't pack this order until they choose."
              : "You told them you can't send everything. Don't pack this order until they approve."}{' '}
            {offersSomething && order.wishes?.ifMissing === 'SEND_REST'
              ? 'They said to send the rest if something is missing, so without an answer the rest goes out, if that is at least half of the order.'
              : "If they say no, or don't reply in time, it is cancelled."}
          </InlineNotice>
        ) : null}
        {order.status === 'PENDING' && partialState === 'CUSTOMER_ACCEPTED' ? (
          <InlineNotice className="mt-4" tone="warning">
            {takesOffer ? 'The customer takes what you offered.' : 'The customer takes the shorter order.'} Check that you still have these items, then confirm.
          </InlineNotice>
        ) : null}
        {order.partialFulfilment ? <PartialFulfilmentSummary proposal={order.partialFulfilment} className="mt-4" /> : null}
        {order.takenOff ? (
          <InlineNotice className="mt-4" tone="warning">
            <strong>Taken out while packing:</strong>{' '}
            {order.takenOff.items.map((item) => `${item.name} (${item.fromQuantity} → ${item.toQuantity})`).join(', ')}.
            {order.takenOff.amountPayable !== null ? ` The customer pays ${rupees(order.takenOff.amountPayable)} now and was told.` : ''}
            {order.takenOff.customerMayCancel ? ' They can still cancel until the driver has the order.' : ''}
          </InlineNotice>
        ) : null}
      </SectionCard>
      {(['READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED'] as string[]).includes(order.status) ? (
        <SectionCard
          title="Delivery"
          description="Driver assignment and fulfillment handoff for this order."
        >
          {road ? (
            <InlineNotice className={road.tone === 'danger' ? 'mb-4 border-rose-200 bg-rose-50 text-rose-800' : 'mb-4'} tone={road.tone === 'success' ? 'success' : 'warning'}>
              <strong>{road.title}.</strong> {road.message}
            </InlineNotice>
          ) : null}
          {facts.paid || facts.far ? (
            <p className="mb-4 text-sm text-slate-600">{[facts.paid && `${facts.paid}.`, facts.far].filter(Boolean).join(' ')}</p>
          ) : null}
          {order.assignedDriver ? (
            <DetailGrid>
              <DetailItem label="Driver" value={order.assignedDriver.fullName} />
              <DetailItem label="Phone" value={order.assignedDriver.phone} />
              <DetailItem label="Vehicle" value={order.assignedDriver.vehicleType} />
              {driverStatus ? (
                <DetailItem
                  label="Driver status"
                  value={<span className={driverStatus.tone === 'waiting' ? 'text-amber-700' : 'text-emerald-700'}>{driverStatus.text}</span>}
                />
              ) : null}
            </DetailGrid>
          ) : order.status === 'READY' && holdText ? (
            // Held on purpose so it can share a driver trip — not a "no driver" problem.
            <InlineNotice>{holdText}. NearCart sends a driver automatically.</InlineNotice>
          ) : later ? (
            <InlineNotice>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{later}.</span>
                {permissions.canManageSalesOrderLifecycle && !order.combinedDelivery ? (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={dispatchMutation.isPending}
                    onClick={async () => {
                      try {
                        await dispatchMutation.mutateAsync({ id: order.id, dispatchMode: order.driverDispatchMode === 'OWN_DRIVER' ? 'NEARCART' : 'OWN_DRIVER' })
                      } catch (error) {
                        toast.error(parseApiError(error).message)
                      }
                    }}
                  >
                    {order.driverDispatchMode === 'OWN_DRIVER' ? 'Let NearCart send a driver' : 'Send my own driver instead'}
                  </Button>
                ) : null}
              </div>
            </InlineNotice>
          ) : order.status === 'READY' && order.combinedDelivery ? (
            <div className="space-y-3">
              <InlineNotice>{COMBINED_DELIVERY_NOTE}</InlineNotice>
              {permissions.canManageSalesOrderLifecycle ? (
                <div className="flex flex-col gap-3 opacity-60 sm:flex-row sm:items-end" aria-disabled="true">
                  <div className="w-full sm:max-w-sm">
                    <p className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-slate-400">Assign driver</p>
                    <OptionSelect value="" onValueChange={() => undefined} placeholder="NearCart assigns the driver" options={[]} disabled />
                  </div>
                  <Button disabled title={COMBINED_DELIVERY_NOTE}>
                    Assign driver
                  </Button>
                </div>
              ) : null}
            </div>
          ) : order.status === 'READY' && !permissions.canManageSalesOrderLifecycle ? (
            <InlineNotice>A manager or the shop owner needs to assign a driver to this order.</InlineNotice>
          ) : order.status === 'READY' ? (
            verifiedDriversQuery.isError ? (
              <InlineNotice tone="warning">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span>Verified drivers could not be loaded right now.</span>
                  <Button size="sm" variant="outline" onClick={() => void verifiedDriversQuery.refetch()}>
                    Retry
                  </Button>
                </div>
              </InlineNotice>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="w-full sm:max-w-sm">
                  <p className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-slate-400">
                    Assign driver
                  </p>
                  <OptionSelect
                    value={selectedDriverId}
                    onValueChange={setSelectedDriverId}
                    placeholder={verifiedDriversQuery.isLoading ? 'Loading drivers...' : 'Select a verified driver'}
                    options={(verifiedDriversQuery.data ?? []).map((driver) => ({
                      value: driver.id,
                      // The backend refuses an offline or busy driver — say so before the click.
                      label: `${driver.fullName} · ${driver.phone} · ${driver.vehicleType}${
                        driver.isOnline === false ? ' · offline' : driver.isBusy ? ' · on a delivery' : ''
                      }${unwanted(driver.id)}`,
                    }))}
                    disabled={verifiedDriversQuery.isLoading}
                  />
                </div>
                <Button
                  disabled={!selectedDriverId}
                  loading={assignDriverMutation.isPending}
                  loadingText="Assigning..."
                  onClick={async () => {
                    try {
                      await assignDriverMutation.mutateAsync({ id: order.id, driverId: selectedDriverId })
                      toast.success('Driver assigned')
                      setSelectedDriverId('')
                    } catch (error) {
                      toast.error(parseApiError(error).message || 'Could not assign driver')
                    }
                  }}
                >
                  Assign driver
                </Button>
                {order.source === 'APP' ? (
                <Button
                  variant="outline"
                  loading={dispatchMutation.isPending}
                  loadingText="Finding a driver..."
                  onClick={async () => {
                    try {
                      const updated = await dispatchMutation.mutateAsync({ id: order.id })
                      toast.success(updated.assignedDriverId ? 'Driver assigned' : "Looking for a driver — the next free one will be assigned")
                    } catch (error) {
                      toast.error(parseApiError(error).message || 'Could not find a driver')
                    }
                  }}
                >
                  Let NearCart choose
                </Button>
                ) : null}
              </div>
            )
          ) : (
            <InlineNotice>No driver has been assigned to this order.</InlineNotice>
          )}
          {!order.assignedDriver &&
          order.status === 'READY' &&
          !assignLocked &&
          permissions.canManageSalesOrderLifecycle &&
          !verifiedDriversQuery.isLoading &&
          !verifiedDriversQuery.isError &&
          (verifiedDriversQuery.data ?? []).length === 0 ? (
            <InlineNotice className="mt-4" tone="warning">
              No verified drivers are available yet. Verify a driver from the Drivers page before assigning.
            </InlineNotice>
          ) : null}
          {permissions.canManageSalesOrderLifecycle && order.driverReplacement ? (
            <Button
              className="mt-4"
              variant="outline"
              onClick={() => {
                setReadyMode('NEARCART')
                setReadyDriverId('')
                setReplacing(order.driverReplacement ?? null)
                setReplacementReason('')
                setReadyOpen(true)
              }}
            >
              Change driver
            </Button>
          ) : null}
          {order.pickupPackageProof ? (
            <p className="mt-3 text-sm text-slate-600">Packages collected: {order.pickupPackageProof.packageCount}</p>
          ) : null}
          {order.pickupPhotoUrl || order.deliveryProofPhotoUrl ? (
            <div className="mt-4 flex flex-wrap gap-4">
              {([
                ['Pickup photo', order.pickupPhotoUrls ?? [order.pickupPhotoUrl], order.pickupPhotoAt],
                ['Delivery photo', order.deliveryProofPhotoUrls ?? [order.deliveryProofPhotoUrl], order.deliveryProofPhotoAt],
              ] as const).flatMap(([title, urls, at]) =>
                urls.map((url, index) =>
                  url ? (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="block w-48">
                      <img src={url} alt={title} className="h-36 w-48 rounded-lg border border-slate-200 object-cover" />
                      <span className="mt-1 block text-xs text-slate-500">
                        {title}{urls.length > 1 ? ` ${index + 1} of ${urls.length}` : ''}{at ? ` · ${formatDateTime(at)}` : ''}
                        {title === 'Pickup photo' && order.pickupPackageProof?.packages.some(({ photoIndexes }) => photoIndexes.includes(index))
                          ? ` · Packages ${order.pickupPackageProof.packages.filter(({ photoIndexes }) => photoIndexes.includes(index)).map(({ number }) => number).join(', ')}`
                          : ''}
                      </span>
                    </a>
                  ) : null,
                ),
              )}
            </div>
          ) : null}
        </SectionCard>
      ) : null}
      <SectionCard title="Order items" description="What the customer asked for.">
        {shortItems.length > 0 ? (
          <InlineNotice tone="warning" className="mb-4">
            {shortItems.length === 1 ? 'Not enough stock for 1 item.' : `Not enough stock for ${shortItems.length} items.`}{' '}
            {order.source === 'APP' && order.status === 'PENDING' ? 'Use “Some items unavailable” to offer what you have. ' : ''}
            Is it on your shelf after all?{' '}
            <Link className="font-semibold underline underline-offset-4" to={`/inventory/balances?search=${encodeURIComponent(shortItems[0].product?.name ?? shortItems[0].productNameSnapshot ?? '')}`}>
              Correct the stock
            </Link>{' '}
            first.
          </InlineNotice>
        ) : null}
        <div className="rows-animate-in">
          <DataTable
            columns={[
              { key: 'product', header: 'Product', render: (item) => item.productNameSnapshot ?? item.product?.name ?? '—' },
              { key: 'variant', header: 'Variant', render: (item) => item.variantNameSnapshot ?? item.variant?.name ?? '—' },
              { key: 'sku', header: 'SKU', render: (item) => item.skuSnapshot ?? item.variant?.sku ?? '—' },
              {
                key: 'quantity',
                header: 'Quantity',
                render: (item) => (
                  <div>
                    <QuantityText value={item.quantity} />
                    {isShort(item) ? <p className="text-xs font-semibold text-amber-700">{item.stockLeft ? `Only ${formatNumber(item.stockLeft)} left` : 'None left'}</p> : null}
                  </div>
                ),
              },
              { key: 'unitPrice', header: 'Unit price', render: (item) => <CurrencyText value={item.unitPrice} /> },
              { key: 'lineTotal', header: 'Line total', render: (item) => <CurrencyText value={item.lineTotal} /> },
            ]}
            items={order.items}
            empty={<EmptyState title={order.photoItems ? 'Only photo items on this order' : 'No order items'} />}
            rowKey={(item, index) => item.id ?? index}
          />
        </div>
      </SectionCard>

      {partialOpen ? (
      <PartialFulfilmentDialog
        order={order}
        open={partialOpen}
        onOpenChange={setPartialOpen}
        loading={proposeMutation.isPending || takeOffMutation.isPending}
        onTakeOff={async (items, soldOut) => {
          try {
            await takeOffMutation.mutateAsync({ id: order.id, items, soldOut })
            toast.success(order.source === 'APP' ? 'Taken out. We told the customer' : 'Taken out of the order')
            setPartialOpen(false)
          } catch (error) {
            toast.error(parseApiError(error).message || 'Could not change this order')
          }
        }}
        onRejectInstead={() => {
          setPartialOpen(false)
          setRejectOpen(true)
        }}
        onSubmit={async (payload, agreedAlready) => {
          try {
            await proposeMutation.mutateAsync({ id: order.id, ...payload })
            toast.success(agreedAlready ? 'The customer already agreed. You can pack the rest' : 'Sent to the customer for approval')
            // The yes comes back by itself within a moment.
            if (agreedAlready) setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['sales-orders'] }), 2500)
            setPartialOpen(false)
          } catch (error) {
            toast.error(parseApiError(error).message || 'Could not send this to the customer')
          }
        }}
      />
      ) : null}

      <Dialog open={readyOpen} onOpenChange={setReadyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{replacing ? 'Change driver' : 'Mark ready — who delivers?'}</DialogTitle>
            <DialogDescription>
              {replacing ? 'Only if the order is still at your shop: the current driver will be told not to come. ' : ''}
              {replacing?.poolOnly
                ? 'They collect several orders on this trip, so all of them go to the next free driver NearCart finds.'
                : "NearCart sends the nearest free driver (your own drivers included), or pick one of this branch's own drivers."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {replacing && giveBack ? <InlineNotice tone="warning">{giveBack}</InlineNotice> : null}
            {replacing ? (
              <label className="block space-y-1">
                <span className="text-sm font-medium">Reason for changing driver</span>
                <textarea
                  className="w-full rounded-lg border border-slate-200 p-2 text-sm"
                  value={replacementReason}
                  onChange={(event) => setReplacementReason(event.target.value)}
                  maxLength={240}
                  rows={2}
                  required
                />
              </label>
            ) : null}
            {([
              ['NEARCART', 'NearCart driver', calledAt ? `We call the nearest free driver ${calledAt}.` : 'The nearest free driver is assigned automatically.'],
              ['OWN_DRIVER', 'My own driver', calledAt ? `We remind you ${calledAt} to pick one.` : "Pick one of this branch's drivers. If they decline, you'll be asked to choose again."],
            ] as const).filter(([value]) => value === 'NEARCART' || !replacing?.poolOnly).map(([value, title, subtitle]) => (
              <label
                key={value}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${readyMode === value ? 'border-primary bg-primary/5' : 'border-slate-200'}`}
              >
                <input
                  type="radio"
                  name="dispatch-mode"
                  className="mt-1"
                  checked={readyMode === value}
                  onChange={() => {
                    setReadyMode(value)
                    setReadyDriverId('')
                  }}
                />
                <span>
                  <span className="block font-medium text-slate-900">{title}</span>
                  <span className="block text-xs text-slate-500">{subtitle}</span>
                </span>
              </label>
            ))}
            {readyMode === 'OWN_DRIVER' && !calledAt ? (
              ownDriversQuery.isError ? (
                <InlineNotice tone="warning">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>Your drivers could not be loaded right now.</span>
                    <Button size="sm" variant="outline" onClick={() => void ownDriversQuery.refetch()}>
                      Retry
                    </Button>
                  </div>
                </InlineNotice>
              ) : !ownDriversQuery.isLoading && (ownDriversQuery.data ?? []).length === 0 ? (
                <InlineNotice tone="warning">This branch has no drivers of its own yet. Add one from the Shop drivers page.</InlineNotice>
              ) : (
                <OptionSelect
                  value={readyDriverId}
                  onValueChange={setReadyDriverId}
                  placeholder={ownDriversQuery.isLoading ? 'Loading drivers...' : 'Select one of your drivers'}
                  disabled={ownDriversQuery.isLoading}
                  // Only an online, free driver can take it — the backend refuses the rest.
                  options={(ownDriversQuery.data ?? [])
                    .filter((driver) => driver.isOnline === true && !driver.isBusy)
                    .map((driver) => ({ value: driver.id, label: `${driver.fullName} · ${driver.phone} · ${driver.vehicleType}${unwanted(driver.id)}` }))}
                />
              )
            ) : null}
            {readyMode === 'OWN_DRIVER' && !calledAt && (ownDriversQuery.data ?? []).some((driver) => driver.isOnline !== true || driver.isBusy) ? (
              <p className="text-xs text-slate-500">
                Not available now:{' '}
                {(ownDriversQuery.data ?? [])
                  .filter((driver) => driver.isOnline !== true || driver.isBusy)
                  .map((driver) => `${driver.fullName} (${driver.isBusy ? 'on a delivery' : 'offline'})`)
                  .join(', ')}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReadyOpen(false)}>Cancel</Button>
              <Button
                disabled={Boolean(replacing && !replacementReason.trim()) || (readyMode === 'OWN_DRIVER' && !calledAt && !readyDriverId)}
                loading={markReadyMutation.isPending || replaceDriverMutation.isPending}
                loadingText={replacing ? 'Changing driver...' : 'Marking ready...'}
                onClick={async () => {
                  try {
                    const choice = {
                      id: order.id,
                      dispatchMode: readyMode,
                      ...(readyMode === 'OWN_DRIVER' && readyDriverId ? { driverId: readyDriverId } : {}),
                    }
                    const updated = replacing
                      ? await replaceDriverMutation.mutateAsync({ ...choice, ...replacing, reason: replacementReason.trim() })
                      : await markReadyMutation.mutateAsync(choice)
                    const done = replacing ? 'Driver removed' : 'Order ready'
                    toast.success(
                      calledAt && !replacing
                        ? `${done}. ${readyMode === 'OWN_DRIVER' ? `We remind you ${calledAt}` : `We call a driver ${calledAt}`}`
                        : readyMode === 'OWN_DRIVER'
                        ? updated.assignedDriverId
                          ? `${done} — sent to your driver`
                          : `${done} — your driver couldn't take it, pick another`
                        : `${done} — ${updated.assignedDriverId ? 'sent to another driver' : 'finding a driver'}`,
                    )
                    setReadyOpen(false)
                  } catch (error) {
                    toast.error(parseApiError(error).message || (replacing ? 'Could not change the driver' : 'Could not mark order ready'))
                    // Usually a driver's state changed under us — show the current picture.
                    if (readyMode === 'OWN_DRIVER') {
                      setReadyDriverId('')
                      void ownDriversQuery.refetch()
                    }
                  }
                }}
              >
                {replacing ? 'Change driver' : 'Mark ready'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this order?"
        description={giveBack ?? undefined}
        confirmLabel="Yes, cancel the order"
        destructive
        loading={cancelMutation.isPending}
        onConfirm={() => void cancelOrder()}
      />

      <ConfirmDialog
        open={blockOpen}
        onOpenChange={setBlockOpen}
        title={`Block ${order.customer?.name ?? 'this customer'}?`}
        description={`They can't place new orders with your shop. ${running ? 'This order goes on as usual. ' : ''}You can allow them again any time under Customers.`}
        confirmLabel="Block"
        destructive
        loading={blockMutation.isPending}
        onConfirm={() => void changeBlock(() => blockMutation.mutateAsync(), 'Customer blocked')}
      />

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Reject sales order</DialogTitle>
            <DialogDescription>Provide a reason for rejecting this sales order before confirming.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} placeholder={t('rejectionReasonPlaceholder')} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
              <Button
                variant="destructive"
                disabled={!rejectReason.trim()}
                loading={rejectMutation.isPending}
                loadingText="Rejecting..."
                onClick={async () => {
                  try {
                    await rejectMutation.mutateAsync({ id: order.id, rejectionReason: rejectReason })
                    toast.success('Order rejected')
                    setRejectOpen(false)
                    setRejectReason('')
                  } catch (error) {
                    toast.error(parseApiError(error).message || 'Could not reject order')
                  }
                }}
              >
                Reject
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
