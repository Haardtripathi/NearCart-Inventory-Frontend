import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

import { useInventoryBalancesQuery } from '@/features/inventory/inventory.api'
import { useDebounce } from '@/hooks/useDebounce'
import { usePermissions } from '@/hooks/usePermissions'
import { useOrgStore } from '@/store/org.store'
import { BranchSelector, ProductSelector, QuantityText, VariantSelector } from '@/components/inventory/selectors'
import { DataTable, EmptyState, ErrorState, FilterBar, LoadingState, PageHeader, PaginationControls, SearchInput, StatusBadge } from '@/components/common'
import { CheckboxField } from '@/components/forms'
import { Button } from '@/components/ui'
import { getDisplayName, failed } from '@/lib/utils'

/**
 * Mirrors the backend's `isLowStock` (src/utils/stock.ts): low stock is onHand <= the HIGHER of
 * reorderLevel/minStockLevel, not just reorderLevel. Using the same rule here keeps the "Low
 * stock only" filter (server-side) consistent with what the Status column shows client-side —
 * previously this used `reorderLevel || minStockLevel`, which could mark a row "Healthy" here
 * while the low-stock filter (correctly) still included it.
 */
function isRowLowStock(row: { onHand: string; variant: { reorderLevel: string; minStockLevel: string } }) {
  const threshold = Math.max(Number(row.variant.reorderLevel), Number(row.variant.minStockLevel))
  return Number(row.onHand) <= threshold
}

export function InventoryBalancesPage() {
  const { t } = useTranslation(['common', 'inventory'])
  const permissions = usePermissions()
  const defaultBranchId = useOrgStore((state) => state.activeBranchId)
  const [page, setPage] = useState(1)
  const [branchId, setBranchId] = useState(defaultBranchId ?? '')
  const [productId, setProductId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [searchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('search') ?? '')
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get('lowStock') === '1')
  const debouncedSearch = useDebounce(search)

  const balancesQuery = useInventoryBalancesQuery({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    branchId: branchId || undefined,
    productId: productId || undefined,
    variantId: variantId || undefined,
    lowStock: lowStockOnly || undefined,
  })

  const items = useMemo(() => balancesQuery.data?.items ?? [], [balancesQuery.data?.items])

  if (balancesQuery.isLoading) {
    return <LoadingState label="Loading inventory balances..." variant="list" />
  }

  if (failed(balancesQuery)) {
    return <ErrorState description="Inventory balances could not be loaded right now." onRetry={() => void balancesQuery.refetch()} />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title="Inventory balances"
        description="Track on-hand, reserved, and available stock across branches."
      />
      <FilterBar className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <SearchInput value={search} onChange={(event) => {
          setPage(1)
          setSearch(event.target.value)
        }} placeholder={t('searchProductOrSkuPlaceholder', { ns: 'common' })} />
        <BranchSelector includeAll value={branchId} onChange={(value) => {
          setPage(1)
          setBranchId(value)
        }} />
        <ProductSelector includeAll value={productId} onChange={(value) => {
          setPage(1)
          setProductId(value)
          setVariantId('')
        }} />
        <VariantSelector includeAll productId={productId || undefined} value={variantId} onChange={(value) => {
          setPage(1)
          setVariantId(value)
        }} />
        <CheckboxField
          checked={lowStockOnly}
          className="h-full"
          label={t('lowStockOnly', { ns: 'inventory' })}
          onCheckedChange={(checked) => {
            setPage(1)
            setLowStockOnly(checked)
          }}
        />
      </FilterBar>
      <div className="rows-animate-in">
        <DataTable
          columns={[
            { key: 'product', header: 'Product', render: (row) => <div><p className="font-medium text-slate-900">{getDisplayName(row.product)}</p><p className="text-xs text-slate-500">{getDisplayName(row.variant)}</p></div> },
            { key: 'branch', header: 'Branch', render: (row) => row.branch.name },
            { key: 'onHand', header: 'On hand', render: (row) => <QuantityText value={row.onHand} /> },
            { key: 'reserved', header: 'Reserved', render: (row) => <QuantityText value={row.reserved} /> },
            { key: 'available', header: 'Available', render: (row) => <QuantityText value={row.available} /> },
            {
              key: 'levels',
              header: 'Levels',
              render: (row) => (
                <div className="text-sm text-slate-600">
                  Reorder: <QuantityText value={row.variant.reorderLevel} /> · Min: <QuantityText value={row.variant.minStockLevel} />
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) =>
                isRowLowStock(row)
                  ? <StatusBadge value="LOW_STOCK" />
                  : <StatusBadge value="HEALTHY" />,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => (
                <div className="flex gap-2">
                  {permissions.canManageInventory ? (
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/inventory/adjustments/new?branchId=${row.branchId}&productId=${row.productId}&variantId=${row.variantId}`}>Adjust</Link>
                    </Button>
                  ) : null}
                  <Button asChild size="sm" variant="ghost">
                    <Link to={`/inventory/ledger?productId=${row.productId}&variantId=${row.variantId}&branchId=${row.branchId}`}>Ledger</Link>
                  </Button>
                </div>
              ),
            },
          ]}
          items={items}
          rowClassName={(row) => (isRowLowStock(row) ? 'bg-amber-50/60' : undefined)}
          empty={<EmptyState title="No inventory balances found" description="Balances appear after purchases, adjustments, sales, or transfers." />}
          rowKey={(row) => row.id}
        />
      </div>
      <PaginationControls pagination={balancesQuery.data?.pagination} onPageChange={setPage} />
    </div>
  )
}
