import { useState } from 'react'
import { toast } from 'react-hot-toast'

import { CurrencyText } from '@/components/inventory/selectors'
import { InlineNotice, SectionCard } from '@/components/common'
import { Button, Input } from '@/components/ui'
import { usePricePhotoItemsMutation } from '@/features/sales-orders/sales-orders.api'
import { parseApiError } from '@/lib/utils'
import type { PhotoItemLine, SalesOrder } from '@/types/inventory'

const STATUS_TEXT: Record<PhotoItemLine['status'], string> = {
  WAITING: 'Needs your price',
  PRICED: 'Waiting for the customer',
  UNAVAILABLE: 'Not available',
  ACCEPTED: 'Customer accepted',
  DECLINED: 'Customer removed it',
}

const STATUS_CLASS: Record<PhotoItemLine['status'], string> = {
  WAITING: 'bg-amber-100 text-amber-800',
  PRICED: 'bg-sky-100 text-sky-800',
  UNAVAILABLE: 'bg-slate-100 text-slate-600',
  ACCEPTED: 'bg-emerald-100 text-emerald-800',
  DECLINED: 'bg-rose-100 text-rose-700',
}

/** Items the customer added by photo: price each one (or mark it unavailable) and send. */
export function PhotoItemsPanel({ order, canPrice }: { order: SalesOrder; canPrice: boolean }) {
  const mutation = usePricePhotoItemsMutation()
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [unavailable, setUnavailable] = useState<Record<string, boolean>>({})
  const photoItems = order.photoItems

  if (!photoItems) return null

  const pricing = canPrice && order.status === 'PENDING' && photoItems.state === 'AWAITING_SHOP'
  const isReady = photoItems.lines.every((line) => unavailable[line.lineId] || /^[1-9]\d{0,5}$/.test(prices[line.lineId] ?? ''))
  const quoted = photoItems.lines.reduce(
    (sum, line) => sum + (unavailable[line.lineId] ? 0 : Number(prices[line.lineId] || 0) * line.quantity),
    0,
  )

  async function send() {
    try {
      await mutation.mutateAsync({
        id: order.id,
        lines: photoItems!.lines.map((line) => ({
          lineId: line.lineId,
          unitPrice: unavailable[line.lineId] ? null : Number(prices[line.lineId]),
        })),
      })
      toast.success('Prices sent to the customer')
    } catch (error) {
      toast.error(parseApiError(error).message || 'Could not send the prices')
    }
  }

  return (
    <SectionCard title="Photo items" description={photoItems.state === 'AWAITING_SHOP' ? 'The customer added these by photo. Set a price for each, or mark it unavailable.' : 'Added by the customer as photos.'}>
      {photoItems.state === 'AWAITING_CUSTOMER' ? (
        <InlineNotice className="mb-4" tone="warning">
          Prices sent. You can confirm the order once the customer answers.
        </InlineNotice>
      ) : null}
      <ul className="space-y-4">
        {photoItems.lines.map((line) => (
          <li key={line.lineId} className="flex flex-col gap-4 rounded-2xl border border-slate-200 p-4 lg:flex-row lg:items-center">
            <div className="flex gap-2">
              {line.photos.map((url, index) => (
                <a key={url} href={url} target="_blank" rel="noreferrer" className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  <img alt={`${line.note ?? 'Photo item'}, photo ${index + 1}`} src={url} className="h-full w-full object-cover" />
                </a>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{line.note || 'No description'}</p>
              <p className="text-sm text-slate-500">Quantity: {line.quantity}</p>
              <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-semibold ${STATUS_CLASS[line.status]}`}>
                {STATUS_TEXT[line.status]}
              </span>
            </div>
            {pricing ? (
              <div className="w-full space-y-2 lg:w-52">
                <label className="block text-xs font-semibold text-slate-500">
                  Price for one (₹)
                  <Input
                    className="mt-1"
                    inputMode="numeric"
                    disabled={unavailable[line.lineId]}
                    value={prices[line.lineId] ?? ''}
                    onChange={(event) => setPrices((current) => ({ ...current, [line.lineId]: event.target.value.replace(/\D/g, '') }))}
                  />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={Boolean(unavailable[line.lineId])}
                    onChange={(event) => setUnavailable((current) => ({ ...current, [line.lineId]: event.target.checked }))}
                  />
                  Not available
                </label>
              </div>
            ) : line.unitPrice != null ? (
              <div className="text-right">
                <p className="text-lg font-bold text-slate-900">
                  <CurrencyText value={String(line.unitPrice * line.quantity)} />
                </p>
                <p className="text-xs text-slate-500">₹{line.unitPrice} each</p>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {pricing ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Photo items total: <strong>₹{quoted}</strong>
          </p>
          <Button disabled={!isReady} loading={mutation.isPending} loadingText="Sending..." onClick={() => void send()}>
            Send prices to customer
          </Button>
        </div>
      ) : null}
    </SectionCard>
  )
}
