import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, Popover, PopoverContent, PopoverTrigger } from '@/components/ui'
import { cn } from '@/lib/utils'
import type { MasterCatalogBrand } from '@/types/masterCatalog'

const brandLabel = (brand: MasterCatalogBrand) => brand.displayName?.trim() || brand.name

/** Brands with how many items each has. Searchable: a big shop type has hundreds. */
export function BrandPicker({ brands, value, onChange }: { brands: MasterCatalogBrand[]; value: string; onChange: (brand: string) => void }) {
  const { t } = useTranslation('masterCatalog')
  const [open, setOpen] = useState(false)
  const selected = brands.find((brand) => brand.name === value)
  const choose = (next: string) => {
    onChange(next)
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="h-11 w-full justify-between font-medium" role="combobox" aria-expanded={open}>
          <span className="truncate">{value ? (selected ? brandLabel(selected) : value) : t('shop.allBrands')}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command>
          <CommandInput placeholder={t('shop.searchBrands')} />
          <CommandList>
            <CommandEmpty>{t('shop.noBrands')}</CommandEmpty>
            <CommandGroup>
              <CommandItem value={t('shop.allBrands')} onSelect={() => choose('')}>
                <Check className={cn('mr-2 h-4 w-4', value ? 'opacity-0' : '')} />
                {t('shop.allBrands')}
              </CommandItem>
              {brands.map((brand) => (
                <CommandItem key={brand.name} value={`${brandLabel(brand)} ${brand.name}`} onSelect={() => choose(brand.name)}>
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', value === brand.name ? '' : 'opacity-0')} />
                  <span className="flex-1 truncate">{brandLabel(brand)}</span>
                  <span className="ml-2 text-xs text-slate-500">{brand.itemCount}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
