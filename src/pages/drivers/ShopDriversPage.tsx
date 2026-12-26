import { useEffect, useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'

import { useBranchesQuery } from '@/features/branches/branches.api'
import { formatDriverRating, useCreateShopDriverCodeMutation, useRemoveShopDriverMutation, useShopDriversQuery } from '@/features/drivers/drivers.api'
import { ConfirmDialog, DataTable, EmptyState, ErrorState, FilterBar, InlineNotice, LoadingState, PageHeader, SectionCard, StatusBadge } from '@/components/common'
import { Badge, Button, OptionSelect } from '@/components/ui'
import { usePermissions } from '@/hooks/usePermissions'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'
import { serverNow } from '@/lib/clock'
import { formatDateTime, parseApiError, failed } from '@/lib/utils'
import type { DriverShopCode, ShopDriver } from '@/types/common'

/** Seconds left until `expiresAt`, ticking once a second while a code is on screen. */
function useSecondsLeft(expiresAt: string | null) {
  const [now, setNow] = useState(serverNow)

  useEffect(() => {
    if (!expiresAt) return
    const timer = window.setInterval(() => setNow(serverNow()), 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt])

  return expiresAt ? Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 1000)) : 0
}

/**
 * Shop-owned drivers (same flow as the Partner app's "Add a driver" + drivers list): a manager
 * generates a one-time store code for a branch (single driver, ~3 minutes); the driver types it
 * at sign-up or in their profile and then only carries that branch's orders. NearCart still
 * approves every driver. MANAGER_ROLES only, matching the backend; the branch list and the
 * driver list are already narrowed server-side to the caller's branch access.
 */
export function ShopDriversPage() {
  const permissions = usePermissions()
  const canManage = permissions.canManageSalesOrderLifecycle
  const branchesQuery = useBranchesQuery({ page: 1, limit: 100, isActive: true })
  const branches = useMemo(() => branchesQuery.data?.items ?? [], [branchesQuery.data])
  const [filterBranchId, setFilterBranchId] = useState('')
  const [code, setCode] = useState<DriverShopCode | null>(null)
  const [removing, setRemoving] = useState<ShopDriver | null>(null)
  const driversQuery = useShopDriversQuery(canManage, filterBranchId || null)
  const createCode = useCreateShopDriverCodeMutation()
  const removeDriver = useRemoveShopDriverMutation()
  const secondsLeft = useSecondsLeft(code?.expiresAt ?? null)

  const [pickedBranchId, setBranchId] = useState('')
  // One branch = nothing to choose.
  const branchId = pickedBranchId || (branches.length === 1 ? branches[0]!.id : '')

  if (!canManage) {
    return <AccessDeniedPage />
  }

  const expired = code !== null && secondsLeft <= 0

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title="Shop drivers"
        description="Your own delivery drivers. They only carry their branch's orders; you can send an order with one of them when marking it ready."
      />

      <SectionCard title="Add a driver" description="Generate a one-time store code and read it to your driver. It works once, for about 3 minutes.">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full sm:max-w-sm">
            <p className="mb-1.5 text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-slate-400">Branch</p>
            <OptionSelect
              value={branchId}
              onValueChange={(value) => {
                setBranchId(value)
                setCode(null)
              }}
              placeholder={branchesQuery.isLoading ? 'Loading branches...' : 'Choose a branch'}
              options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              disabled={branchesQuery.isLoading}
            />
          </div>
          <Button
            disabled={!branchId}
            loading={createCode.isPending}
            loadingText="Generating..."
            onClick={async () => {
              try {
                setCode(await createCode.mutateAsync(branchId))
              } catch (error) {
                toast.error(parseApiError(error).message || 'Could not create a store code')
              }
            }}
          >
            {code ? 'New code' : 'Generate store code'}
          </Button>
        </div>
        {code ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs text-slate-500">Store code for {code.branch.name}</p>
            <p className={`mt-1 font-mono text-3xl font-bold tracking-[0.3em] ${expired ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{code.code}</p>
            <p className="mt-1 text-xs text-slate-500">
              {expired
                ? 'This code has expired — generate a new one.'
                : `Expires in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}. Your driver enters it in the NearCart driver app (sign-up or Profile).`}
            </p>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Your drivers" description="Drivers who joined your branches with a store code.">
        {branches.length > 1 ? (
          <FilterBar className="mb-4 grid gap-3 md:grid-cols-3">
            <OptionSelect
              value={filterBranchId}
              onValueChange={setFilterBranchId}
              emptyLabel="All branches"
              options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
            />
          </FilterBar>
        ) : null}
        {driversQuery.isLoading ? (
          <LoadingState label="Loading drivers..." variant="list" />
        ) : failed(driversQuery) ? (
          <ErrorState description="Your drivers could not be loaded right now." onRetry={() => void driversQuery.refetch()} />
        ) : (
          <div className="rows-animate-in">
            <DataTable
              items={driversQuery.data ?? []}
              rowKey={(driver) => driver.id}
              empty={<EmptyState title="No drivers yet" description="Generate a store code above and give it to your driver." />}
              columns={[
                {
                  key: 'identity',
                  header: 'Driver',
                  render: (driver) => (
                    <div>
                      <p className="font-medium text-slate-900">{driver.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {driver.phone} · {driver.vehicleType}
                        {driver.vehicleNumber ? ` · ${driver.vehicleNumber}` : ''}
                      </p>
                      {driver.rating ? <p className="text-xs text-slate-500">{formatDriverRating(driver.rating)}</p> : null}
                    </div>
                  ),
                },
                { key: 'branch', header: 'Branch', render: (driver) => driver.branch.name },
                {
                  key: 'status',
                  header: 'Approval',
                  render: (driver) => <StatusBadge value={driver.status} />,
                },
                {
                  key: 'availability',
                  header: 'Right now',
                  render: (driver) =>
                    driver.isBusy ? <Badge tone="warning">On a delivery</Badge> : driver.isOnline ? <Badge tone="success">Online</Badge> : <Badge tone="muted">Offline</Badge>,
                },
                { key: 'joined', header: 'Joined', render: (driver) => formatDateTime(driver.joinedAt) },
                {
                  key: 'actions',
                  header: '',
                  render: (driver) => (
                    <Button size="sm" variant="outline" onClick={() => setRemoving(driver)}>
                      Remove
                    </Button>
                  ),
                },
              ]}
            />
          </div>
        )}
        {(driversQuery.data ?? []).some((driver) => driver.status === 'PENDING_VERIFICATION') ? (
          <InlineNotice className="mt-4">Drivers awaiting approval can't take orders until NearCart verifies them.</InlineNotice>
        ) : null}
      </SectionCard>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => (open ? null : setRemoving(null))}
        title={`Remove ${removing?.fullName ?? 'this driver'}?`}
        description="They go back to being a regular NearCart driver and stop getting your branch's orders."
        confirmLabel="Remove"
        destructive
        loading={removeDriver.isPending}
        onConfirm={async () => {
          if (!removing) return
          try {
            await removeDriver.mutateAsync(removing.id)
            toast.success('Driver removed')
            setRemoving(null)
          } catch (error) {
            toast.error(parseApiError(error).message || 'Could not remove the driver')
          }
        }}
      />
    </div>
  )
}
