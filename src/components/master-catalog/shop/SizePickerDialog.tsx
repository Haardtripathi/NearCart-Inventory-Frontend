import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge, Button, Checkbox, Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui'
import { itemSizes, type CatalogSize } from '@/features/catalog-cart/catalog-cart.logic'
import { cn, formatCurrency, getDisplayName } from '@/lib/utils'
import type { MasterCatalogItem } from '@/types/masterCatalog'
import { CatalogPhoto } from './CatalogPhoto'

/** All sizes of one item. Ticks go straight into the cart, so closing the dialog never loses any. */
export function SizePickerDialog({
  item,
  open,
  onClose,
  pickedKeys,
  canAdd,
  onPick,
  onUnpick,
}: {
  item: MasterCatalogItem | null
  open: boolean
  onClose: () => void
  pickedKeys: Set<string>
  canAdd: boolean
  onPick: (item: MasterCatalogItem, sizes: CatalogSize[]) => void
  onUnpick: (lineKeys: string[]) => void
}) {
  const { t } = useTranslation('masterCatalog')

  if (!item) {
    return null
  }

  const name = getDisplayName(item, item.canonicalName)
  const sizes = itemSizes(item)
  const free = sizes.filter((size) => !size.inShop)
  const picked = free.filter((size) => pickedKeys.has(size.key))
  const allPicked = free.length > 0 && picked.length === free.length

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-w-lg flex-col overflow-hidden">
        <DialogHeader className="pr-10">
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>
            {[item.defaultBrandName, item.category ? getDisplayName(item.category) : null].filter(Boolean).join(' · ') || t('shop.sizes')}
          </DialogDescription>
        </DialogHeader>
        <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">{t(canAdd && free.length > 0 ? 'shop.tickSizes' : 'shop.sizes')}</p>
          {canAdd && free.length > 1 ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (allPicked ? onUnpick(free.map((size) => size.key)) : onPick(item, free))}
            >
              {t(allPicked ? 'shop.clearAll' : 'shop.tickAll')}
            </Button>
          ) : null}
        </div>
        <ul className="-mx-1 min-h-0 flex-1 space-y-2 overflow-y-auto px-1 pb-1">
          {sizes.map((size) => {
            const checked = pickedKeys.has(size.key)
            const selectable = canAdd && !size.inShop
            return (
              <li key={size.key}>
                <label
                  className={cn(
                    'flex items-center gap-3 rounded-md border p-2.5 transition',
                    checked ? 'border-primary bg-accent/60' : 'border-slate-200',
                    selectable ? 'cursor-pointer hover:border-slate-300' : '',
                  )}
                >
                  <CatalogPhoto src={size.imageUrl} name={name} className="h-14 w-14 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-slate-900">{size.label ?? name}</span>
                    <span className="block text-sm text-slate-500">
                      {size.mrp === null ? t('shop.noMrp') : t('shop.mrp', { price: formatCurrency(size.mrp) })}
                    </span>
                  </span>
                  {size.inShop ? (
                    <Badge tone="success" className="shrink-0 normal-case tracking-normal">
                      <Check className="mr-1 h-3.5 w-3.5" />
                      {t('shop.inShop')}
                    </Badge>
                  ) : canAdd ? (
                    <Checkbox
                      className="h-6 w-6"
                      checked={checked}
                      onCheckedChange={(next) => (next ? onPick(item, [size]) : onUnpick([size.key]))}
                    />
                  ) : null}
                </label>
              </li>
            )
          })}
        </ul>
        <div className="pt-4">
          {canAdd ? null : <p className="mb-3 text-sm text-slate-500">{t('shop.staffNotice')}</p>}
          <DialogClose asChild>
            <Button className="w-full">{picked.length > 0 ? t('shop.donePicked', { count: picked.length }) : t('shop.done')}</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}
