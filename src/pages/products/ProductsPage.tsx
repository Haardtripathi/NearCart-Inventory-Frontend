import { isLoose } from '@/lib/looseSizes'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ImageOff, FileSpreadsheet, IndianRupee, Plus, Upload } from 'lucide-react'
import { toast } from 'react-hot-toast'

import { useDeleteProductMutation, useProductsQuery } from '@/features/products/products.api'
import { usePermissions } from '@/hooks/usePermissions'
import { BrandSelector } from '@/components/inventory/selectors'
import { useCategoryOptions } from '@/features/categories/categories.api'
import { useDebounce } from '@/hooks/useDebounce'
import { ConfirmDialog, DataTable, EmptyState, ErrorState, FilterBar, LoadingState, PageHeader, PaginationControls, SearchInput, StatusBadge } from '@/components/common'
import { Button, OptionSelect } from '@/components/ui'
import { formatCurrency, getDisplayName, parseApiError, failed } from '@/lib/utils'
import { PRODUCT_STATUSES, type ProductStatus } from '@/types/common'

export function ProductsPage() {
  const { t } = useTranslation(['products', 'common'])
  const permissions = usePermissions()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ProductStatus | ''>('')
  const [categoryId, setCategoryId] = useState('')
  const [brandId, setBrandId] = useState('')
  const [hasVariants, setHasVariants] = useState('')
  const [archivingProductId, setArchivingProductId] = useState<string | null>(null)
  const debouncedSearch = useDebounce(search)

  const productsQuery = useProductsQuery({
    page,
    limit: 16,
    search: debouncedSearch || undefined,
    status: status || undefined,
    categoryId: categoryId || undefined,
    brandId: brandId || undefined,
    hasVariants: hasVariants ? hasVariants === 'true' : undefined,
  })
  const categoryOptions = useCategoryOptions()
  const deleteProductMutation = useDeleteProductMutation()

  const products = useMemo(() => productsQuery.data?.items ?? [], [productsQuery.data?.items])

  if (productsQuery.isLoading) {
    return <LoadingState label={t('loadingProducts')} variant="list" />
  }

  if (failed(productsQuery)) {
    return <ErrorState description="Products could not be loaded right now." onRetry={() => void productsQuery.refetch()} />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title={t('title')}
        description={t('listDescription')}
        actions={
          <div className="flex flex-wrap gap-2">
            {permissions.canManageMasterImports ? (
              <Button asChild variant="outline">
                <Link to="/master-catalog">
                  <Upload className="h-4 w-4" />
                  {t('importFromMaster')}
                </Link>
              </Button>
            ) : null}
            {permissions.canManageProducts ? (
              <Button asChild variant="outline">
                <Link to="/products/price-list">
                  <FileSpreadsheet className="h-4 w-4" />
                  Prices from a file
                </Link>
              </Button>
            ) : null}
            {permissions.canManageProducts ? (
              <Button asChild variant="outline">
                <Link to="/products/prices">
                  <IndianRupee className="h-4 w-4" />
                  Change prices
                </Link>
              </Button>
            ) : null}
            {permissions.canManageProducts ? (
              <Button asChild>
                <Link to="/products/new">
                  <Plus className="h-4 w-4" />
                  {t('addProduct')}
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      <FilterBar className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <SearchInput value={search} onChange={(event) => {
          setPage(1)
          setSearch(event.target.value)
        }} placeholder={t('searchPlaceholder')} />
        <OptionSelect
          value={status}
          onValueChange={(value) => {
            setPage(1)
            setStatus(value as ProductStatus | '')
          }}
          emptyLabel={t('allStatuses')}
          options={PRODUCT_STATUSES.map((item) => ({ value: item, label: t(`statusValues.${item}`, { defaultValue: item }) }))}
        />
        <OptionSelect
          value={categoryId}
          onValueChange={(value) => {
            setPage(1)
            setCategoryId(value)
          }}
          emptyLabel={t('allCategories')}
          options={categoryOptions}
        />
        <BrandSelector
          value={brandId}
          onChange={(value) => {
            setPage(1)
            setBrandId(value)
          }}
          emptyLabel={t('allBrands')}
          searchPlaceholder={t('searchPlaceholder', { ns: 'brands' })}
        />
        <OptionSelect
          value={hasVariants}
          onValueChange={(value) => {
            setPage(1)
            setHasVariants(value)
          }}
          emptyLabel={t('anyType')}
          options={[
            { value: 'true', label: t('hasVariantsFilter') },
            { value: 'false', label: t('simpleOnly') },
          ]}
        />
      </FilterBar>

      <div className="rows-animate-in">
        <DataTable
          columns={[
            {
              key: 'name',
              header: t('product'),
              render: (product) => {
                const imageUrl = product.imageUrl ?? product.variants.find((variant) => variant.imageUrl)?.imageUrl

                return (
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                      {imageUrl ? (
                        <img alt={getDisplayName(product)} className="h-full w-full object-cover" src={imageUrl} />
                      ) : (
                        <ImageOff className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{getDisplayName(product)}</p>
                      <p className="truncate text-xs text-slate-500">{product.variants.map((variant) => variant.sku).join(', ')}</p>
                    </div>
                  </div>
                )
              },
            },
            { key: 'category', header: t('category', { ns: 'common' }), render: (product) => product.category ? getDisplayName(product.category) : '—' },
            { key: 'brand', header: t('brand'), render: (product) => product.brand ? getDisplayName(product.brand, product.brand.name) : '—' },
            {
              key: 'price',
              header: t('sellingPrice'),
              render: (product) => {
                const loose = isLoose(product)
                const prices = product.variants.filter((variant) => !loose || !variant.stockVariantId).map((variant) => Number(variant.sellingPrice)).filter((price) => price > 0)
                if (!prices.length) {
                  return <span className="text-xs font-semibold text-rose-700">{t('noPriceYet')}</span>
                }
                const lowest = Math.min(...prices)
                return prices.some((price) => price !== lowest) ? t('priceFrom', { price: formatCurrency(lowest) }) : formatCurrency(lowest)
              },
            },
            { key: 'status', header: t('status', { ns: 'common' }), render: (product) => (
              <div className="flex flex-col items-start gap-1">
                <StatusBadge value={t(`statusValues.${product.status}`, { defaultValue: product.status })} />
                {product.shopOnly ? <span className="text-xs text-slate-500">{t('shopOnly')}</span> : null}
              </div>
            ) },
            { key: 'variants', header: t('variantsCount'), render: (product) => product.variants.length },
            {
              key: 'actions',
              header: t('actions', { ns: 'common' }),
              render: (product) => (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/products/${product.id}`}>{t('view', { ns: 'common' })}</Link>
                  </Button>
                  {permissions.canManageProducts ? (
                    <>
                      <Button size="sm" variant="ghost" asChild>
                        <Link to={`/products/${product.id}/edit`}>{t('edit', { ns: 'common' })}</Link>
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setArchivingProductId(product.id)}>
                        {t('archive', { ns: 'common' })}
                      </Button>
                    </>
                  ) : null}
                </div>
              ),
            },
          ]}
          items={products}
          empty={
            <EmptyState
              title={t('noProductsTitle')}
              description={t('noProductsDescription')}
              action={permissions.canManageProducts ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild>
                    <Link to="/master-catalog">{t('importFromMaster')}</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/products/new">
                      <Plus className="h-4 w-4" />
                      {t('addProduct')}
                    </Link>
                  </Button>
                </div>
              ) : undefined}
            />
          }
          rowKey={(product) => product.id}
        />
      </div>
      <PaginationControls pagination={productsQuery.data?.pagination} onPageChange={setPage} />

      <ConfirmDialog
        open={Boolean(archivingProductId)}
        onOpenChange={(open) => !open && setArchivingProductId(null)}
        title={t('archiveTitle')}
        description={t('archiveDescription')}
        confirmLabel={t('archive', { ns: 'common' })}
        onConfirm={async () => {
          if (!archivingProductId) return
          try {
            await deleteProductMutation.mutateAsync(archivingProductId)
            toast.success(t('archivedSuccess'))
            setArchivingProductId(null)
          } catch (error) {
            toast.error(parseApiError(error).message || t('archiveFailed'))
          }
        }}
      />
    </div>
  )
}
