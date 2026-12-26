import { useEffect, useMemo, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch, type Control } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { Trash2 } from 'lucide-react'

import { useIndustriesQuery, useTaxRatesQuery, useUnitsQuery } from '@/features/meta/meta.api'
import {
  useCreateProductMutation,
  useCreateVariantMutation,
  useDeleteVariantMutation,
  useProductQuery,
  useUpdateProductMutation,
  useUpdateVariantMutation,
  useSetLooseSizesMutation,
} from '@/features/products/products.api'
import { CheckboxField, ControlledSelect, DirtyStatePrompt, FormField, KeyValueEditor, TranslationFields } from '@/components/forms'
import { MorePhotosField } from '@/components/forms/MorePhotosField'
import { ImageUploadField } from '@/components/forms/ImageUploadField'
import { LooseSizesField } from '@/components/inventory/LooseSizesField'
import { BranchSelector, BrandSelector } from '@/components/inventory/selectors'
import { useBranchesQuery } from '@/features/branches/branches.api'
import { useCreateAdjustmentMutation } from '@/features/inventory/inventory.api'
import { useCategoryOptions } from '@/features/categories/categories.api'
import { DisclosurePanel, ErrorState, LoadingState, PageHeader, SectionCard } from '@/components/common'
import { Button, Input, Textarea } from '@/components/ui'
import { IndustryDialog } from '@/components/platform/IndustryDialog'
import { useActiveOrganizationContext } from '@/hooks/useActiveOrganizationContext'
import { usePermissions } from '@/hooks/usePermissions'
import { useOrgStore } from '@/store/org.store'
import { isLoose, looseSizeName, looseStateOf, type LooseState } from '@/lib/looseSizes'
import { getDisplayName, parseApiError, failed } from '@/lib/utils'
import { PRODUCT_STATUSES, PRODUCT_TYPES, TRACK_METHODS, type TranslationInput, type VariantTranslationInput } from '@/types/common'
import type { ProductVariantPayload } from '@/types/product'

const variantSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().optional(),
  sku: z.string().trim().optional().default(''),
  barcode: z.string().trim().optional(),
  costPrice: z.coerce.number().min(0),
  sellingPrice: z.coerce.number().min(0),
  mrp: z.coerce.number().nullable().optional(),
  reorderLevel: z.coerce.number().min(0).default(0),
  minStockLevel: z.coerce.number().min(0).default(0),
  maxStockLevel: z.coerce.number().nullable().optional(),
  weight: z.coerce.number().nullable().optional(),
  unitId: z.string().trim().optional(),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  imageUrl: z.string().trim().optional(),
  translations: z.array(z.custom<VariantTranslationInput>()).default([]),
  attributes: z.record(z.string(), z.string()).default({}),
})

const productSchema = z.object({
  categoryId: z.string().trim().optional(),
  brandId: z.string().trim().optional(),
  taxRateId: z.string().trim().optional(),
  industryId: z.string().trim().optional(),
  name: z.string().trim().min(1),
  slug: z.string().trim().optional(),
  description: z.string().trim().optional(),
  productType: z.enum(PRODUCT_TYPES),
  status: z.enum(PRODUCT_STATUSES).default('ACTIVE'),
  trackInventory: z.boolean().default(true),
  allowBackorder: z.boolean().default(false),
  allowNegativeStock: z.boolean().default(false),
  shopOnly: z.boolean().default(false),
  foodType: z.enum(['VEG', 'NON_VEG', '']).default(''),
  morePhotos: z.array(z.string()).default([]),
  maxPerOrder: z.string().trim().regex(/^([1-9]\d{0,2})?$/, 'A number from 1 to 999, or leave it empty').default(''),
  trackMethod: z.enum(TRACK_METHODS).default('PIECE'),
  primaryUnitId: z.string().trim().optional(),
  imageUrl: z.string().trim().optional(),
  tags: z.string().trim().optional(),
  translations: z.array(z.custom<TranslationInput>()).default([]),
  variants: z.array(variantSchema).min(1),
}).superRefine((product, context) => {
  // The price starts at 0, and a ₹0 product would really be sold for nothing.
  if (product.productType === 'RAW_MATERIAL') return
  product.variants.forEach((variant, index) => {
    const message =
      variant.sellingPrice <= 0
        ? 'Enter the selling price'
        : variant.mrp && variant.sellingPrice > variant.mrp
          ? `Can't be more than the MRP (₹${variant.mrp}).`
          : null
    if (message) context.addIssue({ code: 'custom', path: ['variants', index, 'sellingPrice'], message })
  })
})

type ProductFormValues = z.input<typeof productSchema>

function VariantEditor({
  control,
  index,
  onRemove,
  units,
  productName,
  canRemove,
  isEdit,
  simple,
  onAddUnit,
}: {
  control: Control<ProductFormValues>
  index: number
  onRemove: () => void
  units: Array<{ id: string; name: string }>
  productName: string
  canRemove: boolean
  isEdit: boolean
  /** The product's only variant: just price and pack, no variant controls. */
  simple: boolean
  onAddUnit?: () => void
}) {
  const { t } = useTranslation(['products', 'common', 'units'])
  const variantName = useWatch({
    control,
    name: `variants.${index}.name`,
  })
  const [sellingPrice, mrp] = useWatch({ control, name: [`variants.${index}.sellingPrice`, `variants.${index}.mrp`] }).map(Number)
  // A slipped digit ("5" for 50) is the usual reason for a price far below the MRP.
  const lowPrice = sellingPrice! > 0 && sellingPrice! * 2 < mrp!
  const sku = useWatch({
    control,
    name: `variants.${index}.sku`,
  })
  const variantTranslations = useWatch({
    control,
    name: `variants.${index}.translations`,
  })
  const hasVariantTranslations = Boolean(variantTranslations?.some((translation) => translation.name?.trim()))
  const [showTranslations, setShowTranslations] = useState(false)
  const [translationsDismissed, setTranslationsDismissed] = useState(false)
  const variantTranslationsOpen = showTranslations || (hasVariantTranslations && !translationsDismissed)
  const generatedSkuPreview = generateVariantSku(productName, variantName, index)

  return (
    <div className="space-y-4 rounded-md border border-slate-200 bg-slate-50/80 p-4">
      {simple ? null : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">{t('variantLabel', { index: index + 1 })}</p>
          <Button type="button" variant="ghost" onClick={onRemove} disabled={!canRemove} aria-label={`${t('variantLabel', { index: index + 1 })}: ${t('delete', { ns: 'common' })}`}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Controller control={control} name={`variants.${index}.name`} render={({ field }) => (
          <FormField label={t('packSize')} description={t('packSizeHint')}>
            <Input placeholder={t('packSizePlaceholder')} {...field} />
          </FormField>
        )} />
        <Controller control={control} name={`variants.${index}.sku`} render={({ field, fieldState }) => (
          <FormField
            label={t('sku')}
            description={sku?.trim() ? 'Edit this SKU if you need a custom code.' : `Will save as ${generatedSkuPreview} if left blank.`}
            error={fieldState.error?.message}
          >
            <Input placeholder={t('autoGeneratedSku', { defaultValue: 'Auto-generated if left blank' })} {...field} />
          </FormField>
        )} />
        <FormField label={t('unit')}>
          <ControlledSelect
            control={control}
            name={`variants.${index}.unitId` as const}
            placeholder={t('inheritProductUnit')}
            emptyOptionLabel={t('inheritProductUnit')}
            options={units.map((unit) => ({
              value: unit.id,
              label: unit.name,
            }))}
            addActionLabel={onAddUnit ? t('addUnit', { ns: 'units' }) : undefined}
            onAddAction={onAddUnit}
          />
        </FormField>
        <Controller control={control} name={`variants.${index}.costPrice`} render={({ field, fieldState }) => (
          <FormField label={t('costPrice')} error={fieldState.error?.message} required>
            <Input step="0.01" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
          </FormField>
        )} />
        <Controller control={control} name={`variants.${index}.sellingPrice`} render={({ field, fieldState }) => (
          <FormField label={t('sellingPrice')} description={lowPrice ? 'Less than half of the MRP. Is it right?' : undefined} error={fieldState.error?.message} required>
            <Input step="0.01" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
          </FormField>
        )} />
        <Controller control={control} name={`variants.${index}.mrp`} render={({ field }) => (
          <FormField label={t('mrp')}>
            <Input step="0.01" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
          </FormField>
        )} />
      </div>
      {simple ? null : (
        <div className="grid gap-3 md:grid-cols-2">
          <Controller
            control={control}
            name={`variants.${index}.isDefault`}
            render={({ field }) => (
              <CheckboxField
                checked={Boolean(field.value)}
                label={t('defaultVariant')}
                onCheckedChange={field.onChange}
              />
            )}
          />
          <Controller
            control={control}
            name={`variants.${index}.isActive`}
            render={({ field }) => (
              <CheckboxField
                checked={Boolean(field.value)}
                label={t('active', { ns: 'common' })}
                onCheckedChange={field.onChange}
              />
            )}
          />
        </div>
      )}
      <DisclosurePanel
        title={t('moreDetails')}
        description={t('moreDetailsDescription')}
        defaultOpen={isEdit && !simple}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Controller control={control} name={`variants.${index}.barcode`} render={({ field }) => (
            <FormField label={t('barcode')}>
              <Input {...field} />
            </FormField>
          )} />
          <Controller control={control} name={`variants.${index}.weight`} render={({ field }) => (
            <FormField label={t('weight')}>
              <Input step="0.001" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
            </FormField>
          )} />
          <Controller control={control} name={`variants.${index}.reorderLevel`} render={({ field }) => (
            <FormField label={t('reorderLevel')}>
              <Input step="0.001" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
            </FormField>
          )} />
          <Controller control={control} name={`variants.${index}.minStockLevel`} render={({ field }) => (
            <FormField label={t('minStock')}>
              <Input step="0.001" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
            </FormField>
          )} />
          <Controller control={control} name={`variants.${index}.maxStockLevel`} render={({ field }) => (
            <FormField label={t('maxStock')}>
              <Input step="0.001" type="number" value={field.value == null ? '' : String(field.value)} onChange={field.onChange} onBlur={field.onBlur} name={field.name} ref={field.ref} />
            </FormField>
          )} />
          <Controller control={control} name={`variants.${index}.imageUrl`} render={({ field }) => (
            <FormField label={t('imageUrl')} className="sm:col-span-2 xl:col-span-4">
              <ImageUploadField label={t('productImage')} value={field.value} onChange={field.onChange} scope="product" />
            </FormField>
          )} />
        </div>
        <Controller
          control={control}
          name={`variants.${index}.attributes`}
          render={({ field }) => (
            <FormField className="mt-4" label={t('attributes')}>
              <KeyValueEditor value={field.value} onChange={field.onChange} />
            </FormField>
          )}
        />
      </DisclosurePanel>
      {simple && !variantTranslationsOpen ? null : (
        <div className="rounded-md border border-dashed border-slate-200 bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-900">{t('variantLanguageOverrides')}</p>
              <p className="text-xs leading-5 text-slate-500">{t('autoLanguageFallback')}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (variantTranslationsOpen) {
                  setShowTranslations(false)
                  setTranslationsDismissed(true)
                  return
                }

                setShowTranslations(true)
                setTranslationsDismissed(false)
              }}
            >
              {variantTranslationsOpen ? t('hideLanguageOverrides') : t('showLanguageOverrides')}
            </Button>
          </div>
          {variantTranslationsOpen ? (
            <Controller
              control={control}
              name={`variants.${index}.translations`}
              render={({ field }) => (
                <FormField className="mt-4" label={t('languageOverrides')}>
                  <TranslationFields value={field.value} onChange={field.onChange} withDescription={false} />
                </FormField>
              )}
            />
          ) : null}
        </div>
      )}
    </div>
  )
}

function normalizeProductTranslations(entries: TranslationInput[] = []) {
  return entries
    .map((translation) => ({
      ...translation,
      name: translation.name?.trim() ?? '',
      description: translation.description?.trim() || undefined,
    }))
    .filter((translation) => translation.name)
}

function normalizeVariantTranslations(entries: VariantTranslationInput[] = []) {
  return entries
    .map((translation) => ({
      ...translation,
      name: translation.name?.trim() ?? '',
    }))
    .filter((translation) => translation.name)
}

function createDefaultVariant() {
  return {
    name: '',
    sku: '',
    barcode: '',
    costPrice: 0,
    sellingPrice: 0,
    mrp: null,
    reorderLevel: 0,
    minStockLevel: 0,
    maxStockLevel: null,
    weight: null,
    unitId: '',
    isDefault: true,
    isActive: true,
    imageUrl: '',
    translations: [],
    attributes: {},
  }
}

function buildSkuSegment(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function generateVariantSku(productName: string, variantName: string | undefined, index: number) {
  const base = buildSkuSegment(productName) || 'PRODUCT'
  const variant = buildSkuSegment(variantName ?? '')
  return variant ? `${base}-${variant}` : `${base}-${index + 1}`
}

function normalizeVariantApiPayload(
  variant: ProductFormValues['variants'][number],
  productName: string,
  index: number,
  loadedTranslations: VariantTranslationInput[] = [],
): ProductVariantPayload {
  // Emptied in the form (the number field then reads 0): cleared on a saved option, left out of a new one.
  const cleared = variant.id ? null : undefined
  return {
    id: variant.id,
    sku: variant.sku?.trim() || generateVariantSku(productName, variant.name, index),
    costPrice: Number(variant.costPrice ?? 0),
    sellingPrice: Number(variant.sellingPrice ?? 0),
    reorderLevel: Number(variant.reorderLevel ?? 0),
    minStockLevel: Number(variant.minStockLevel ?? 0),
    name: variant.name?.trim() || (variant.id ? '' : undefined),
    barcode: variant.barcode?.trim() ?? '',
    attributes: Object.keys(variant.attributes ?? {}).length ? variant.attributes : undefined,
    imageUrl: variant.imageUrl?.trim() ?? '',
    unitId: variant.unitId?.trim() ?? '',
    mrp: Number(variant.mrp) > 0 ? Number(variant.mrp) : cleared,
    maxStockLevel: Number(variant.maxStockLevel) > 0 ? Number(variant.maxStockLevel) : cleared,
    weight: Number(variant.weight) > 0 ? Number(variant.weight) : cleared,
    isDefault: variant.isDefault,
    isActive: variant.isActive,
    // Only what was changed here: sending the loaded ones back would undo a rename.
    translations: normalizeVariantTranslations(variant.translations).filter(
      ({ language, name }) => !loadedTranslations.some((loaded) => loaded.language === language && loaded.name === name),
    ),
  }
}

export function ProductFormPage() {
  const { t } = useTranslation(['products', 'common', 'units'])
  const permissions = usePermissions()
  const { defaultIndustryId } = useActiveOrganizationContext()
  const navigate = useNavigate()
  const { id } = useParams()
  const isEdit = Boolean(id)
  const [removedVariantIds, setRemovedVariantIds] = useState<string[]>([])
  const [openedTranslationKeys, setOpenedTranslationKeys] = useState<Record<string, boolean>>({})
  const [dismissedTranslationKeys, setDismissedTranslationKeys] = useState<Record<string, boolean>>({})
  const [searchParams] = useSearchParams()
  const productQuery = useProductQuery(id)
  const notSoldOnline = productQuery.data?.notSoldOnline ?? null
  const categoryOptions = useCategoryOptions(t('uncategorized', { ns: 'common' }))
  const unitsQuery = useUnitsQuery()
  const taxRatesQuery = useTaxRatesQuery()
  const industriesQuery = useIndustriesQuery()
  const createProductMutation = useCreateProductMutation()
  const updateProductMutation = useUpdateProductMutation()
  const createVariantMutation = useCreateVariantMutation()
  const updateVariantMutation = useUpdateVariantMutation()
  const deleteVariantMutation = useDeleteVariantMutation()
  const [industryDialogOpen, setIndustryDialogOpen] = useState(false)

  const form = useForm({
    resolver: zodResolver(productSchema),
    defaultValues: {
      categoryId: '',
      brandId: '',
      taxRateId: '',
      industryId: '',
      name: '',
      slug: '',
      description: '',
      productType: 'SIMPLE',
      status: 'ACTIVE',
      trackInventory: true,
      allowBackorder: false,
      allowNegativeStock: false,
      shopOnly: false,
      foodType: '',
      morePhotos: [],
      maxPerOrder: '',
      trackMethod: 'PIECE',
      primaryUnitId: '',
      imageUrl: '',
      tags: '',
      translations: [],
      // A barcode the catalog doesn't know comes along from there (?barcode=…).
      variants: [{ ...createDefaultVariant(), barcode: searchParams.get('barcode') ?? '' }],
    },
  })

  const variantsFieldArray = useFieldArray({
    control: form.control,
    name: 'variants',
  })
  const watchedProductTranslations = useWatch({
    control: form.control,
    name: 'translations',
  })
  const productName = useWatch({
    control: form.control,
    name: 'name',
  })

  const productType = useWatch({
    control: form.control,
    name: 'productType',
  })
  const trackInventory = useWatch({
    control: form.control,
    name: 'trackInventory',
  })

  // A new product starts at zero stock, which customers see as "Out of stock" — so ask here.
  const createAdjustmentMutation = useCreateAdjustmentMutation()
  const [openingStock, setOpeningStock] = useState('')
  const [pickedBranchId, setPickedBranchId] = useState('')
  const activeBranchId = useOrgStore((state) => state.activeBranchId)
  const branchesQuery = useBranchesQuery({ page: 1, limit: 100 })
  const branches = branchesQuery.data?.items ?? []
  const openingBranchId = pickedBranchId || activeBranchId || branches[0]?.id || ''
  const asksOpeningStock =
    !isEdit && productType !== 'VARIABLE' && productType !== 'SERVICE' && Boolean(trackInventory) && permissions.canManageInventory
  const translationVisibilityKey = id ?? 'new'
  const hasProductTranslations = Boolean(watchedProductTranslations?.some((translation) => translation.name?.trim()))
  const productTranslationsOpen =
    (openedTranslationKeys[translationVisibilityKey] ?? false)
    || (hasProductTranslations && !(dismissedTranslationKeys[translationVisibilityKey] ?? false))

  useEffect(() => {
    if (!productQuery.data) {
      return
    }

    form.reset({
      categoryId: productQuery.data.categoryId ?? '',
      brandId: productQuery.data.brandId ?? '',
      taxRateId: productQuery.data.taxRateId ?? '',
      industryId: productQuery.data.industryId ?? '',
      name: productQuery.data.name ?? '',
      slug: productQuery.data.slug,
      description: productQuery.data.description ?? '',
      productType: productQuery.data.productType,
      status: productQuery.data.status,
      trackInventory: productQuery.data.trackInventory,
      allowBackorder: productQuery.data.allowBackorder,
      allowNegativeStock: productQuery.data.allowNegativeStock,
      shopOnly: productQuery.data.shopOnly ?? false,
      foodType: productQuery.data.foodType ?? '',
      morePhotos: productQuery.data.morePhotos ?? [],
      maxPerOrder: productQuery.data.maxPerOrder ? String(productQuery.data.maxPerOrder) : '',
      trackMethod: productQuery.data.trackMethod,
      primaryUnitId: productQuery.data.primaryUnitId ?? '',
      imageUrl: productQuery.data.imageUrl ?? '',
      tags: Array.isArray(productQuery.data.tags) ? productQuery.data.tags.join(', ') : '',
      translations: productQuery.data.translations ?? [],
      // 250 g follows 1 kg, so only 1 kg is edited here.
      variants: productQuery.data.variants.filter((variant) => !variant.stockVariantId).map((variant) => ({
        id: variant.id,
        // A size nobody typed is stored as the product's name.
        name: variant.name === productQuery.data.name ? '' : variant.name ?? '',
        sku: variant.sku,
        barcode: variant.barcode ?? '',
        costPrice: Number(variant.costPrice),
        sellingPrice: Number(variant.sellingPrice),
        mrp: variant.mrp ? Number(variant.mrp) : null,
        reorderLevel: Number(variant.reorderLevel),
        minStockLevel: Number(variant.minStockLevel),
        maxStockLevel: variant.maxStockLevel ? Number(variant.maxStockLevel) : null,
        weight: variant.weight ? Number(variant.weight) : null,
        unitId: variant.unitId ?? '',
        isDefault: variant.isDefault,
        isActive: variant.isActive,
        imageUrl: variant.imageUrl ?? '',
        translations: variant.translations ?? [],
        attributes: Object.fromEntries(
          Object.entries(variant.attributes ?? {}).map(([key, value]) => [key, String(value)]),
        ),
      })),
    })
  }, [form, productQuery.data])

  useEffect(() => {
    if (isEdit || form.formState.isDirty || form.getValues('industryId')) {
      return
    }

    const resolvedDefaultIndustryId = defaultIndustryId && industriesQuery.data?.some((industry) => industry.id === defaultIndustryId)
      ? defaultIndustryId
      : industriesQuery.data?.[0]?.id

    if (resolvedDefaultIndustryId) {
      form.setValue('industryId', resolvedDefaultIndustryId, { shouldDirty: false })
    }
  }, [defaultIndustryId, form, form.formState.isDirty, industriesQuery.data, isEdit])

  // Switching VARIABLE -> SIMPLE only keeps the first variant in the form. Any other variants that
  // already exist on the server (they have an `id`) must be queued for deletion the same way the
  // per-row "Remove" button does (see onRemove below) — otherwise they silently stay active
  // server-side (still reserving/consuming inventory) even though they vanish from this form and
  // never get deleted on submit. Run this from the productType select's own onValueChange (a real
  // event handler) rather than a useEffect reacting to productType/fields.length — calling setState
  // synchronously inside an effect body is exactly the pattern React (and this repo's lint config)
  // warns against, and this only ever needs to run in direct response to the user's own pick.
  const trimVariantsForSimpleType = (nextProductType: string) => {
    if (nextProductType !== 'SIMPLE' || variantsFieldArray.fields.length <= 1) {
      return
    }

    const droppedVariantIds = form
      .getValues('variants')
      .slice(1)
      .map((variant) => variant?.id)
      .filter((variantId): variantId is string => Boolean(variantId))

    if (droppedVariantIds.length) {
      setRemovedVariantIds((current) => [...current, ...droppedVariantIds])
    }

    form.setValue('variants', [form.getValues('variants.0')], { shouldDirty: true })
  }

  // What was clicked here, else what is saved.
  const [looseEdit, setLooseEdit] = useState<LooseState | null>(null)
  const loose = looseEdit ?? looseStateOf(productQuery.data)
  const looseMutation = useSetLooseSizesMutation()
  const savedLoose = isLoose(productQuery.data)
  const listsVariants = productType === 'VARIABLE' && !savedLoose
  const fullPrice = Number(useWatch({ control: form.control, name: 'variants.0.sellingPrice' })) || 0

  const units = useMemo(
    () => unitsQuery.data?.items.map((item) => ({ id: item.id, name: getDisplayName(item, item.name) })) ?? [],
    [unitsQuery.data?.items],
  )

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const selectedVariants = values.productType === 'VARIABLE' ? values.variants : [values.variants[0]]
      const normalizedVariants = selectedVariants.map((variant, index) => normalizeVariantApiPayload(
        variant,
        values.name,
        index,
        productQuery.data?.variants.find((loaded) => loaded.id === variant.id)?.translations,
      ))
      const payload = {
        categoryId: values.categoryId ?? '',
        brandId: values.brandId ?? '',
        taxRateId: values.taxRateId ?? '',
        industryId: values.industryId || undefined,
        name: values.name,
        slug: values.slug || undefined,
        description: values.description ?? '',
        productType: values.productType,
        status: values.status,
        hasVariants: values.productType === 'VARIABLE',
        trackInventory: values.trackInventory,
        allowBackorder: values.allowBackorder,
        allowNegativeStock: values.allowNegativeStock,
        shopOnly: values.shopOnly,
        foodType: values.foodType || null,
        morePhotos: values.morePhotos,
        maxPerOrder: Number(values.maxPerOrder) || null,
        trackMethod: values.trackMethod,
        primaryUnitId: values.primaryUnitId ?? '',
        imageUrl: values.imageUrl ?? '',
        tags: values.tags ? values.tags.split(',').map((tag: string) => tag.trim()).filter(Boolean) : undefined,
        translations: normalizeProductTranslations(values.translations),
      }

      if (!isEdit) {
        const created = await createProductMutation.mutateAsync({
          ...payload,
          defaultVariant: values.productType === 'VARIABLE' ? undefined : normalizedVariants[0],
          variants: values.productType === 'VARIABLE' ? normalizedVariants : undefined,
        })
        const quantity = Number(openingStock)
        const looseSaved = async () => {
          if (!loose.unit || values.productType !== 'SIMPLE') return
          try {
            await looseMutation.mutateAsync({ id: created.id, unit: loose.unit, sizes: loose.sizes })
          } catch (error) {
            toast.error(`The product is saved, but not its sizes. ${parseApiError(error).message}`)
          }
        }
        const variantId = created.variants[0]?.id
        if (asksOpeningStock && quantity > 0 && openingBranchId && variantId) {
          try {
            await createAdjustmentMutation.mutateAsync({
              branchId: openingBranchId,
              variantId,
              quantity,
              direction: 'IN',
              note: 'Opening stock',
            })
          } catch (error) {
            // The product itself is saved; sending the form again would create it twice.
            toast.error(t('openingStockFailed', { reason: parseApiError(error).message }))
            navigate(`/products/${created.id}`)
            return
          }
        }
        await looseSaved()
        toast.success(created.notSoldOnline ? t(`notSoldOnline.${created.notSoldOnline}`) : t('createdSuccess'))
        navigate(`/products/${created.id}`)
        return
      }

      const saved = await updateProductMutation.mutateAsync({ id: id!, payload })

      for (const variantId of removedVariantIds) {
        await deleteVariantMutation.mutateAsync({ productId: id!, variantId })
      }

      for (const variant of normalizedVariants) {
        const variantPayload = variant

        if (variant.id) {
          await updateVariantMutation.mutateAsync({
            productId: id!,
            variantId: variant.id,
            payload: variantPayload,
          })
        } else {
          await createVariantMutation.mutateAsync({
            productId: id!,
            payload: variantPayload,
          })
        }
      }

      if (looseEdit) {
        await looseMutation.mutateAsync({ id: id!, unit: loose.unit ?? 'KG', sizes: loose.sizes })
      }

      toast.success(saved.notSoldOnline ? t(`notSoldOnline.${saved.notSoldOnline}`) : t('updatedSuccess'))
      navigate(`/products/${id}`)
    } catch (error) {
      // Surface the backend's actual reason (e.g. "SKU X already exists", "Cannot edit variants
      // for archived product") instead of a generic message — this save is a sequence of several
      // requests (product, then each removed/updated/created variant), so a specific message is
      // the only way staff can tell what to fix, since an earlier step in the sequence may already
      // have been committed even though the overall save reports failure.
      toast.error(parseApiError(error).message || t('saveFailed'))
    }
  }, () => {
    toast.error(t('fillRequiredFields', { ns: 'common', defaultValue: 'Please fill the required fields.' }))
  })

  if (isEdit && productQuery.isLoading) {
    return <LoadingState label={t('loadingData', { ns: 'common' })} variant="form" />
  }

  // Without this, a failed fetch here (e.g. the product was concurrently archived, or a network
  // blip) would leave the form silently sitting at its blank `useForm` defaults — since the reset
  // in the effect above only ever runs once `productQuery.data` exists — so an edit page would
  // render as if it were a fresh "create product" form, with no indication anything went wrong.
  // The zod-required `name` field happens to block an actual accidental blank-overwrite submit,
  // but the page would still be actively misleading. Match the ErrorState+retry pattern every
  // other detail/edit page in this app already uses for a failed fetch.
  if (isEdit && failed(productQuery)) {
    return <ErrorState description="This product could not be loaded right now." onRetry={() => void productQuery.refetch()} />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <DirtyStatePrompt active={form.formState.isDirty} />
      <PageHeader
        title={isEdit ? t('editTitle') : t('createTitle')}
        description={t('formDescription')}
      />

      {/* stagger-in (see index.css) settles the Basic info / Variants sections and the sticky
          action bar in one after another on mount instead of popping in all at once. */}
      <form className="stagger-in space-y-6" onSubmit={onSubmit}>
        <SectionCard title={t('basicInfoTitle')} description={t('basicInfoDescription')}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <FormField label={t('name')} error={form.formState.errors.name?.message} required>
              <Input {...form.register('name')} />
            </FormField>
            <FormField label={t('productType')} required>
              <ControlledSelect
                control={form.control}
                name="productType"
                disabled={savedLoose}
                options={PRODUCT_TYPES.map((type) => ({ value: type, label: t(`typeValues.${type}`, { defaultValue: type }) }))}
                onValueChange={trimVariantsForSimpleType}
              />
            </FormField>
            <FormField label={t('category', { ns: 'common' })}>
              <ControlledSelect
                control={form.control}
                name="categoryId"
                placeholder={t('noCategory')}
                emptyOptionLabel={t('noCategory')}
                options={categoryOptions}
                addActionLabel={t('addCategory')}
                onAddAction={() => navigate('/categories')}
              />
            </FormField>
            <FormField label={t('brand')}>
              <Controller
                control={form.control}
                name="brandId"
                render={({ field }) => (
                  <BrandSelector
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    placeholder={t('noBrand')}
                    emptyLabel={t('noBrand')}
                    searchPlaceholder={t('searchPlaceholder', { ns: 'brands' })}
                    addActionLabel={t('addBrand')}
                    onAddAction={() => navigate('/brands')}
                  />
                )}
              />
            </FormField>
            <FormField label={t('primaryUnit')}>
              <ControlledSelect
                control={form.control}
                name="primaryUnitId"
                placeholder={t('noPrimaryUnit')}
                emptyOptionLabel={t('noPrimaryUnit')}
                options={unitsQuery.data?.items.map((unit) => ({
                  value: unit.id,
                  label: getDisplayName(unit, unit.name),
                })) ?? []}
                addActionLabel={t('addUnit', { ns: 'units' })}
                onAddAction={() => navigate('/units')}
              />
            </FormField>
            <FormField label={t('imageUrl')} className="sm:col-span-2 xl:col-span-3">
              <Controller
                control={form.control}
                name="imageUrl"
                render={({ field }) => <ImageUploadField label={t('productImage')} value={field.value} onChange={field.onChange} scope="product" />}
              />
            </FormField>
          </div>
          <FormField className="mt-4" label={t('descriptionLabel', { ns: 'common' })}>
            <Textarea {...form.register('description')} />
          </FormField>
          <div className="mt-4">
            <Controller
              control={form.control}
              name="shopOnly"
              render={({ field }) => (
                <CheckboxField
                  checked={Boolean(field.value) || Boolean(notSoldOnline)}
                  disabled={Boolean(notSoldOnline)}
                  label={t('shopOnly')}
                  description={notSoldOnline ? t(`notSoldOnline.${notSoldOnline}`) : t('shopOnlyDescription')}
                  onCheckedChange={field.onChange}
                />
              )}
            />
          </div>
          <FormField className="mt-4 max-w-xs" label="Veg or non-veg" description="The mark on the pack. Eggs are non-veg. Customers can ask to see only veg.">
            <ControlledSelect
              control={form.control}
              name="foodType"
              emptyOptionLabel="Not food / not sure"
              options={[{ value: 'VEG', label: 'Veg' }, { value: 'NON_VEG', label: 'Non-veg' }]}
            />
          </FormField>
          {/* Not a FormField: that is a <label>, and a click on a photo would press its first button. */}
          <div className="mt-4 space-y-2">
            <p className="text-sm font-semibold text-slate-800">More photos</p>
            <p className="text-xs text-slate-500">The back of the pack, what is inside. Up to 5.</p>
            <Controller control={form.control} name="morePhotos" render={({ field }) => <MorePhotosField value={field.value ?? []} onChange={field.onChange} />} />
          </div>
          <FormField className="mt-4 max-w-xs" label={t('maxPerOrder')} description={t('maxPerOrderHint')} error={form.formState.errors.maxPerOrder?.message}>
            <Input inputMode="numeric" placeholder={t('maxPerOrderNone')} {...form.register('maxPerOrder')} />
          </FormField>
          <DisclosurePanel
            className="mt-5"
            title={t('moreSettings')}
            description={t('moreSettingsDescription')}
            defaultOpen={isEdit}
          >
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <FormField label={t('status', { ns: 'common' })} required>
                <ControlledSelect
                  control={form.control}
                  name="status"
                  options={PRODUCT_STATUSES.map((status) => ({ value: status, label: t(`statusValues.${status}`, { defaultValue: status }) }))}
                />
              </FormField>
              <FormField label={t('slug')}>
                <Input {...form.register('slug')} />
              </FormField>
              <FormField label={t('taxRate')}>
                <ControlledSelect
                  control={form.control}
                  name="taxRateId"
                  placeholder={t('noTaxRate')}
                  emptyOptionLabel={t('noTaxRate')}
                  options={taxRatesQuery.data?.items.map((taxRate) => ({
                    value: taxRate.id,
                    label: getDisplayName(taxRate, taxRate.name),
                  })) ?? []}
                />
              </FormField>
              <FormField label={t('industry', { ns: 'common' })}>
                <ControlledSelect
                  control={form.control}
                  name="industryId"
                  placeholder={t('noIndustry')}
                  emptyOptionLabel={t('noIndustry')}
                  options={industriesQuery.data?.map((industry) => ({
                    value: industry.id,
                    label: getDisplayName(industry, t('industry', { ns: 'common' })),
                  })) ?? []}
                  addActionLabel={permissions.canManageMasterPlatform ? t('addIndustry') : undefined}
                  onAddAction={() => setIndustryDialogOpen(true)}
                />
              </FormField>
              <FormField label={t('trackMethod')} required>
                <ControlledSelect
                  control={form.control}
                  name="trackMethod"
                  options={TRACK_METHODS.map((method) => ({ value: method, label: t(`trackMethodValues.${method}`, { defaultValue: method }) }))}
                />
              </FormField>
              <FormField label={t('tags')}>
                <Input placeholder={t('tagsPlaceholder')} {...form.register('tags')} />
              </FormField>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <Controller
                control={form.control}
                name="trackInventory"
                render={({ field }) => (
                  <CheckboxField
                    checked={Boolean(field.value)}
                    label={t('trackInventory')}
                    description={t('trackInventoryDescription')}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
              <Controller
                control={form.control}
                name="allowBackorder"
                render={({ field }) => (
                  <CheckboxField
                    checked={Boolean(field.value)}
                    label={t('allowBackorder')}
                    description={t('allowBackorderDescription')}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
              <Controller
                control={form.control}
                name="allowNegativeStock"
                render={({ field }) => (
                  <CheckboxField
                    checked={Boolean(field.value)}
                    label={t('allowNegativeStock')}
                    description={t('allowNegativeStockDescription')}
                    onCheckedChange={field.onChange}
                  />
                )}
              />
            </div>
            <div className="mt-5 rounded-md border border-dashed border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">{t('languageOverrides')}</p>
                  <p className="text-xs leading-5 text-slate-500">{t('autoLanguageFallback')}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (productTranslationsOpen) {
                      setOpenedTranslationKeys((current) => ({
                        ...current,
                        [translationVisibilityKey]: false,
                      }))
                      setDismissedTranslationKeys((current) => ({
                        ...current,
                        [translationVisibilityKey]: true,
                      }))
                      return
                    }

                    setOpenedTranslationKeys((current) => ({
                      ...current,
                      [translationVisibilityKey]: true,
                    }))
                    setDismissedTranslationKeys((current) => ({
                      ...current,
                      [translationVisibilityKey]: false,
                    }))
                  }}
                >
                  {productTranslationsOpen ? t('hideLanguageOverrides') : t('showLanguageOverrides')}
                </Button>
              </div>
              {productTranslationsOpen ? (
                <Controller
                  control={form.control}
                  name="translations"
                  render={({ field }) => (
                    <FormField className="mt-4" label={t('languageOverrides')}>
                      <TranslationFields value={field.value} onChange={field.onChange} />
                    </FormField>
                  )}
                />
              ) : null}
            </div>
          </DisclosurePanel>
        </SectionCard>

        <SectionCard
          title={listsVariants ? t('variantsTitle') : t('priceAndStock')}
          description={listsVariants ? t('variantsDescriptionVariable') : undefined}
          action={listsVariants ? (
            <Button type="button" variant="outline" onClick={() => variantsFieldArray.append(createDefaultVariant())}>
              {t('addVariant')}
            </Button>
          ) : undefined}
        >
          <div className="space-y-4">
            {productType === 'SIMPLE' || savedLoose ? (
              <LooseSizesField
                value={loose}
                fullPrice={fullPrice}
                onChange={(next) => {
                  if (next.unit && next.unit !== loose.unit) form.setValue('variants.0.name', looseSizeName(next.unit, 1), { shouldDirty: true })
                  setLooseEdit(next)
                }}
              />
            ) : null}
            {(listsVariants ? variantsFieldArray.fields : variantsFieldArray.fields.slice(0, 1)).map((field, index) => (
              <VariantEditor
                key={field.id}
                control={form.control}
                index={index}
                units={units}
                productName={productName ?? ''}
                canRemove={variantsFieldArray.fields.length > 1}
                isEdit={isEdit}
                simple={!listsVariants && variantsFieldArray.fields.length <= 1}
                onAddUnit={() => navigate('/units')}
                onRemove={() => {
                  const variantId = form.getValues(`variants.${index}.id`)
                  if (variantId) {
                    setRemovedVariantIds((current) => [...current, variantId])
                  }
                  variantsFieldArray.remove(index)
                }}
              />
            ))}
            {asksOpeningStock ? (
              <div className="grid gap-4 rounded-md border border-slate-200 bg-slate-50/80 p-4 sm:grid-cols-2 xl:grid-cols-4">
                <FormField label={t('openingStock')} description={t('openingStockHint')}>
                  <Input
                    min="0"
                    step="0.001"
                    type="number"
                    placeholder="0"
                    value={openingStock}
                    onChange={(event) => setOpeningStock(event.target.value)}
                  />
                </FormField>
                {branches.length > 1 ? (
                  <FormField label={t('openingStockBranch')}>
                    <BranchSelector value={openingBranchId} onChange={setPickedBranchId} />
                  </FormField>
                ) : null}
              </div>
            ) : null}
          </div>
        </SectionCard>

        <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-[0_14px_32px_rgba(15,23,42,0.08)] backdrop-blur sm:static sm:flex-row sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
          <Button type="button" variant="outline" onClick={() => navigate(isEdit ? `/products/${id}` : '/products')}>
            {t('cancel', { ns: 'common' })}
          </Button>
          <Button
            type="submit"
            loading={createProductMutation.isPending || createAdjustmentMutation.isPending || updateProductMutation.isPending}
            loadingText={isEdit ? 'Saving changes...' : 'Creating product...'}
          >
            {isEdit ? t('saveChanges') : t('createProduct')}
          </Button>
        </div>
      </form>

      <IndustryDialog open={industryDialogOpen} onOpenChange={setIndustryDialogOpen} />
    </div>
  )
}
