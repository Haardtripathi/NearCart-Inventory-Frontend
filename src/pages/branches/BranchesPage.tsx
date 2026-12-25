import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'react-hot-toast'
import { Plus } from 'lucide-react'
import { Country, State, City } from 'country-state-city'

import { useBranchesQuery, useCreateBranchMutation, useDeleteBranchMutation, useUpdateBranchMutation } from '@/features/branches/branches.api'
import { ShopPhotoVerificationPanel } from './ShopPhotoVerificationPanel'
import { usePermissions } from '@/hooks/usePermissions'
import { useDebounce } from '@/hooks/useDebounce'
import { BRANCH_TYPES, type Branch, type BranchType } from '@/types/common'
import { ConfirmDialog, DataTable, DisclosurePanel, EmptyState, FilterBar, LoadingState, LocationPickerMap, PageHeader, PaginationControls, SearchInput, StatusBadge } from '@/components/common'
import { CheckboxField, ControlledSelect, FormField } from '@/components/forms'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from '@/components/ui'
import { getBranchTypeLabel } from '@/lib/labels'
import { getDisplayName, parseApiError } from '@/lib/utils'

// Raw number inputs post a string (or '' when cleared); coerce to a finite number within range,
// or `undefined` when left blank so an unset coordinate doesn't get submitted as 0/NaN.
const optionalCoordinate = (min: number, max: number) =>
  z.preprocess((value) => {
    if (value === '' || value === undefined || value === null) {
      return undefined
    }
    const num = typeof value === 'number' ? value : Number(value)
    return Number.isNaN(num) ? undefined : num
  }, z.number().min(min).max(max).optional())

const branchSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(1),
  type: z.enum(BRANCH_TYPES),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  addressLine1: z.string().trim().optional(),
  addressLine2: z.string().trim().optional(),
  city: z.string().trim().optional(),
  state: z.string().trim().optional(),
  country: z.string().trim().optional(),
  postalCode: z.string().trim().optional(),
  // Pickup-point coordinates for nearest-free-driver auto-assignment (see
  // findNearestFreeDriver in the backend sales-orders service). Optional — a branch with no
  // coordinates simply can't be auto-matched to a driver yet; the manual assign-driver dropdown
  // still works either way.
  latitude: optionalCoordinate(-90, 90),
  longitude: optionalCoordinate(-180, 180),
  isActive: z.boolean().default(true),
  ownDriverPaysAtPickup: z.boolean().optional(),
  upiId: z.string().trim().regex(/^$|^[a-zA-Z0-9._-]{2,100}@[a-zA-Z][a-zA-Z0-9.-]{1,60}$/, 'Looks like shopname@bank').optional(),
  fssaiNumber: z.string().transform((value) => value.replace(/\s/g, '')).pipe(z.string().regex(/^$|^\d{14}$/, 'It has 14 digits. You find it on your licence.')).optional(),
  gstin: z.string().transform((value) => value.replace(/\s/g, '').toUpperCase()).pipe(z.string().regex(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'It looks like 24ABCDE1234F1Z5.')).optional(),
})

// Explicit input/output split needed because `optionalCoordinate` is a `z.preprocess` schema:
// its inferred *input* type is `unknown` (required), while its *output* type is `number |
// undefined` (optional) — without splitting these, the zodResolver's inferred field type collapses
// to the (wrong) output shape for form state and trips a resolver/Control type mismatch.
type BranchFormValues = z.input<typeof branchSchema>
type BranchFormOutput = z.output<typeof branchSchema>

export function BranchesPage() {
  const { t } = useTranslation(['branches', 'common'])
  const permissions = usePermissions()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null)
  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null)
  const debouncedSearch = useDebounce(search)

  const branchesQuery = useBranchesQuery({ page, limit: 12, search: debouncedSearch || undefined })
  const createBranchMutation = useCreateBranchMutation()
  const updateBranchMutation = useUpdateBranchMutation()
  const deleteBranchMutation = useDeleteBranchMutation()
  const form = useForm<BranchFormValues, undefined, BranchFormOutput>({
    resolver: zodResolver(branchSchema),
    defaultValues: {
      code: '',
      name: '',
      type: 'STORE',
      phone: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      country: '',
      postalCode: '',
      latitude: '',
      longitude: '',
      isActive: true,
    },
  })
  const isActive = Boolean(useWatch({ control: form.control, name: 'isActive' }))
  const watchedLatitudeRaw = useWatch({ control: form.control, name: 'latitude' })
  const watchedLongitudeRaw = useWatch({ control: form.control, name: 'longitude' })
  const watchedLatitude = typeof watchedLatitudeRaw === 'number' ? watchedLatitudeRaw : undefined
  const watchedLongitude = typeof watchedLongitudeRaw === 'number' ? watchedLongitudeRaw : undefined

  const ownDriverPays = useWatch({ control: form.control, name: 'ownDriverPaysAtPickup' })
  const selectedCountry = useWatch({ control: form.control, name: 'country' })
  const selectedState = useWatch({ control: form.control, name: 'state' })

  const branches = useMemo(() => branchesQuery.data?.items ?? [], [branchesQuery.data?.items])

  const openCreate = () => {
    setEditingBranch(null)
    form.reset({
      code: '',
      name: '',
      type: 'STORE',
      phone: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      country: '',
      postalCode: '',
      isActive: true,
      ownDriverPaysAtPickup: undefined,
      upiId: '',
      fssaiNumber: '',
      gstin: '',
    })
    setIsDialogOpen(true)
  }

  const openEdit = (branch: Branch) => {
    setEditingBranch(branch)
    form.reset({
      code: branch.code,
      name: branch.name,
      type: branch.type as BranchType,
      phone: branch.phone ?? '',
      email: branch.email ?? '',
      addressLine1: branch.addressLine1 ?? '',
      addressLine2: branch.addressLine2 ?? '',
      city: branch.city ?? '',
      state: branch.state ?? '',
      country: branch.country ?? '',
      postalCode: branch.postalCode ?? '',
      latitude: branch.latitude ?? '',
      longitude: branch.longitude ?? '',
      isActive: branch.isActive,
      ownDriverPaysAtPickup: branch.ownDriverPaysAtPickup,
      upiId: branch.upiId ?? '',
      fssaiNumber: branch.fssaiNumber ?? '',
      gstin: branch.gstin ?? '',
    })
    setIsDialogOpen(true)
  }

  const onSubmit = form.handleSubmit(async ({ upiId, fssaiNumber, gstin, ...rest }) => {
    const values = {
      ...rest,
      ...(upiId || editingBranch?.upiId ? { upiId: upiId || null } : {}),
      ...(fssaiNumber || editingBranch?.fssaiNumber ? { fssaiNumber: fssaiNumber || null } : {}),
      ...(gstin || editingBranch?.gstin ? { gstin: gstin || null } : {}),
    }
    try {
      if (editingBranch) {
        await updateBranchMutation.mutateAsync({ id: editingBranch.id, payload: values })
        toast.success(t('branches:updated'))
      } else {
        await createBranchMutation.mutateAsync(values)
        toast.success(t('branches:created'))
      }
      setIsDialogOpen(false)
    } catch (error) {
      toast.error(parseApiError(error).message || t('branches:saveFailed'))
    }
  })

  if (branchesQuery.isLoading) {
    return <LoadingState label={t('loadingData', { ns: 'common' })} variant="list" />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title={t('branches:title')}
        description={t('branches:description')}
        actions={
          permissions.canManageCatalog ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              {t('branches:addBranch')}
            </Button>
          ) : null
        }
      />

      <FilterBar>
        <SearchInput value={search} onChange={(event) => {
          setPage(1)
          setSearch(event.target.value)
        }} placeholder={t('branches:searchPlaceholder')} />
      </FilterBar>

      <div className="rows-animate-in">
        <DataTable
          columns={[
            { key: 'name', header: t('branches:name'), render: (branch) => <div><p className="font-medium text-slate-900">{getDisplayName(branch)}</p><p className="text-xs text-slate-500">{branch.code}</p></div> },
            { key: 'type', header: t('branches:type'), render: (branch) => getBranchTypeLabel(t, branch.type) },
            { key: 'location', header: t('branches:location'), render: (branch) => [branch.city, branch.state, branch.country].filter(Boolean).join(', ') || '—' },
            { key: 'status', header: t('common:status'), render: (branch) => <StatusBadge value={branch.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
            {
              key: 'actions',
              header: t('common:actions'),
              render: (branch) => (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(branch)} disabled={!permissions.canManageCatalog}>
                    {t('common:edit')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeletingBranch(branch)} disabled={!permissions.canManageCatalog}>
                    {t('common:archive')}
                  </Button>
                </div>
              ),
            },
          ]}
          empty={<EmptyState title={t('branches:noBranchesTitle')} description={t('branches:noBranchesDescription')} />}
          items={branches}
          rowKey={(branch) => branch.id}
        />
      </div>

      <PaginationControls pagination={branchesQuery.data?.pagination} onPageChange={setPage} />

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingBranch ? t('branches:editBranch') : t('branches:addBranch')}</DialogTitle>
            <DialogDescription>
              {editingBranch ? t('branches:editDialogDescription') : t('branches:createDialogDescription')}
            </DialogDescription>
          </DialogHeader>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={onSubmit}>
            <FormField label={t('branches:code')} error={form.formState.errors.code?.message}>
              <Input placeholder={t('branches:codePlaceholder')} {...form.register('code')} />
            </FormField>
            <FormField label={t('branches:name')} error={form.formState.errors.name?.message} required>
              <Input placeholder={t('branches:namePlaceholder')} {...form.register('name')} />
            </FormField>
            <FormField label={t('branches:type')}>
              <ControlledSelect
                control={form.control as never}
                name="type"
                options={BRANCH_TYPES.map((type) => ({
                  value: type,
                  label: getBranchTypeLabel(t, type),
                }))}
              />
            </FormField>
            <div className="md:col-span-2">
              <CheckboxField
                checked={isActive}
                label={t('branches:active')}
                description={t('branches:activeDescription')}
                onCheckedChange={(checked) => form.setValue('isActive', checked, { shouldDirty: true })}
              />
            </div>
            {editingBranch && ownDriverPays !== undefined ? (
              <div className="md:col-span-2">
                <CheckboxField
                  checked={ownDriverPays}
                  label={t('goodsPayments:branchSetting.label')}
                  description={t(ownDriverPays ? 'goodsPayments:branchSetting.on' : 'goodsPayments:branchSetting.off')}
                  onCheckedChange={(checked) => form.setValue('ownDriverPaysAtPickup', checked, { shouldDirty: true })}
                />
              </div>
            ) : null}
            <div className="md:col-span-2">
              <DisclosurePanel
                title="Contact and address details"
                description="Keep these optional fields hidden unless you need them while creating the branch."
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <FormField label={t('common:phone')}>
                    <Input placeholder={t('common:phonePlaceholder')} {...form.register('phone')} />
                  </FormField>
                  <FormField label={t('common:email')}>
                    <Input placeholder={t('common:emailPlaceholder')} {...form.register('email')} />
                  </FormField>
                  <FormField label={t('branches:addressLine1')}>
                    <Input placeholder={t('common:addressLine1Placeholder')} {...form.register('addressLine1')} />
                  </FormField>
                  <FormField label={t('branches:addressLine2')}>
                    <Input {...form.register('addressLine2')} />
                  </FormField>
                  <FormField label={t('common:country')}>
                    <ControlledSelect
                      control={form.control as never}
                      name="country"
                      placeholder={t('common:countryPlaceholder')}
                      options={Country.getAllCountries().map((c) => ({ value: c.isoCode, label: c.name }))}
                      onValueChange={() => {
                        form.setValue('state', '')
                        form.setValue('city', '')
                      }}
                    />
                  </FormField>
                  <FormField label={t('common:state')}>
                    <ControlledSelect
                      control={form.control as never}
                      name="state"
                      placeholder={t('common:statePlaceholder')}
                      options={selectedCountry ? State.getStatesOfCountry(selectedCountry).map((s) => ({ value: s.isoCode, label: s.name })) : []}
                      disabled={!selectedCountry}
                      onValueChange={() => {
                        form.setValue('city', '')
                      }}
                    />
                  </FormField>
                  <FormField label={t('common:city')}>
                    <ControlledSelect
                      control={form.control as never}
                      name="city"
                      placeholder={t('common:cityPlaceholder')}
                      options={selectedCountry && selectedState ? City.getCitiesOfState(selectedCountry, selectedState).map((c) => ({ value: c.name, label: c.name })) : []}
                      disabled={!selectedState}
                    />
                  </FormField>
                  <FormField label={t('common:postalCode')}>
                    <Input placeholder={t('common:postalCodePlaceholder')} {...form.register('postalCode')} />
                  </FormField>
                  <FormField label="Shop UPI ID" description="Drivers who pay for the goods by UPI send the money here." error={form.formState.errors.upiId?.message}>
                    <Input placeholder="shopname@bank" autoCapitalize="none" {...form.register('upiId')} />
                  </FormField>
                  <FormField label="Food licence number (FSSAI)" description="Customers see it on your shop page and on their bill." error={form.formState.errors.fssaiNumber?.message}>
                    <Input inputMode="numeric" {...form.register('fssaiNumber')} />
                  </FormField>
                  <FormField label="GST number" description="Customers see it on your shop page and on their bill." error={form.formState.errors.gstin?.message}>
                    <Input autoCapitalize="characters" {...form.register('gstin')} />
                  </FormField>
                </div>
              </DisclosurePanel>
            </div>
            <div className="md:col-span-2">
              <DisclosurePanel
                title={t('branches:pickupLocationTitle')}
                description={t('branches:pickupLocationDescription')}
              >
                <div className="space-y-4">
                  {/* Map pin + search-to-jump is a convenience layered on top of the manual
                      fields below — it is never the only way to set a branch's location. Picking
                      a spot here reverse-geocodes into the address fields (still fully editable)
                      and the lat/lng fields further down. */}
                  <LocationPickerMap
                    latitude={watchedLatitude}
                    longitude={watchedLongitude}
                    label={t('branches:pickupLocationTitle')}
                    onLocationChange={(coords, address) => {
                      form.setValue('latitude', coords.latitude, { shouldDirty: true })
                      form.setValue('longitude', coords.longitude, { shouldDirty: true })
                      if (address) {
                        if (address.addressLine1) form.setValue('addressLine1', address.addressLine1, { shouldDirty: true })
                        if (address.city) form.setValue('city', address.city, { shouldDirty: true })
                        if (address.state) form.setValue('state', address.state, { shouldDirty: true })
                        if (address.country) form.setValue('country', address.country, { shouldDirty: true })
                        if (address.postalCode) form.setValue('postalCode', address.postalCode, { shouldDirty: true })
                      }
                    }}
                  />
                  <div className="grid gap-4 md:grid-cols-2">
                    <FormField
                      label={t('branches:latitude')}
                      description={t('branches:latitudeHelper')}
                      error={form.formState.errors.latitude?.message}
                    >
                      <Input type="number" step="any" min={-90} max={90} placeholder="19.0760" {...form.register('latitude')} />
                    </FormField>
                    <FormField
                      label={t('branches:longitude')}
                      description={t('branches:longitudeHelper')}
                      error={form.formState.errors.longitude?.message}
                    >
                      <Input type="number" step="any" min={-180} max={180} placeholder="72.8777" {...form.register('longitude')} />
                    </FormField>
                  </div>
                </div>
              </DisclosurePanel>
            </div>
            {editingBranch ? (
              <div className="md:col-span-2">
                <DisclosurePanel
                  title={t('branches:shopPhotoTitle')}
                  description={t('branches:shopPhotoDescription')}
                >
                  <ShopPhotoVerificationPanel branch={editingBranch} />
                </DisclosurePanel>
              </div>
            ) : null}
            <div className="md:col-span-2 flex justify-end gap-2">
              <Button variant="outline" type="button" onClick={() => setIsDialogOpen(false)}>
                {t('common:cancel')}
              </Button>
              <Button
                loading={createBranchMutation.isPending || updateBranchMutation.isPending}
                loadingText={editingBranch ? t('branches:updateBranch') : t('branches:createBranch')}
                type="submit"
              >
                {editingBranch ? t('branches:updateBranch') : t('branches:createBranch')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingBranch)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingBranch(null)
          }
        }}
        title={t('branches:archiveTitle')}
        description={deletingBranch ? t('branches:archiveDescription', { name: deletingBranch.name }) : undefined}
        confirmLabel={t('branches:archiveLabel')}
        onConfirm={async () => {
          if (!deletingBranch) {
            return
          }
          try {
            await deleteBranchMutation.mutateAsync(deletingBranch.id)
            toast.success(t('branches:archived'))
            setDeletingBranch(null)
          } catch (error) {
            toast.error(parseApiError(error).message || t('branches:archiveFailed'))
          }
        }}
      />
    </div>
  )
}
