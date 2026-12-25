import { useState } from 'react'
import { toast } from 'react-hot-toast'
import { Link } from 'react-router-dom'

import { InlineNotice, SectionCard } from '@/components/common'
import { Badge, Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label } from '@/components/ui'
import { usePermissions } from '@/hooks/usePermissions'
import { parseApiError } from '@/lib/utils'

import { ShopCalendarDialog } from './ShopCalendarDialog'
import {
  hoursState,
  useShopSetupQuery,
  useShopStatusQuery,
  useUpdateShopScheduleMutation,
  useUpdateShopStatusMutation,
  type ShopScheduleChanges,
  type ShopStatusItem,
  type ShopTodayStatus,
} from './shop-status.api'

const DEFAULT_OPENING = '07:00'
const DEFAULT_CLOSING = '22:00'
const REASON_MAX_LENGTH = 200

/** "07:30" -> "7:30 AM". */
function formatClock(value?: string | null) {
  const match = value?.match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hours = Number(match[1])
  return `${hours % 12 === 0 ? 12 : hours % 12}:${match[2]} ${hours < 12 ? 'AM' : 'PM'}`
}

function hoursText(item: ShopStatusItem) {
  const opening = formatClock(item.openingTime)
  const closing = formatClock(item.closingTime)
  return opening && closing ? `${opening} – ${closing}` : null
}

const STATUS_BADGE: Record<ShopTodayStatus, { tone: 'success' | 'danger' | 'warning'; label: string }> = {
  OPEN: { tone: 'success', label: 'Open today' },
  CLOSED: { tone: 'danger', label: 'Closed today' },
  PENDING_CONFIRMATION: { tone: 'warning', label: 'Not opened yet' },
}

/** Which listing(s) a dialog acts on: one branch, or every listed shop (`all`). */
type Target = { kind: 'all' } | { kind: 'one'; item: ShopStatusItem }

/**
 * The daily "open for NearCart orders today" switch, as on the Partner app's Home card: NearCart
 * refuses every customer checkout until a manager confirms OPEN each day. One row per listed
 * branch with its own Open/Close action; "Open all / Close all" only when the backend allows this
 * user to switch everything at once (`canUpdateAll`). Opening asks for today's hours (customers
 * see them); closing takes an optional reason. STAFF see the state read-only.
 */
export function ShopStatusPanel() {
  const permissions = usePermissions()
  const canManage = permissions.canManageSalesOrderLifecycle
  const statusQuery = useShopStatusQuery()
  const setupQuery = useShopSetupQuery(canManage)
  // Read so that every poll renders again, even with the same data: opening hours start and end by the clock.
  void statusQuery.dataUpdatedAt
  const mutation = useUpdateShopStatusMutation()
  const schedule = useUpdateShopScheduleMutation()
  const [calendarTarget, setCalendarTarget] = useState<Target | null>(null)
  const [openTarget, setOpenTarget] = useState<Target | null>(null)
  const [closeTarget, setCloseTarget] = useState<Target | null>(null)
  const [openingTime, setOpeningTime] = useState(DEFAULT_OPENING)
  const [closingTime, setClosingTime] = useState(DEFAULT_CLOSING)
  const [reason, setReason] = useState('')

  // isPending also covers "no active organization" (query disabled).
  if (statusQuery.isPending) {
    return null
  }

  if (statusQuery.isError || !statusQuery.data) {
    return (
      <InlineNotice tone="warning">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>{parseApiError(statusQuery.error).message || "Couldn't check your NearCart status."}</span>
          <Button size="sm" variant="outline" onClick={() => void statusQuery.refetch()}>
            Retry
          </Button>
        </div>
      </InlineNotice>
    )
  }

  const { items, linked, canUpdateAll, notListedReason } = statusQuery.data

  if (!linked) {
    // The dashboard's "Get your shop ready" card already says what is missing.
    if (setupQuery.data) return null
    return (
      <InlineNotice>
        Not listed on NearCart yet.{' '}
        {notListedReason?.startsWith('Add ') ? notListedReason : "Once your shop is listed, you'll open and close it for customers from here."}
      </InlineNotice>
    )
  }

  // An org-wide listing (no branch) can only be switched by a call that covers everything shown.
  const isApproved = (item: ShopStatusItem) => (item.approvalStatus ?? 'APPROVED') === 'APPROVED'
  const canSwitch = (item: ShopStatusItem) => isApproved(item) && canManage && (item.inventoryBranchId !== null || canUpdateAll)
  const anyPending = items.some((item) => isApproved(item) && item.todayStatus === 'PENDING_CONFIRMATION')
  const targetBranchId = (target: Target) => (target.kind === 'one' ? target.item.inventoryBranchId ?? undefined : undefined)
  const targetLabel = (target: Target) => (target.kind === 'one' ? target.item.name : 'all your branches')

  const startOpen = (target: Target) => {
    const source = target.kind === 'one' ? target.item : items[0]
    setOpeningTime(source?.openingTime ?? DEFAULT_OPENING)
    setClosingTime(source?.closingTime ?? DEFAULT_CLOSING)
    setOpenTarget(target)
  }

  const startClose = (target: Target) => {
    setReason('')
    setCloseTarget(target)
  }

  const submit = async (target: Target, isOpen: boolean) => {
    try {
      await mutation.mutateAsync({
        isOpen,
        branchId: targetBranchId(target),
        ...(isOpen ? { openingTime, closingTime } : reason.trim() ? { reason: reason.trim() } : {}),
      })
      toast.success(
        !isOpen
          ? 'Closed for today'
          : hoursState({ openingTime, closingTime }) === 'BEFORE_OPENING'
            ? `You're set. Customers can order from ${formatClock(openingTime)}`
            : "You're open. Customers can order now",
      )
      setOpenTarget(null)
      setCloseTarget(null)
    } catch (error) {
      toast.error(parseApiError(error).message || (isOpen ? "Couldn't open your shop" : "Couldn't close your shop"))
    }
  }

  const saveSchedule = async (target: Target, changes: ShopScheduleChanges, done: string) => {
    try {
      await schedule.mutateAsync({ ...changes, branchId: targetBranchId(target) })
      toast.success(done)
      setCalendarTarget(null)
    } catch (error) {
      toast.error(parseApiError(error).message || "That wasn't saved")
    }
  }

  return (
    <SectionCard
      title="Open for NearCart orders today"
      description={
        anyPending
          ? "Customers can't order from a branch until a manager opens it for the day."
          : 'Your daily open/closed status on the NearCart marketplace.'
      }
      action={
        canManage && canUpdateAll && items.filter(isApproved).length > 1 ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => startOpen({ kind: 'all' })} disabled={mutation.isPending}>
              Open all
            </Button>
            <Button size="sm" variant="outline" onClick={() => startClose({ kind: 'all' })} disabled={mutation.isPending}>
              Close all
            </Button>
            <Button size="sm" variant="outline" onClick={() => setCalendarTarget({ kind: 'all' })}>
              Break and days off
            </Button>
          </div>
        ) : null
      }
    >
      <ul className="divide-y divide-slate-100">
        {items.map((item) => {
          // Opened for the day, but outside the hours: customers can't order right now.
          const outside = item.todayStatus === 'OPEN' && hoursState(item) !== 'WITHIN' ? hoursState(item) : null
          // Paused or on a break: NearCart says until when.
          const away = item.todayStatus === 'OPEN' && (item.closedKind === 'PAUSED' || item.closedKind === 'BREAK') ? item.closedKind : null
          const badge = isApproved(item)
            ? away
              ? { tone: 'warning' as const, label: item.openNote ?? '' }
              : outside
              ? { tone: 'warning' as const, label: outside === 'BEFORE_OPENING' ? `Opens at ${formatClock(item.openingTime)}` : `Closed at ${formatClock(item.closingTime)}` }
              : STATUS_BADGE[item.todayStatus]
            : item.approvalStatus === 'REJECTED'
              ? { tone: 'danger' as const, label: 'Not approved' }
              : { tone: 'warning' as const, label: 'Waiting for approval' }
          const hours = hoursText(item)
          const detail = !isApproved(item)
            ? item.approvalStatus === 'REJECTED'
              ? "Customers can't see this shop. Contact NearCart support to find out why."
              : 'Customers will see this shop once NearCart approves it.'
            : away === 'PAUSED'
              ? 'Customers see that you are busy. New orders start again by themselves.'
            : away === 'BREAK'
              ? 'Your daily break. Customers see when you open again.'
            : item.todayStatus === 'OPEN'
              ? outside === 'AFTER_CLOSING'
                ? "Today's hours are over. Change them to keep taking orders."
                : hours
                  ? `Hours ${hours}`
                  : 'Customers can order now'
              : item.todayStatus === 'CLOSED'
                ? item.todayStatusReason
                  ? `Reason: ${item.todayStatusReason}`
                  : 'Customers see this shop as closed'
                : "Customers can't order until you open it"
          return (
            <li key={item.shopId} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">{detail}</p>
                {item.detailsWaiting?.length ? (
                  <p className="mt-0.5 text-xs text-slate-500">
                    NearCart is checking your new {item.detailsWaiting.join(' and ')}. Customers see the old {item.detailsWaiting.length > 1 ? 'ones' : 'one'} until then.
                  </p>
                ) : null}
                {item.ordersWhileClosed?.length ? (
                  <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    <p className="font-medium">
                      {item.ordersWhileClosed.length === 1 ? 'One order is' : `${item.ordersWhileClosed.length} orders are`} due while you're closed
                    </p>
                    <ul className="my-1">
                      {item.ordersWhileClosed.map((order) => (
                        <li key={order.id}>
                          <Link className="underline" to={`/sales-orders/${order.id}`}>
                            #{order.orderNumber}
                          </Link>{' '}
                          · {order.when[0]?.toUpperCase()}{order.when.slice(1)}
                        </li>
                      ))}
                    </ul>
                    <p>Deliver {item.ordersWhileClosed.length === 1 ? 'it' : 'them'} anyway, or cancel so the customer knows in time.</p>
                  </div>
                ) : null}
              </div>
              {canSwitch(item) ? (
                <div className="flex flex-wrap gap-2">
                  {item.takingOrders !== undefined ? (
                    <Button size="sm" variant="ghost" onClick={() => setCalendarTarget({ kind: 'one', item })}>
                      Break and days off
                    </Button>
                  ) : null}
                  {away === 'PAUSED' ? (
                    <Button size="sm" loading={schedule.isPending} onClick={() => void saveSchedule({ kind: 'one', item }, { pauseMinutes: null }, 'Customers can order again')}>
                      Take orders again
                    </Button>
                  ) : item.takingOrders ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={schedule.isPending}
                      onClick={() => void saveSchedule({ kind: 'one', item }, { pauseMinutes: 30 }, 'No new orders for 30 minutes')}
                    >
                      Pause 30 min
                    </Button>
                  ) : null}
                  {item.todayStatus === 'OPEN' ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => startOpen({ kind: 'one', item })} disabled={mutation.isPending}>
                        Change hours
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => startClose({ kind: 'one', item })} disabled={mutation.isPending}>
                        Close today
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" onClick={() => startOpen({ kind: 'one', item })} disabled={mutation.isPending}>
                        Open today
                      </Button>
                      {item.todayStatus === 'PENDING_CONFIRMATION' ? (
                        <Button size="sm" variant="ghost" onClick={() => startClose({ kind: 'one', item })} disabled={mutation.isPending}>
                          Closed today
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {!canManage ? <p className="mt-3 text-xs text-slate-500">Only the shop owner or a manager can change this.</p> : null}

      {calendarTarget ? (
        <ShopCalendarDialog
          item={calendarTarget.kind === 'one' ? calendarTarget.item : items[0]}
          label={targetLabel(calendarTarget)}
          saving={schedule.isPending}
          onSave={(changes) => void saveSchedule(calendarTarget, changes, 'Break and days off saved')}
          onClose={() => setCalendarTarget(null)}
        />
      ) : null}

      <Dialog open={openTarget !== null} onOpenChange={(open) => (open ? null : setOpenTarget(null))}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Open {openTarget ? targetLabel(openTarget) : ''} for today</DialogTitle>
            <DialogDescription>Customers see these hours on NearCart and can order straight away.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="shop-opening-time">Opens at</Label>
              <Input id="shop-opening-time" type="time" step={1800} value={openingTime} onChange={(event) => setOpeningTime(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="shop-closing-time">Closes at</Label>
              <Input id="shop-closing-time" type="time" step={1800} value={closingTime} onChange={(event) => setClosingTime(event.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpenTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={!/^\d{2}:\d{2}$/.test(openingTime) || !/^\d{2}:\d{2}$/.test(closingTime)}
              loading={mutation.isPending}
              loadingText="Opening..."
              onClick={() => (openTarget ? void submit(openTarget, true) : undefined)}
            >
              Open for today
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={closeTarget !== null} onOpenChange={(open) => (open ? null : setCloseTarget(null))}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Close {closeTarget ? targetLabel(closeTarget) : ''} for today</DialogTitle>
            <DialogDescription>Customers won't be able to order until it's opened again.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="shop-close-reason">Reason (optional)</Label>
            <Input
              id="shop-close-reason"
              value={reason}
              maxLength={REASON_MAX_LENGTH}
              placeholder="e.g. Family function, back tomorrow"
              onChange={(event) => setReason(event.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCloseTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={mutation.isPending}
              loadingText="Closing..."
              onClick={() => (closeTarget ? void submit(closeTarget, false) : undefined)}
            >
              Close for today
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </SectionCard>
  )
}
