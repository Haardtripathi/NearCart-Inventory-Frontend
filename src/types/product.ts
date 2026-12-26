import type {
  Brand,
  Category,
  Industry,
  LocalizedRecord,
  Nullable,
  ProductStatus,
  ProductType,
  TaxRate,
  TrackMethod,
  TranslationInput,
  Unit,
  VariantTranslationInput,
} from './common'

export interface ProductVariant extends LocalizedRecord {
  id: string
  organizationId?: string
  productId: string
  sku: string
  barcode?: Nullable<string>
  attributes?: Record<string, string> | null
  costPrice: string
  sellingPrice: string
  mrp?: Nullable<string>
  reorderLevel: string
  minStockLevel: string
  maxStockLevel?: Nullable<string>
  weight?: Nullable<string>
  /** Loose goods: the size (1 kg) this one takes its stock and price from, and how much of it (250 g = 0.25). */
  stockVariantId?: Nullable<string>
  stockFactor?: Nullable<string>
  unitId?: Nullable<string>
  unit?: Nullable<Unit>
  isDefault: boolean
  isActive: boolean
  imageUrl?: Nullable<string>
  translations?: VariantTranslationInput[]
  createdAt?: string
  updatedAt?: string
}

export interface Product extends LocalizedRecord {
  id: string
  organizationId?: string
  categoryId?: Nullable<string>
  brandId?: Nullable<string>
  taxRateId?: Nullable<string>
  industryId?: Nullable<string>
  masterCatalogItemId?: Nullable<string>
  slug: string
  productType: ProductType
  sourceType: 'MANUAL' | 'MASTER_TEMPLATE'
  status: ProductStatus
  hasVariants: boolean
  trackInventory: boolean
  allowBackorder: boolean
  allowNegativeStock: boolean
  /** Sold at the counter only: customers don't see it on NearCart. Absent on an older server. */
  shopOnly?: boolean
  /** Most of each size in one NearCart order; null = no limit. */
  maxPerOrder?: number | null
  /** The mark on the pack; null = not food, or the shop didn't say. */
  foodType?: 'VEG' | 'NON_VEG' | null
  /** Photos after the main one. */
  morePhotos?: string[] | null
  /** Set when NearCart can never sell it, whatever the shop chooses. */
  notSoldOnline?: 'TOBACCO' | 'ALCOHOL' | 'MEDICINE' | null
  trackMethod: TrackMethod
  primaryUnitId?: Nullable<string>
  primaryUnit?: Nullable<Unit>
  imageUrl?: Nullable<string>
  tags?: string[] | Record<string, unknown> | null
  customFields?: unknown
  metadata?: unknown
  translations?: TranslationInput[]
  category?: Nullable<Category>
  brand?: Nullable<Brand>
  taxRate?: Nullable<TaxRate>
  industry?: Nullable<Industry>
  masterCatalogItem?: Nullable<{
    id: string
    code: string
    slug: string
    canonicalName: string
  }>
  variants: ProductVariant[]
  createdAt?: string
  updatedAt?: string
}

export interface ProductQuery {
  page?: number
  limit?: number
  search?: string
  status?: ProductStatus
  categoryId?: string
  brandId?: string
  hasVariants?: boolean
}

export interface ProductVariantPayload {
  id?: string
  name?: string
  sku: string
  barcode?: string | null
  attributes?: Record<string, string>
  costPrice: string | number
  sellingPrice: string | number
  mrp?: string | number | null
  reorderLevel?: string | number
  minStockLevel?: string | number
  maxStockLevel?: string | number | null
  weight?: string | number | null
  unitId?: string | null
  isDefault?: boolean
  isActive?: boolean
  imageUrl?: string | null
  customFields?: unknown
  metadata?: unknown
  translations?: VariantTranslationInput[]
}

export interface ProductPayload {
  categoryId?: string | null
  brandId?: string | null
  taxRateId?: string | null
  industryId?: string | null
  name: string
  slug?: string
  description?: string | null
  productType: ProductType
  status?: ProductStatus
  hasVariants?: boolean
  trackInventory?: boolean
  allowBackorder?: boolean
  allowNegativeStock?: boolean
  shopOnly?: boolean
  /** Most of each size in one NearCart order; null = no limit. */
  maxPerOrder?: number | null
  foodType?: 'VEG' | 'NON_VEG' | null
  morePhotos?: string[]
  trackMethod?: TrackMethod
  primaryUnitId?: string | null
  imageUrl?: string | null
  tags?: string[] | null
  customFields?: unknown
  metadata?: unknown
  translations?: TranslationInput[]
  defaultVariant?: ProductVariantPayload
  variants?: ProductVariantPayload[]
}
