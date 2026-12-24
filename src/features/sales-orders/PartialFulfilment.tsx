import { useState } from 'react'

import { CurrencyText } from '@/components/inventory/selectors'
import { InlineNotice } from '@/components/common'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label } from '@/components/ui'
import { formatDateTime } from '@/lib/utils'
import type { PartialFulfilment, SalesOrder } from '@/types/inventory'

/** Same cap as the Partner app's PartialFulfilmentSheet. */
const NOTE_MAX_LENGTH = 120

const OUTCOME: Partial<Record<PartialFulfilment['state'], { tone: 'success' | 'warning'; text: string }>> = {
  ACCEPTED: { tone: 'success', text: 'The customer approved the revised order — pack only the items listed.' },
  DECLINED: { tone: 'warning', text: "The customer didn't want the order without the missing items, so it was cancelled." },
  EXPIRED: { tone: 'warning', text: "The customer never replied to the revised order, so it was cancelled automatically." },
}

const qty = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, ''))

/**
 * What the shop proposed (dropped lines, "2 → 1" reductions, new total, note) and, once answered,
 * what the customer said. Shown on the order detail page next to the existing waiting/accepted
 * notices, mirroring the Partner app's proposal banner.
 */
export function PartialFulfilmentSummary({ proposal, className }: { proposal: PartialFulfilment; className?: string }) {
  const removed = Array.isArray(proposal.removedItems) ? proposal.removedItems : []
  const reduced = Array.isArray(proposal.reducedItems) ? proposal.reducedItems : []
  const outcome = OUTCOME[proposal.state]
  // Compare like with like: `originalTotal`/`proposedTotal` are the goods value, while
  // `proposedAmountPayable` also carries the (unchanged) delivery fee — striking ₹300 of goods
  // through next to a ₹143 bill made the cut look far smaller than it was.
  const newTotal = proposal.proposedTotal ?? null
  const customerPays = proposal.proposedAmountPayable ?? null

  if (removed.length === 0 && reduced.length === 0 && !outcome) {
    return null
  }

  return (
    <div className={`space-y-3 rounded-lg border border-slate-200 bg-white p-4 ${className ?? ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">Revised order sent to the customer</p>
        {proposal.state === 'AWAITING_CUSTOMER' && proposal.expiresAt ? (
          <p className="text-xs text-slate-500">They can reply until {formatDateTime(proposal.expiresAt)}</p>
        ) : null}
      </div>
      <ul className="space-y-1 text-sm">
        {removed.map((item) => (
          <li key={`out-${item.itemId}`} className="flex justify-between gap-3 text-slate-500">
            <span className="line-through">
              {qty(item.quantity)} × {item.name}
              {item.variantName && item.variantName !== item.name ? ` · ${item.variantName}` : ''}
            </span>
            <span>not available</span>
          </li>
        ))}
        {reduced.map((item) => (
          <li key={`less-${item.itemId}`} className="flex justify-between gap-3 text-slate-700">
            <span>
              {item.name}
              {item.variantName && item.variantName !== item.name ? ` · ${item.variantName}` : ''}
            </span>
            <span className="font-medium text-amber-700">
              {qty(item.fromQuantity)} → {qty(item.toQuantity)}
            </span>
          </li>
        ))}
      </ul>
      {newTotal !== null ? (
        <p className="text-sm text-slate-700">
          New total{' '}
          {proposal.originalTotal != null ? (
            <span className="mr-1 text-slate-400 line-through">
              <CurrencyText value={proposal.originalTotal} />
            </span>
          ) : null}
          <span className="font-semibold">
            <CurrencyText value={newTotal} />
          </span>
          {customerPays !== null && customerPays !== newTotal ? (
            <span className="text-slate-500">
              {' '}
              · customer pays <CurrencyText value={customerPays} /> with delivery
            </span>
          ) : null}
        </p>
      ) : null}
      {proposal.note ? <p className="text-xs text-slate-500">Your note: “{proposal.note}”</p> : null}
      {outcome ? <InlineNotice tone={outcome.tone}>{outcome.text}</InlineNotice> : null}
    </div>
  )
}

/**
 * "Some items unavailable": for each line, how much the shop can actually supply (0 = none, never
 * more than ordered); sent to the customer to approve. Same rules as the Partner app — something
 * must change, and at least one line must stay above 0 (a shop that can supply nothing rejects
 * instead). Every line is sent, so the revised order is unambiguous. Render it only while open
 * (the caller mounts it on demand) so each opening starts from what the shop has in stock.
 */
export function PartialFulfilmentDialog({
  order,
  open,
  onOpenChange,
  onSubmit,
  onRejectInstead,
  loading,
}: {
  order: SalesOrder
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (payload: { items: Array<{ salesOrderItemId: string; availableQuantity: number }>; note?: string }) => void
  onRejectInstead: () => void
  loading: boolean
}) {
  const [available, setAvailable] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')

  const lines = order.items.map((item, index) => {
    const key = item.id ?? String(index)
    const ordered = Number(item.quantity) || 0
    // Starts from what the stock count says the shop has.
    const raw = available[key] ?? String(Math.min(ordered, item.stockLeft ?? Infinity))
    const parsed = Number(raw)
    const value = raw.trim() === '' || !Number.isFinite(parsed) ? Number.NaN : parsed
    return {
      key,
      id: item.id,
      name: item.productNameSnapshot ?? item.product?.name ?? 'Item',
      variantName: item.variantNameSnapshot,
      ordered,
      raw,
      value,
      invalid: Number.isNaN(value) || value < 0 || value > ordered,
    }
  })

  const anyInvalid = lines.some((line) => line.invalid)
  const changed = lines.filter((line) => !line.invalid && line.value < line.ordered).length
  // Photo items the customer already accepted still make an order on their own.
  const hasAcceptedPhotoItems = order.photoItems?.lines.some((line) => line.status === 'ACCEPTED') ?? false
  const everythingDropped = !hasAcceptedPhotoItems && lines.length > 0 && lines.every((line) => !line.invalid && line.value <= 0)
  const missingIds = lines.some((line) => !line.id)
  const blocked = lines.length === 0 || anyInvalid || changed === 0 || everythingDropped || missingIds

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Some items unavailable</DialogTitle>
          <DialogDescription>
            Enter how much of each item you can supply. The customer is asked to approve the revised order; nothing is confirmed and no stock moves
            until they do.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <ul className="divide-y divide-slate-100">
            {lines.map((line) => (
              <li key={line.key} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className={`truncate text-sm font-medium ${!line.invalid && line.value <= 0 ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                    {line.name}
                    {line.variantName && line.variantName !== line.name ? ` · ${line.variantName}` : ''}
                  </p>
                  <p className="text-xs text-slate-500">Ordered {qty(line.ordered)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Label htmlFor={`partial-${line.key}`} className="sr-only">
                    Can supply
                  </Label>
                  <Input
                    id={`partial-${line.key}`}
                    type="number"
                    min={0}
                    max={line.ordered}
                    step="any"
                    className={`w-24 ${line.invalid ? 'border-rose-400' : ''}`}
                    value={line.raw}
                    onChange={(event) => setAvailable((current) => ({ ...current, [line.key]: event.target.value }))}
                  />
                  <Button size="sm" variant="ghost" onClick={() => setAvailable((current) => ({ ...current, [line.key]: '0' }))}>
                    None
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {anyInvalid ? <InlineNotice tone="warning">Each quantity must be between 0 and what was ordered.</InlineNotice> : null}
          {everythingDropped ? (
            <InlineNotice tone="warning">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>You can't supply anything — reject the order instead.</span>
                <Button size="sm" variant="destructive" onClick={onRejectInstead}>
                  Reject
                </Button>
              </div>
            </InlineNotice>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="partial-note">Note for the customer (optional)</Label>
            <Input
              id="partial-note"
              value={note}
              maxLength={NOTE_MAX_LENGTH}
              placeholder="e.g. Fresh stock arrives tomorrow"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={blocked}
              loading={loading}
              loadingText="Sending..."
              onClick={() =>
                onSubmit({
                  items: lines.map((line) => ({ salesOrderItemId: line.id as string, availableQuantity: line.value })),
                  note: note.trim() || undefined,
                })
              }
            >
              Send to customer{changed > 0 ? ` (${changed} change${changed === 1 ? '' : 's'})` : ''}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
