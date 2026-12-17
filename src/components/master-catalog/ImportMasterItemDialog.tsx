import { useEffect, useState } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'

import { BranchSelector } from '@/components/inventory/selectors'
import { useBranchesQuery } from '@/features/branches/branches.api'
import { useCategoryOptions } from '@/features/categories/categories.api'
import { useImportMasterItemMutation } from '@/features/master-catalog/master-catalog.api'
import { useCreateAdjustmentMutation } from '@/features/inventory/inventory.api'
import { InlineNotice } from '@/components/common'
import { ControlledSelect, FormField } from '@/components/forms'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from '@/components/ui'
import { api, unwrapResponse } from '@/lib/axios'
import { parseApiError } from '@/lib/utils'
import { useActiveOrganizationContext } from '@/hooks/useActiveOrganizationContext'
import { useOrgStore } from '@/store/org.store'
import type { MasterCatalogItem } from '@/types/masterCatalog'
import type { Product } from '@/types/product'

const importSchema = z
  .object({
    existingCategoryId: z.string().trim().optional(),
    allowDuplicate: z.boolean().default(false),
    name: z.string().trim().min(1, 'Enter the name'),
    variants: z.array(z.object({
      templateId: z.string(),
      label: z.string(),
      sellingPrice: z.string().trim(),
      costPrice: z.string().trim(),
      mrp: z.string().trim(),
      stock: z.string().trim(),
    })).default([]),
  })
  .superRefine((value, ctx) => {
    if (!value.variants.some((variant) => Number(variant.sellingPrice) > 0)) {
      ctx.addIssue({ code: 'custom', message: 'Enter the selling price', path: ['variants', 0, 'sellingPrice'] })
    }
  })

export function ImportMasterItemDialog({
  item,
  open,
  onOpenChange,
}: {
  item: MasterCatalogItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const { defaultIndustryId } = useActiveOrganizationContext()
  const importMutation = useImportMasterItemMutation()
  const createAdjustmentMutation = useCreateAdjustmentMutation()
  const categoryOptions = useCategoryOptions()
  const activeBranchId = useOrgStore((state) => state.activeBranchId)
  const branches = useBranchesQuery({ page: 1, limit: 100 }).data?.items ?? []
  const [pickedBranchId, setPickedBranchId] = useState('')
  const branchId = pickedBranchId || activeBranchId || branches[0]?.id || ''
  const form = useForm({
    resolver: zodResolver(importSchema),
    defaultValues: { existingCategoryId: '', allowDuplicate: false, name: '', variants: [] },
  })
  const { fields } = useFieldArray({ control: form.control, name: 'variants' })
  const hasIndustryMismatch = Boolean(item && !item.importable && !item.alreadyImportedProductId)

  // Start fresh from the item's own values every time the dialog opens.
  useEffect(() => {
    if (!open || !item) {
      return
    }

    const templates = item.variantTemplates.map((variant) => ({
      templateId: variant.id,
      label: variant.displayName ?? variant.name ?? '',
      sellingPrice: String(variant.defaultSellingPrice ?? ''),
      costPrice: String(variant.defaultCostPrice ?? ''),
      mrp: String(variant.defaultMrp ?? ''),
      stock: '',
    }))

    form.reset({
      existingCategoryId: '',
      allowDuplicate: Boolean(item.alreadyImportedProductId),
      name: item.canonicalName,
      variants: templates.length
        ? templates
        : [{ templateId: '', label: '', sellingPrice: '', costPrice: '', mrp: '', stock: '' }],
    })
  }, [form, item, open])

  const onSubmit = form.handleSubmit(async (values) => {
    if (!item) {
      return
    }

    try {
      const result = await importMutation.mutateAsync({
        id: item.id,
        payload: {
          categoryMode: values.existingCategoryId ? 'USE_EXISTING' : 'AUTO_CREATE',
          existingCategoryId: values.existingCategoryId || undefined,
          allowDuplicate: values.allowDuplicate,
          strictIndustryMatch: !hasIndustryMismatch,
          namingOverrides: { canonicalName: values.name },
          pricingOverrides: {
            variantPrices: values.variants.map((variant) => ({
              masterVariantTemplateId: variant.templateId || undefined,
              sellingPrice: variant.sellingPrice || undefined,
              costPrice: variant.costPrice || undefined,
              mrp: variant.mrp || undefined,
            })),
          },
        },
      })

      if (result.alreadyExisted) {
        toast('You already have this product — opening it.')
      } else {
        try {
          const stocked = values.variants.filter((row) => Number(row.stock) > 0)
          const variants = stocked.length
            ? (await unwrapResponse<Product>(api.get(`/products/${result.product.id}`))).variants
            : []
          for (const row of stocked) {
            const templateName = item.variantTemplates.find((template) => template.id === row.templateId)?.name
            const variant = variants.length === 1
              ? variants[0]
              : variants.find((candidate) => candidate.name === templateName)
            if (!branchId || !variant) continue
            await createAdjustmentMutation.mutateAsync({
              branchId,
              variantId: variant.id,
              quantity: Number(row.stock),
              direction: 'IN',
              note: 'Opening stock',
            })
          }
          toast.success('Product added')
        } catch (error) {
          toast.error(`Product added, but not all its stock: ${parseApiError(error).message} Add it from the Stock page.`)
        }
      }

      onOpenChange(false)
      navigate(`/products/${result.product.id}`)
    } catch (error) {
      toast.error(parseApiError(error).message)
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Add to my shop</DialogTitle>
          <DialogDescription>
            Set your price and how many you have.
            {fields.length > 1 ? " Leave the price blank for sizes you don't sell — customers won't see them." : ''}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={onSubmit}>
          {hasIndustryMismatch && defaultIndustryId ? (
            <InlineNotice tone="warning">This product is from a different kind of shop than yours. You can still add it.</InlineNotice>
          ) : null}
          <FormField label="Name" error={form.formState.errors.name?.message} required>
            <Input {...form.register('name')} />
          </FormField>
          {fields.map((field, index) => (
            <div key={field.id} className="rounded-md border border-slate-200 bg-slate-50/80 p-4">
              {field.label ? <p className="mb-3 text-sm font-semibold text-slate-900">{field.label}</p> : null}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <FormField label="Selling price" error={form.formState.errors.variants?.[index]?.sellingPrice?.message} required={index === 0}>
                  <Input min="0" step="0.01" type="number" {...form.register(`variants.${index}.sellingPrice`)} />
                </FormField>
                <FormField label="MRP">
                  <Input min="0" step="0.01" type="number" {...form.register(`variants.${index}.mrp`)} />
                </FormField>
                <FormField label="Cost price">
                  <Input min="0" step="0.01" type="number" {...form.register(`variants.${index}.costPrice`)} />
                </FormField>
                <FormField label="Stock in hand">
                  <Input min="0" placeholder="0" step="0.001" type="number" {...form.register(`variants.${index}.stock`)} />
                </FormField>
              </div>
            </div>
          ))}
          {branches.length > 1 ? (
            <FormField label="Stock is at">
              <BranchSelector value={branchId} onChange={setPickedBranchId} />
            </FormField>
          ) : null}
          <FormField label="Category">
            <ControlledSelect
              control={form.control}
              name="existingCategoryId"
              placeholder="Same as in the catalog"
              emptyOptionLabel="Same as in the catalog"
              options={categoryOptions}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button loading={importMutation.isPending || createAdjustmentMutation.isPending} loadingText="Adding..." type="submit">
              Add product
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
