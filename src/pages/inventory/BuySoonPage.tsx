import { useState } from 'react'
import { Copy, MessageCircle } from 'lucide-react'
import { toast } from 'react-hot-toast'

import { DataTable, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common'
import { Badge, Button, Input } from '@/components/ui'
import { useReorderSuggestionsQuery, type ReorderSuggestion } from '@/features/inventory/expiring.api'
import { useAuth } from '@/hooks/useAuth'
import { formatNumber, parseApiError } from '@/lib/utils'

/** A shopkeeper buys for about two weeks at a time. */
const BUY_FOR_DAYS = 14

const keyOf = (item: ReorderSuggestion) => `${item.branch.id}:${item.variantId}`
const nameOf = (item: ReorderSuggestion) => [item.productName, item.variantName !== item.productName ? item.variantName : ''].filter(Boolean).join(' ')
const leftText = (item: ReorderSuggestion) => {
  if (Number(item.available) <= 0) return 'Sold out'
  if (item.daysOfStockLeft < 1) return 'Today'
  return item.daysOfStockLeft === 1 ? '1 day' : `${item.daysOfStockLeft} days`
}
/** What two weeks of sales need on top of what is there, never less than the shop's own minimum. */
const suggested = (item: ReorderSuggestion) =>
  Math.max(1, Math.ceil(Math.max(Number(item.velocityPerDay) * BUY_FOR_DAYS, Number(item.reorderLevel) || 0) - Number(item.available)))

/** What runs out soon, with amounts, ready to send to the wholesaler. */
export function BuySoonPage() {
  const { memberships, activeOrganizationId } = useAuth()
  const suggestions = useReorderSuggestionsQuery()
  // As typed; not in here = the suggestion, 0 or empty = not this time.
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const items = suggestions.data?.items ?? []
  const total = Math.max(suggestions.data?.totalCount ?? 0, items.length)
  const manyBranches = new Set(items.map((item) => item.branch.id)).size > 1
  const amountOf = (item: ReorderSuggestion) => amounts[keyOf(item)] ?? String(suggested(item))
  const toBuy = items.filter((item) => Number(amountOf(item)) > 0)
  const shopName = memberships.find((membership) => membership.organizationId === activeOrganizationId)?.organization.name ?? 'Our shop'
  const list = [
    `${shopName} needs:`,
    ...toBuy.map((item) => `• ${nameOf(item)}: ${formatNumber(amountOf(item))}${manyBranches ? ` (${item.branch.name})` : ''}`),
  ].join('\n')

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(list)
      toast.success('List copied')
    } catch {
      toast.error("Your browser didn't allow copying")
    }
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title="Buy soon"
        description={`Enough for about ${BUY_FOR_DAYS / 7} weeks${suggestions.data ? `, from the last ${suggestions.data.windowDays} days of sales` : ''}. Change what you like, then send it to your wholesaler.`}
        actions={
          toBuy.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void copy()}>
                <Copy className="h-4 w-4" /> Copy list
              </Button>
              <Button asChild>
                <a href={`https://wa.me/?text=${encodeURIComponent(list)}`} rel="noreferrer" target="_blank">
                  <MessageCircle className="h-4 w-4" /> Send on WhatsApp
                </a>
              </Button>
            </div>
          ) : null
        }
      />
      {suggestions.isPending ? (
        <LoadingState label="Loading..." variant="list" />
      ) : suggestions.isError ? (
        <ErrorState description={parseApiError(suggestions.error).message} onRetry={() => void suggestions.refetch()} />
      ) : (
        <>
          <DataTable
            items={items}
            rowKey={keyOf}
            empty={<EmptyState title="Nothing to buy right now" description="Items that recent sales will empty soon show up here." />}
            columns={[
              {
                key: 'item',
                header: 'Item',
                render: (item) => (
                  <div>
                    <p className="font-medium text-slate-900">{nameOf(item)}</p>
                    {manyBranches ? <p className="text-xs text-slate-500">{item.branch.name}</p> : null}
                  </div>
                ),
              },
              {
                key: 'left',
                header: 'Runs out in',
                render: (item) => <Badge tone={item.daysOfStockLeft <= 3 ? 'danger' : 'warning'}>{leftText(item)}</Badge>,
              },
              { key: 'stock', header: 'On hand', render: (item) => formatNumber(item.available) },
              { key: 'sales', header: 'Sold per day', render: (item) => formatNumber(item.velocityPerDay) },
              {
                key: 'buy',
                header: 'Buy',
                render: (item) => (
                  <Input
                    aria-label={`How many ${nameOf(item)} to buy`}
                    type="number"
                    min={0}
                    className="w-24"
                    value={amountOf(item)}
                    onChange={(event) => setAmounts((current) => ({ ...current, [keyOf(item)]: event.target.value }))}
                  />
                ),
              },
            ]}
          />
          {total > items.length ? <p className="text-sm text-slate-500">The {items.length} most urgent of {total} items.</p> : null}
        </>
      )}
    </div>
  )
}
