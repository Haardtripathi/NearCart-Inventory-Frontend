import type { Product, ProductVariant } from '@/types/product'

export type LooseUnit = 'KG' | 'L'
export interface LooseState {
  unit: LooseUnit | null
  sizes: number[]
}

/** Sizes a shop can offer next to the full 1 kg (or 1 L). */
export const LOOSE_SIZES = [0.05, 0.1, 0.25, 0.5, 1.5, 2, 5, 10]

/** The same names the server gives: 0.25 → "250 g", 2 → "2 kg". */
export function looseSizeName(unit: LooseUnit, size: number) {
  if (size < 1) return `${Math.round(size * 1000)} ${unit === 'KG' ? 'g' : 'ml'}`
  return `${size} ${unit === 'KG' ? 'kg' : 'L'}`
}

/** What customers pay for a size: whole rupees, at least ₹1 (as on the server). */
export const looseSizePrice = (fullPrice: number, size: number) => Math.max(1, Math.round(fullPrice * size))

export const isLoose = (product: Pick<Product, 'variants'> | null | undefined) => Boolean(product?.variants.some((variant) => variant.stockVariantId))

/** The size that holds price and stock: 1 kg for loose goods, else the first one. */
export const mainVariant = (product: Pick<Product, 'variants'>): ProductVariant | undefined =>
  isLoose(product) ? product.variants.find((variant) => !variant.stockVariantId) : product.variants[0]

export function looseStateOf(product: Product | null | undefined): LooseState {
  if (!product || !isLoose(product)) return { unit: null, sizes: [] }
  return {
    unit: product.trackMethod === 'VOLUME' ? 'L' : 'KG',
    sizes: product.variants.flatMap((variant) => (variant.stockVariantId ? [Number(variant.stockFactor)] : [])).sort((a, b) => a - b),
  }
}
