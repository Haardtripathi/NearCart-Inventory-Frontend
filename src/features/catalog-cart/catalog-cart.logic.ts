import type {
  CatalogCartLine,
  CatalogImportLine,
  MasterCatalogCategory,
  MasterCatalogItem,
  MasterCatalogVariantTemplate,
} from '@/types/masterCatalog'
import { getDisplayName } from '@/lib/utils'

// Pure rules of the "add to my shop" cart: no React, no network. The Partner app follows the same ones.

export type CartNumberField = 'sellingPrice' | 'mrp' | 'costPrice' | 'openingStock'

export function cartLineKey(masterItemId: string, variantTemplateId: string | null) {
  return `${masterItemId}:${variantTemplateId ?? ''}`
}

/** A number typed or sent as text; null for blank, zero or anything that isn't a number. */
export function positiveNumber(value: string | number | null | undefined) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return null
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

/** Catalog decimals arrive as "30.000"; an input should show "30". */
function plainNumber(value: string | number | null | undefined) {
  const parsed = positiveNumber(value)
  return parsed === null ? '' : String(Math.round(parsed * 100) / 100)
}

/** Keeps digits and one dot while typing, with at most `decimals` digits after it. */
export function cleanNumberInput(text: string, decimals: number) {
  const cleaned = text.replace(/,/g, '.').replace(/[^\d.]/g, '')

  if (decimals === 0) {
    return cleaned.replace(/\..*$/, '').slice(0, 7)
  }

  const [whole = '', ...rest] = cleaned.split('.')
  return rest.length === 0 ? whole.slice(0, 7) : `${whole.slice(0, 7)}.${rest.join('').slice(0, decimals)}`
}

/* ------------------------------------------------------------------------------ items and sizes */

export interface CatalogSize {
  key: string
  variantTemplateId: string | null
  /** Null when the item has no sizes to tell apart. */
  label: string | null
  mrp: number | null
  imageUrl: string | null
  inShop: boolean
  template: MasterCatalogVariantTemplate | null
}

function sizeLabel(item: MasterCatalogItem, template: MasterCatalogVariantTemplate) {
  const name = getDisplayName(template, '')

  if (name && !/^(default|standard)$/i.test(name) && name.toLowerCase() !== getDisplayName(item, item.canonicalName).toLowerCase()) {
    return name
  }

  const weight = positiveNumber(template.weight)
  return weight && template.unitCode ? `${weight} ${template.unitCode}` : null
}

/** What a shop can tick for this item: its active sizes, or the item itself when it has none. */
export function itemSizes(item: MasterCatalogItem): CatalogSize[] {
  if (item.variantTemplates.length === 0) {
    return [
      {
        key: cartLineKey(item.id, null),
        variantTemplateId: null,
        label: null,
        mrp: null,
        imageUrl: item.defaultImageUrl ?? null,
        inShop: Boolean(item.inShop),
        template: null,
      },
    ]
  }

  return item.variantTemplates
    .filter((template) => template.isActive)
    .map((template) => ({
      key: cartLineKey(item.id, template.id),
      variantTemplateId: template.id,
      label: sizeLabel(item, template),
      mrp: positiveNumber(template.defaultMrp),
      imageUrl: template.imageUrl ?? item.defaultImageUrl ?? null,
      inShop: Boolean(item.inShop?.variantTemplateIds.includes(template.id)),
      template,
    }))
}

export function buildCartLine(item: MasterCatalogItem, size: CatalogSize): CatalogCartLine {
  const suggested = positiveNumber(size.template?.defaultSellingPrice)

  return {
    key: size.key,
    masterItemId: item.id,
    variantTemplateId: size.variantTemplateId,
    itemName: getDisplayName(item, item.canonicalName),
    sizeName: size.label,
    brand: item.defaultBrandName ?? null,
    imageUrl: size.imageUrl,
    // A suggested price that breaks the rules is worse than none.
    sellingPrice:
      suggested !== null && suggested >= 1 && (size.mrp === null || suggested <= size.mrp) ? plainNumber(suggested) : '',
    mrp: plainNumber(size.mrp),
    costPrice: plainNumber(size.template?.defaultCostPrice),
    openingStock: '',
    stockUnit: item.defaultTrackMethod !== 'PIECE' ? item.defaultUnitCode ?? null : null,
  }
}

export function cartLineTitle(line: CatalogCartLine) {
  return [line.itemName, line.sizeName].filter(Boolean).join(' · ')
}

/** Categories worth showing: active and with items in them. */
export function categoriesWithItems(categories: MasterCatalogCategory[] | undefined) {
  return (categories ?? []).filter((category) => category.isActive && category.itemCount !== 0)
}

/* --------------------------------------------------------------------------------------- checks */

export type LineProblem = { code: 'missingPrice' } | { code: 'priceTooLow' } | { code: 'aboveMrp'; mrp: number }

/** What stops this line from being added, or null when it is ready. */
export function lineProblem(line: CatalogCartLine): LineProblem | null {
  const price = positiveNumber(line.sellingPrice)
  const mrp = positiveNumber(line.mrp)

  if (price === null) {
    return { code: 'missingPrice' }
  }

  if (price < 1) {
    return { code: 'priceTooLow' }
  }

  return mrp !== null && price > mrp ? { code: 'aboveMrp', mrp } : null
}

export function toImportLine(line: CatalogCartLine): CatalogImportLine {
  return {
    masterItemId: line.masterItemId,
    variantTemplateId: line.variantTemplateId,
    sellingPrice: Number(line.sellingPrice),
    mrp: positiveNumber(line.mrp),
    costPrice: positiveNumber(line.costPrice),
    openingStock: positiveNumber(line.openingStock) ?? 0,
  }
}

/* -------------------------------------------------------------------------------------- set all */

export type SetAllAction = { type: 'mrp' } | { type: 'mrpMinus'; percent: number } | { type: 'stock'; amount: string }

export interface SetAllChange {
  key: string
  field: 'sellingPrice' | 'openingStock'
  from: string
  to: string
  line: CatalogCartLine
}

/** What a "set all" would change, so it can be shown before it is applied. */
export function previewSetAll(lines: CatalogCartLine[], action: SetAllAction, onlyEmpty: boolean) {
  const changes: SetAllChange[] = []
  /** Lines left alone because they have no MRP to work from. */
  let withoutMrp = 0

  for (const line of lines) {
    const field = action.type === 'stock' ? 'openingStock' : 'sellingPrice'

    if (onlyEmpty && positiveNumber(line[field]) !== null) {
      continue
    }

    let to: string

    if (action.type === 'stock') {
      to = action.amount
    } else {
      const mrp = positiveNumber(line.mrp)

      if (mrp === null || mrp < 1) {
        withoutMrp += 1
        continue
      }

      // Whole rupees, never below ₹1 and never above the MRP.
      to = action.type === 'mrp'
        ? String(mrp)
        : String(Math.min(mrp, Math.max(1, Math.round(mrp * (1 - action.percent / 100)))))
    }

    if (to !== line[field]) {
      changes.push({ key: line.key, field, from: line[field], to, line })
    }
  }

  return { changes, withoutMrp }
}

/* ------------------------------------------------------------------------------------- barcodes */

/** Digits of a typed or scanned barcode, or null when it can't be one (EAN-8 to ITF-14). */
export function normalizeBarcode(text: string) {
  const code = text.replace(/[\s-]/g, '')
  return /^\d{8,14}$/.test(code) ? code : null
}
