import { useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'react-hot-toast'
import { Plus } from 'lucide-react'

import { useCreateCustomerMutation, useCustomersQuery, useDeleteCustomerMutation, useUpdateCustomerMutation } from '@/features/customers/customers.api'
import { useBlockedCustomersQuery, useUnblockCustomerMutation } from '@/features/customers/blocked-customers.api'
import { usePermissions } from '@/hooks/usePermissions'
import { useDebounce } from '@/hooks/useDebounce'
import { ConfirmDialog, DataTable, EmptyState, FilterBar, LoadingState, PageHeader, PaginationControls, SearchInput, SectionCard, StatusBadge } from '@/components/common'
import { CheckboxField, FormField } from '@/components/forms'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Textarea } from '@/components/ui'
import type { Customer } from '@/types/common'
import { formatDateTime, getDisplayName, parseApiError } from '@/lib/utils'

const customerSchema = z.object({
  name: z.string().trim().min(1),
  phone: z.string().trim().optional(),
  email: z.string().trim().email().optional().or(z.literal('')),
  notes: z.string().trim().optional(),
  isActive: z.boolean().default(true),
})

export function CustomersPage() {
  const { t } = useTranslation(['customers', 'common'])
  const permissions = usePermissions()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null)
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null)
  const debouncedSearch = useDebounce(search)

  const customersQuery = useCustomersQuery({ page, limit: 12, search: debouncedSearch || undefined })
  const createCustomerMutation = useCreateCustomerMutation()
  const updateCustomerMutation = useUpdateCustomerMutation()
  const deleteCustomerMutation = useDeleteCustomerMutation()
  const form = useForm({
    resolver: zodResolver(customerSchema),
    defaultValues: { name: '', phone: '', email: '', notes: '', isActive: true },
  })
  const isActive = Boolean(useWatch({ control: form.control, name: 'isActive' }))

  const items = useMemo(() => customersQuery.data?.items ?? [], [customersQuery.data?.items])

  const openCreate = () => {
    setEditingCustomer(null)
    form.reset({ name: '', phone: '', email: '', notes: '', isActive: true })
    setDialogOpen(true)
  }

  const openEdit = (customer: Customer) => {
    setEditingCustomer(customer)
    form.reset({
      name: customer.name,
      phone: customer.phone ?? '',
      email: customer.email ?? '',
      notes: customer.notes ?? '',
      isActive: customer.isActive,
    })
    setDialogOpen(true)
  }

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (editingCustomer) {
        await updateCustomerMutation.mutateAsync({ id: editingCustomer.id, payload: values })
        toast.success(t('customers:updated'))
      } else {
        await createCustomerMutation.mutateAsync(values)
        toast.success(t('customers:created'))
      }
      setDialogOpen(false)
    } catch (error) {
      toast.error(parseApiError(error).message || t('customers:saveFailed'))
    }
  })

  if (customersQuery.isLoading) {
    return <LoadingState label={t('loadingData', { ns: 'common' })} variant="list" />
  }

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title={t('customers:title')}
        description={t('customers:description')}
        actions={permissions.canManageCatalog ? <Button onClick={openCreate}><Plus className="h-4 w-4" />{t('customers:addCustomer')}</Button> : null}
      />
      <FilterBar>
        <SearchInput value={search} onChange={(event) => {
          setPage(1)
          setSearch(event.target.value)
        }} placeholder={t('customers:searchPlaceholder')} />
      </FilterBar>
      <div className="rows-animate-in">
        <DataTable
          columns={[
            { key: 'name', header: t('customers:name'), render: (customer) => <span className="font-medium text-slate-900">{getDisplayName(customer)}</span> },
            { key: 'contact', header: t('common:phone'), render: (customer) => customer.phone || customer.email || '—' },
            { key: 'status', header: t('common:status'), render: (customer) => <StatusBadge value={customer.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
            {
              key: 'actions',
              header: t('common:actions'),
              render: (customer) => (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(customer)} disabled={!permissions.canManageCatalog}>{t('common:edit')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeletingCustomer(customer)} disabled={!permissions.canManageCatalog}>{t('common:archive')}</Button>
                </div>
              ),
            },
          ]}
          items={items}
          empty={<EmptyState title={t('customers:noCustomersTitle')} description={t('customers:noCustomersDescription')} />}
          rowKey={(customer) => customer.id}
        />
      </div>
      <PaginationControls pagination={customersQuery.data?.pagination} onPageChange={setPage} />
      <BlockedCustomers />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingCustomer ? t('customers:editCustomer') : t('customers:addCustomer')}</DialogTitle>
            <DialogDescription>
              {editingCustomer ? t('customers:editDialogDescription') : t('customers:createDialogDescription')}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-5" onSubmit={onSubmit}>
            <FormField label={t('customers:name')} error={form.formState.errors.name?.message} required>
              <Input placeholder={t('customers:namePlaceholder')} {...form.register('name')} />
            </FormField>
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label={t('common:phone')}>
                <Input placeholder={t('common:phonePlaceholder')} {...form.register('phone')} />
              </FormField>
              <FormField label={t('common:email')}>
                <Input placeholder={t('common:emailPlaceholder')} {...form.register('email')} />
              </FormField>
            </div>
            <FormField label={t('common:notes')}>
              <Textarea placeholder={t('common:notesPlaceholder')} {...form.register('notes')} />
            </FormField>
            <CheckboxField
              checked={isActive}
              label={t('customers:active')}
              description={t('customers:activeDescription')}
              onCheckedChange={(checked) => form.setValue('isActive', checked, { shouldDirty: true })}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>{t('common:cancel')}</Button>
              <Button loading={createCustomerMutation.isPending || updateCustomerMutation.isPending} loadingText={editingCustomer ? t('customers:updateCustomer') : t('customers:createCustomer')} type="submit">
                {editingCustomer ? t('customers:updateCustomer') : t('customers:createCustomer')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingCustomer)}
        onOpenChange={(open) => !open && setDeletingCustomer(null)}
        title={t('customers:archiveTitle')}
        description={deletingCustomer ? t('customers:archiveDescription', { name: deletingCustomer.name }) : undefined}
        confirmLabel={t('customers:archiveLabel')}
        onConfirm={async () => {
          if (!deletingCustomer) return
          try {
            await deleteCustomerMutation.mutateAsync(deletingCustomer.id)
            toast.success(t('customers:archived'))
            setDeletingCustomer(null)
          } catch (error) {
            toast.error(parseApiError(error).message || t('customers:archiveFailed'))
          }
        }}
      />
    </div>
  )
}

/** People this shop takes no NearCart orders from. They are blocked from an order of theirs. */
function BlockedCustomers() {
  const canManage = usePermissions().canManageSalesOrderLifecycle
  const blocked = useBlockedCustomersQuery()
  const unblock = useUnblockCustomerMutation()
  const [allowing, setAllowing] = useState<{ id: string; name: string } | null>(null)
  const items = blocked.data?.items ?? []

  return (
    <SectionCard title="Blocked customers" description="They can't place new orders with your shop.">
      {blocked.isPending ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : blocked.isError ? (
        <p className="text-sm text-slate-600">
          {parseApiError(blocked.error).message}{' '}
          <button type="button" className="font-semibold underline underline-offset-4" onClick={() => void blocked.refetch()}>
            Try again
          </button>
        </p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">Nobody is blocked. If someone keeps refusing orders, open one of their orders and click “Block this customer”.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((customer) => (
            <li key={customer.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <p className="font-medium text-slate-900">{customer.name}</p>
                <p className="text-xs text-slate-500">
                  {customer.phone} · since {formatDateTime(customer.createdAt)}
                </p>
                {customer.reason ? <p className="text-xs text-slate-500">{customer.reason}</p> : null}
              </div>
              {canManage ? (
                <Button size="sm" variant="outline" onClick={() => setAllowing(customer)}>
                  Allow
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={allowing !== null}
        onOpenChange={(open) => (open ? undefined : setAllowing(null))}
        title={`Take orders from ${allowing?.name ?? 'this customer'} again?`}
        description="They can order from your shop at once."
        confirmLabel="Allow"
        loading={unblock.isPending}
        onConfirm={async () => {
          if (!allowing) return
          try {
            await unblock.mutateAsync(allowing.id)
            toast.success(`${allowing.name} can order again`)
            setAllowing(null)
          } catch (error) {
            toast.error(parseApiError(error).message)
          }
        }}
      />
    </SectionCard>
  )
}
