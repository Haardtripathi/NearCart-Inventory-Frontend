import { Check, Plus } from 'lucide-react'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge, Button } from '@/components/ui'
import { itemSizes, type CatalogSize } from '@/features/catalog-cart/catalog-cart.logic'
import { cn, formatCurrency, getDisplayName } from '@/lib/utils'
import type { MasterCatalogItem } from '@/types/masterCatalog'
import { CatalogPhoto } from './CatalogPhoto'

const SIZES_SHOWN = 3

/** One catalog item: photo, brand, name, sizes, and how much of it the shop has or has picked. */
export const CatalogItemCard = memo(function CatalogItemCard({
  item,
  pickedCount,
  canAdd,
  onOpen,
  onToggleOnly,
}: {
  item: MasterCatalogItem
  pickedCount: number
  canAdd: boolean
  onOpen: (item: MasterCatalogItem) => void
  /** One click on the button of an item that comes in a single size. */
  onToggleOnly: (item: MasterCatalogItem, size: CatalogSize) => void
}) {
  const { t } = useTranslation('masterCatalog')
  const sizes = itemSizes(item)
  const name = getDisplayName(item, item.canonicalName)
  const labels = sizes.map((size) => size.label).filter(Boolean)
  const prices = sizes.map((size) => size.mrp).filter((mrp): mrp is number => mrp !== null)
  const [from, to] = [Math.min(...prices), Math.max(...prices)]
  const inShop = sizes.filter((size) => size.inShop).length
  const allInShop = sizes.length > 0 && inShop === sizes.length
  const picked = pickedCount > 0
  const onlySize = sizes.length === 1 ? sizes[0] : null

  return (
    <article
      className={cn(
        'flex flex-col rounded-md border bg-white p-3 shadow-[0_3px_12px_rgba(15,23,42,0.04)] transition',
        picked ? 'border-primary' : 'border-slate-200 hover:border-slate-300',
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="flex flex-1 cursor-pointer flex-col rounded-md text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
      >
        <CatalogPhoto src={item.defaultImageUrl ?? sizes[0]?.imageUrl} name={name} className="aspect-square w-full sm:aspect-[5/4]" />
        {item.defaultBrandName ? (
          <span className="mt-3 text-xs font-semibold text-slate-500">{item.defaultBrandName}</span>
        ) : (
          <span className="mt-3" />
        )}
        <span className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900">{name}</span>
        {labels.length > 0 ? (
          <span className="mt-1 text-[0.8rem] leading-5 text-slate-500">
            {labels.slice(0, SIZES_SHOWN).join(', ')}
            {labels.length > SIZES_SHOWN ? ` ${t('shop.moreSizes', { count: labels.length - SIZES_SHOWN })}` : ''}
          </span>
        ) : null}
        {prices.length > 0 ? (
          <span className="mt-1 text-[0.8rem] font-semibold text-slate-700">
            {from === to
              ? t('shop.mrp', { price: formatCurrency(from) })
              : t('shop.mrpRange', { from: formatCurrency(from), to: formatCurrency(to) })}
          </span>
        ) : null}
      </button>
      <div className="mt-3 space-y-2">
        {inShop > 0 ? (
          <Badge tone="success" className="shrink-0 normal-case tracking-normal">
            <Check className="mr-1 h-3.5 w-3.5" />
            {allInShop ? t('shop.inShop') : t('shop.someInShop', { count: inShop, total: sizes.length })}
          </Badge>
        ) : null}
        {!canAdd || allInShop || sizes.length === 0 ? (
          <Button variant="outline" size="sm" className="w-full" onClick={() => onOpen(item)}>
            {t('shop.view')}
          </Button>
        ) : (
          <Button
            variant={picked ? 'default' : 'outline'}
            size="sm"
            className="w-full"
            aria-pressed={onlySize ? picked : undefined}
            aria-label={`${onlySize ? t(picked ? 'shop.added' : 'shop.add') : picked ? t('shop.picked', { count: pickedCount }) : t('shop.choose')}: ${name}`}
            onClick={() => (onlySize ? onToggleOnly(item, onlySize) : onOpen(item))}
          >
            {picked ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {onlySize ? t(picked ? 'shop.added' : 'shop.add') : picked ? t('shop.picked', { count: pickedCount }) : t('shop.choose')}
          </Button>
        )}
      </div>
    </article>
  )
})
