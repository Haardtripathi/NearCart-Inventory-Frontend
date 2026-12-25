import { useState } from 'react'

import { useReplacementsQuery, type ProposePartialPayload } from '@/features/sales-orders/sales-orders.api'
import { useDebounce } from '@/hooks/useDebounce'
import { CurrencyText } from '@/components/inventory/selectors'
import { InlineNotice, SearchInput } from '@/components/common'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label } from '@/components/ui'
import { formatDateTime, parseApiError } from '@/lib/utils'
import type { PartialFulfilment, ReplacementChoice, SalesOrder } from '@/types/inventory'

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
  const offered = Array.isArray(proposal.replacements) ? proposal.replacements : []
  const outcome = OUTCOME[proposal.state]
  // Compare like with like: `originalTotal`/`proposedTotal` are the goods value, while
  // `proposedAmountPayable` also carries the (unchanged) delivery fee — striking ₹300 of goods
  // through next to a ₹143 bill made the cut look far smaller than it was.
  const newTotal = proposal.proposedTotal ?? null
  const customerPays = proposal.proposedAmountPayable ?? null
  /** They can still take what the shop offers; until then it is not in the totals. */
  const openOffer = proposal.state === 'AWAITING_CUSTOMER' && offered.length > 0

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
        {offered.map((item) => (
          <li key={`instead-${item.itemId}`} className={`flex justify-between gap-3 ${item.accepted === false ? 'text-slate-500' : 'text-emerald-800'}`}>
            <span>
              {item.accepted === false ? 'Not wanted: ' : 'Instead: '}
              {qty(item.quantity)} × {item.name}
              {item.size ? ` · ${item.size}` : ''}
            </span>
            {item.accepted === false ? null : (
              <span className="font-medium">
                + <CurrencyText value={item.lineTotal} />
              </span>
            )}
          </li>
        ))}
      </ul>
      {newTotal !== null ? (
        <p className="text-sm text-slate-700">
          {openOffer ? 'Goods without your offer' : 'New total'}{' '}
          {proposal.originalTotal != null && proposal.originalTotal !== newTotal ? (
            <span className="mr-1 text-slate-400 line-through">
              <CurrencyText value={proposal.originalTotal} />
            </span>
          ) : null}
          <span className="font-semibold">
            <CurrencyText value={newTotal} />
          </span>
          {openOffer ? (
            <span className="text-slate-500">
              {' '}
              · with your offer <CurrencyText value={offered.reduce((sum, item) => sum + item.lineTotal, newTotal)} />
            </span>
          ) : customerPays !== null && customerPays !== newTotal ? (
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

/** What the shop offers for one line. */
interface Offer {
  choice: ReplacementChoice
  quantity: number
}

const maxOffer = ({ stockLeft }: ReplacementChoice) => Math.min(99, stockLeft ?? 99)

/**
 * "Some items unavailable": for each line, how much the shop can actually supply (0 = none, never
 * more than ordered) and, if it likes, something else to offer for what is missing; sent to the
 * customer to approve. Same rules as the Partner app: something must change, and something must be
 * left (a shop that can supply nothing rejects instead). Every line is sent, so the revised order
 * is unambiguous. Render it only while open (the caller mounts it on demand) so each opening
 * starts from what the shop has in stock.
 *
 * On an accepted order the same list says what is missing after all. That is not a question any
 * more: the order gets smaller at once and the customer is told (`onTakeOff`).
 */
export function PartialFulfilmentDialog({
  order,
  open,
  onOpenChange,
  onSubmit,
  onTakeOff,
  onRejectInstead,
  loading,
}: {
  order: SalesOrder
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `agreedAlready`: they chose "send the rest" at checkout, so there is nothing to wait for. */
  onSubmit: (payload: Omit<ProposePartialPayload, 'id'>, agreedAlready: boolean) => void
  onTakeOff: (items: Array<{ salesOrderItemId: string; availableQuantity: number }>, soldOut: boolean) => void
  /** Not on an accepted order: that one can only be cancelled. */
  onRejectInstead: () => void
  loading: boolean
}) {
  const accepted = order.status === 'CONFIRMED' || order.status === 'READY'
  const [soldOut, setSoldOut] = useState(true)
  const [available, setAvailable] = useState<Record<string, string>>({})
  const [offers, setOffers] = useState<Record<string, Offer>>({})
  const [picking, setPicking] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const lines = order.items.map((item, index) => {
    const key = item.id ?? String(index)
    const ordered = Number(item.quantity) || 0
    // Starts from what the stock count says the shop has.
    const raw = available[key] ?? String(Math.max(0, Math.min(ordered, item.stockLeft ?? Infinity)))
    const parsed = Number(raw)
    const value = raw.trim() === '' || !Number.isFinite(parsed) ? Number.NaN : parsed
    const invalid = Number.isNaN(value) || value < 0 || value > ordered
    return {
      key,
      id: item.id,
      name: item.productNameSnapshot ?? item.product?.name ?? 'Item',
      variantName: item.variantNameSnapshot,
      ordered,
      unitPrice: Number(item.unitPrice) || 0,
      raw,
      value,
      invalid,
      // Only for what is missing: a line that is sent in full after all offers nothing.
      offer: !invalid && value < ordered ? offers[key] : undefined,
    }
  })

  const anyInvalid = lines.some((line) => line.invalid)
  const changed = lines.filter((line) => !line.invalid && line.value < line.ordered).length
  const offered = lines.flatMap((line) => line.offer ?? [])
  // Photo items the customer already accepted still make an order on their own.
  const hasAcceptedPhotoItems = order.photoItems?.lines.some((line) => line.status === 'ACCEPTED') ?? false
  const everythingDropped =
    !hasAcceptedPhotoItems && offered.length === 0 && lines.length > 0 && lines.every((line) => !line.invalid && line.value <= 0)
  const missingIds = lines.some((line) => !line.id)
  const blocked = lines.length === 0 || anyInvalid || changed === 0 || everythingDropped || missingIds

  // "Send the rest" at checkout: their yes is already there, unless less than half would be left.
  const goodsTotal = Number(order.total) || 0
  const droppedValue = lines.reduce((sum, line) => sum + (line.invalid ? 0 : (line.ordered - line.value) * line.unitPrice), 0)
  const enoughLeft = (goodsTotal - droppedValue) * 2 >= goodsTotal
  const wantsRest = order.wishes?.ifMissing === 'SEND_REST'
  // They agreed to get less, not to get something else.
  const agreedAlready = wantsRest && enoughLeft && offered.length === 0

  /** Stock that isn't counted can't be set to zero. */
  const countsStock = lines.some((line, index) => !line.invalid && line.value < line.ordered && order.items[index]?.product?.trackInventory !== false)

  const pickingLine = lines.find((line) => line.key === picking)
  const setOffer = (key: string, quantity: number) =>
    setOffers((current) => (current[key] ? { ...current, [key]: { ...current[key], quantity: Math.min(maxOffer(current[key].choice), Math.max(1, Math.round(quantity) || 1)) } } : current))

  if (pickingLine?.id) {
    return (
      <Dialog open={open} onOpenChange={(next) => (next ? undefined : setPicking(null))}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Offer something else</DialogTitle>
            <DialogDescription>Instead of {pickingLine.name}</DialogDescription>
          </DialogHeader>
          <ReplacementPicker
            orderId={order.id}
            itemId={pickingLine.id}
            taken={lines.flatMap((line) => (line.key === picking ? [] : (line.offer?.choice.variantId ?? [])))}
            onPick={(choice) => {
              const missing = Math.max(1, Math.round(pickingLine.ordered - pickingLine.value))
              setOffers((current) => ({ ...current, [pickingLine.key]: { choice, quantity: Math.min(missing, maxOffer(choice)) } }))
              setPicking(null)
            }}
          />
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setPicking(null)}>
              Back
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{accepted ? 'Something is missing' : 'Some items unavailable'}</DialogTitle>
          <DialogDescription>
            {accepted ? 'Enter what you really have.' : 'Enter how much of each item you can supply.'}
            {accepted ? ` The order and the bill change at once${order.source === 'APP' ? ' and we tell the customer. They can still cancel until the driver has the order, unless they said to send the rest' : ''}.` : wantsRest ? '' : ' The customer is asked to approve the revised order; nothing is confirmed and no stock moves until they do.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {wantsRest && !accepted ? (
            <InlineNotice tone={agreedAlready ? 'success' : 'warning'}>
              {agreedAlready ? (
                <>
                  <strong>This customer said: send the rest.</strong> You can pack at once, there is no need to wait for an answer.
                </>
              ) : enoughLeft ? (
                <>
                  <strong>You offer something else.</strong> So the customer is asked first. Without an answer, just the rest goes out.
                </>
              ) : (
                <>
                  <strong>Less than half is left.</strong> So the customer is asked first, even though they said to send the rest.
                </>
              )}
            </InlineNotice>
          ) : null}
          <ul className="divide-y divide-slate-100">
            {lines.map((line) => (
              <li key={line.key} className="py-2">
                <div className="flex items-center justify-between gap-3">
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
                </div>
                {line.offer ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                    <span className="min-w-0 flex-1">
                      Instead: {line.offer.choice.name}
                      {line.offer.choice.size ? ` · ${line.offer.choice.size}` : ''} (<CurrencyText value={line.offer.choice.unitPrice} /> each)
                    </span>
                    <Label htmlFor={`offer-${line.key}`} className="sr-only">
                      How many to offer
                    </Label>
                    <Input
                      id={`offer-${line.key}`}
                      type="number"
                      min={1}
                      max={maxOffer(line.offer.choice)}
                      className="w-20"
                      value={line.offer.quantity}
                      onChange={(event) => setOffer(line.key, Number(event.target.value))}
                    />
                    <Button size="sm" variant="ghost" onClick={() => setPicking(line.key)}>
                      Change
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setOffers((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== line.key)))}
                    >
                      Remove
                    </Button>
                  </div>
                ) : !line.invalid && line.value < line.ordered && line.id && !accepted ? (
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => setPicking(line.key)}>
                    Offer something else
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {anyInvalid ? <InlineNotice tone="warning">Each quantity must be between 0 and what was ordered.</InlineNotice> : null}
          {everythingDropped ? (
            <InlineNotice tone="warning">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>{accepted ? 'Nothing is left of this order. Cancel it instead.' : "You can't supply anything. Offer something else, or reject the order."}</span>
                {accepted ? null : (
                  <Button size="sm" variant="destructive" onClick={onRejectInstead}>
                    Reject
                  </Button>
                )}
              </div>
            </InlineNotice>
          ) : null}
          {accepted && changed > 0 && countsStock ? (
            <label className="flex cursor-pointer items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={soldOut} onChange={(event) => setSoldOut(event.target.checked)} />
              <span>
                <span className="block font-medium text-slate-900">Nothing left on the shelf</span>
                <span className="text-slate-500">Sets the stock to 0, so nobody else orders it. Untick if you have more and only this one is broken.</span>
              </span>
            </label>
          ) : null}
          {accepted ? null : <div className="space-y-1.5">
            <Label htmlFor="partial-note">Note for the customer (optional)</Label>
            <Input
              id="partial-note"
              value={note}
              maxLength={NOTE_MAX_LENGTH}
              placeholder="e.g. Fresh stock arrives tomorrow"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              disabled={blocked}
              loading={loading}
              loadingText="Sending..."
              onClick={() =>
                accepted ? onTakeOff(
                  lines.filter((line) => line.value < line.ordered).map((line) => ({ salesOrderItemId: line.id as string, availableQuantity: line.value })),
                  soldOut && countsStock,
                ) : onSubmit(
                  {
                    items: lines.map((line) => ({
                      salesOrderItemId: line.id as string,
                      availableQuantity: line.value,
                      ...(line.offer ? { replacement: { variantId: line.offer.choice.variantId, quantity: line.offer.quantity } } : {}),
                    })),
                    note: note.trim() || undefined,
                  },
                  agreedAlready,
                )
              }
            >
              {accepted ? 'Take it out' : agreedAlready && changed > 0 ? 'Send the rest' : 'Ask the customer'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** What the shop can offer for an item it is short of: like it and in stock, or found by name. */
function ReplacementPicker({
  orderId,
  itemId,
  taken,
  onPick,
}: {
  orderId: string
  itemId: string
  /** Already offered for another item. */
  taken: string[]
  onPick: (choice: ReplacementChoice) => void
}) {
  const [search, setSearch] = useState('')
  const term = useDebounce(search.trim())
  const query = useReplacementsQuery(orderId, itemId, term)
  const choices = (query.data?.items ?? []).filter((choice) => !taken.includes(choice.variantId))

  return (
    <div className="space-y-3">
      <SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search your items" />
      {query.isPending ? (
        <p className="text-sm text-slate-500" role="status">
          Loading…
        </p>
      ) : query.isError ? (
        <InlineNotice tone="warning">
          {parseApiError(query.error).message}{' '}
          <button type="button" className="font-semibold underline underline-offset-4" onClick={() => void query.refetch()}>
            Try again
          </button>
        </InlineNotice>
      ) : choices.length === 0 ? (
        <p className="text-sm text-slate-500">
          {term ? 'Nothing found. Only items you have in stock are shown.' : 'Nothing similar in stock. Search for something else you can offer.'}
        </p>
      ) : (
        <>
          {term ? null : <p className="text-xs text-slate-500">In stock and close to it</p>}
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {choices.map((choice) => (
              <li key={choice.variantId}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-md px-1 py-2 text-left hover:bg-slate-50"
                  onClick={() => onPick(choice)}
                >
                  {choice.imageUrl ? (
                    <img src={choice.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded-md border border-slate-200 object-contain" />
                  ) : (
                    <span className="h-11 w-11 shrink-0 rounded-md bg-slate-100" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-slate-900">{choice.name}</span>
                    <span className="block text-xs text-slate-500">
                      {[choice.size, choice.brand, choice.stockLeft === null ? null : `${choice.stockLeft} left`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="text-sm font-semibold">
                    <CurrencyText value={choice.unitPrice} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
