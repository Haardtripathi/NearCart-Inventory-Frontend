import { useState } from 'react'
import { toast } from 'react-hot-toast'

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common'
import { Badge, Button, Card, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label } from '@/components/ui'
import { useClearExpiringMutation, useExpiringQuery, type ExpiringItem } from '@/features/inventory/expiring.api'
import { usePermissions } from '@/hooks/usePermissions'
import { formatDate, formatNumber, parseApiError } from '@/lib/utils'

const nameOf = (item: ExpiringItem) => [item.product.name, item.variant.name !== item.product.name ? item.variant.name : ''].filter(Boolean).join(' · ')

function daysLeftText(days: number) {
  if (days < -1) return `Expired ${-days} days ago`
  if (days === -1) return 'Expired yesterday'
  if (days === 0) return 'Last day today'
  return days === 1 ? '1 day left' : `${days} days left`
}

/** What to sell first, send back or throw away. */
export function ExpiringPage() {
  const canManage = usePermissions().canManageInventory
  const expiring = useExpiringQuery(30)
  const [open, setOpen] = useState<ExpiringItem | null>(null)
  const items = expiring.data?.items ?? []
  const manyBranches = new Set(items.map((item) => item.branch.id)).size > 1

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader title="Expires soon" description="In the next 30 days. Sell these first." />
      {expiring.isPending ? (
        <LoadingState label="Loading..." variant="list" />
      ) : expiring.isError ? (
        <ErrorState description={parseApiError(expiring.error).message} onRetry={() => void expiring.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="Nothing expires soon" description="Type the best-before date when you add stock or a purchase, and we remind you here." />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-wrap items-center gap-3 p-4">
                {item.product.imageUrl ? <img alt="" className="h-12 w-12 rounded-md object-contain" loading="lazy" src={item.product.imageUrl} /> : null}
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-medium text-slate-900">{nameOf(item)}</p>
                  <p className="text-sm text-slate-500">
                    {formatDate(item.expiryDate)} · about {formatNumber(item.left)} on the shelf{manyBranches ? ` · ${item.branch.name}` : ''}
                  </p>
                </div>
                <Badge tone={item.daysLeft < 0 ? 'danger' : item.daysLeft <= 7 ? 'warning' : 'muted'}>{daysLeftText(item.daysLeft)}</Badge>
                {canManage ? (
                  <Button size="sm" variant="outline" onClick={() => setOpen(item)}>
                    Sold or removed
                  </Button>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {open ? <DoneDialog key={open.id} item={open} onClose={() => setOpen(null)} /> : null}
    </div>
  )
}

function DoneDialog({ item, onClose }: { item: ExpiringItem; onClose: () => void }) {
  const clear = useClearExpiringMutation()
  const [amount, setAmount] = useState(String(Math.max(1, Math.round(item.left))))
  const removed = Number(amount)
  const done = (count: number) =>
    clear.mutate(
      { id: item.id, removed: count },
      {
        onSuccess: () => {
          toast.success(count > 0 ? `${formatNumber(count)} taken out of your stock` : 'Taken off this list')
          onClose()
        },
      },
    )

  return (
    <Dialog open onOpenChange={(open) => (open || clear.isPending ? undefined : onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{nameOf(item)}</DialogTitle>
          <DialogDescription>
            {formatDate(item.expiryDate)}, {daysLeftText(item.daysLeft).toLowerCase()}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="expired-amount">How many go back to the wholesaler or in the bin?</Label>
            <Input id="expired-amount" type="number" min={1} step="any" className="max-w-32" value={amount} onChange={(event) => setAmount(event.target.value)} />
            {clear.isError ? (
              <p role="alert" className="text-sm text-rose-700">
                {parseApiError(clear.error).message}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={clear.isPending} onClick={() => done(0)}>
              None left, all sold
            </Button>
            <Button variant="destructive" loading={clear.isPending} disabled={!(removed > 0)} onClick={() => done(removed)}>
              Take {removed > 0 ? formatNumber(removed) : ''} out of my stock
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
