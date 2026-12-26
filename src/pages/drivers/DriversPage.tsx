import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'react-hot-toast'

import { formatDriverRating, usePlatformDriversQuery, useSetDriverLicenceMutation, useSuspendDriverMutation, useVerifyDriverMutation, type PlatformDriverFilter } from '@/features/drivers/drivers.api'
import { usePermissions } from '@/hooks/usePermissions'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'
import { ConfirmDialog, DataTable, EmptyState, ErrorState, FilterBar, LoadingState, PageHeader, PaginationControls, StatusBadge } from '@/components/common'
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label, OptionSelect } from '@/components/ui'
import { DRIVER_STATUSES, type Driver } from '@/types/common'
import { getDriverStatusLabel } from '@/lib/labels'
import { cn, formatDate, parseApiError, failed } from '@/lib/utils'

export function DriversPage() {
  const { t } = useTranslation('common')
  const permissions = usePermissions()
  const [status, setStatus] = useState<PlatformDriverFilter | ''>('')
  const [page, setPage] = useState(1)
  const [licenceDriver, setLicenceDriver] = useState<Driver | null>(null)
  const [suspendingDriver, setSuspendingDriver] = useState<Driver | null>(null)
  // verifyMutation is a single shared mutation instance, so its `isPending` flag is global across
  // every row in the table — track which specific driver is being verified so only that row's
  // button shows a loading state instead of every "Verify" button in the list lighting up at once.
  const [verifyingDriverId, setVerifyingDriverId] = useState<string | null>(null)

  const driversQuery = usePlatformDriversQuery(status, permissions.canManageDrivers, page)
  // Verifying/suspending the last driver on the last page empties it; totalPages drops and the
  // pager hides, stranding the admin on "No drivers found". Step back to the last real page.
  const lastPage = Math.max(1, driversQuery.data?.pagination.totalPages ?? 1)
  useEffect(() => {
    if (driversQuery.data && page > lastPage) setPage(lastPage)
  }, [driversQuery.data, page, lastPage])
  const verifyMutation = useVerifyDriverMutation()
  const suspendMutation = useSuspendDriverMutation()

  if (!permissions.canManageDrivers) {
    return <AccessDeniedPage />
  }

  if (driversQuery.isLoading) {
    return <LoadingState label="Loading drivers..." variant="list" />
  }

  if (failed(driversQuery)) {
    return <ErrorState description="Drivers could not be loaded right now." onRetry={() => void driversQuery.refetch()} />
  }

  const drivers = driversQuery.data?.items ?? []

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader
        title="Drivers"
        description="Verify or suspend drivers in the platform-wide delivery pool. Any shop's staff can assign a verified driver to a ready order."
      />

      <FilterBar className="grid gap-3 md:grid-cols-3 xl:grid-cols-4">
        <OptionSelect
          value={status}
          onValueChange={(value) => {
            setPage(1)
            setStatus(value as PlatformDriverFilter | '')
          }}
          emptyLabel={t('allStatuses')}
          options={[...DRIVER_STATUSES.map((item) => ({ value: item as string, label: getDriverStatusLabel(t, item) })), { value: 'LICENCE_ENDED', label: 'Licence ended' }]}
        />
      </FilterBar>

      <div className="rows-animate-in">
        <DataTable
          items={drivers}
          rowKey={(driver) => driver.id}
          empty={<EmptyState title="No drivers found" description="No drivers match this filter yet. Drivers appear here once they self-register in the NearCart driver app." />}
          columns={[
            {
              key: 'identity',
              header: 'Driver',
              render: (driver) => (
                <div>
                  <p className="font-medium text-slate-900">{driver.fullName}</p>
                  <p className="text-xs text-slate-500">{driver.phone}{driver.email ? ` · ${driver.email}` : ''}</p>
                  {driver.rating ? <p className="text-xs text-slate-500">{formatDriverRating(driver.rating)}</p> : null}
                  {(driver.warnings ?? []).map((warning) => (
                    <p className="mt-1 max-w-64 text-sm font-semibold text-rose-700" key={warning}>{warning}</p>
                  ))}
                </div>
              ),
            },
            {
              key: 'vehicle',
              header: 'Vehicle',
              render: (driver) => (
                <div>
                  <p className="text-slate-700">{driver.vehicleType}</p>
                  <p className="text-xs text-slate-500">{driver.vehicleNumber}</p>
                </div>
              ),
            },
            {
              key: 'licence',
              header: 'Licence',
              render: (driver) => (
                <div>
                  <p className={cn('text-slate-700', driver.licence?.ended && 'font-medium text-rose-700')}>{licenceText(driver)}</p>
                  <button type="button" className="text-xs font-medium text-primary underline" onClick={() => setLicenceDriver(driver)}>
                    Change the day
                  </button>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (driver) => <StatusBadge value={driver.status} />,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (driver) => (
                <div className="flex gap-2">
                  {driver.status !== 'VERIFIED' ? (
                    <Button
                      size="sm"
                      loading={verifyMutation.isPending && verifyingDriverId === driver.id}
                      loadingText="Verifying..."
                      disabled={verifyMutation.isPending && verifyingDriverId !== driver.id}
                      onClick={async () => {
                        setVerifyingDriverId(driver.id)
                        try {
                          await verifyMutation.mutateAsync(driver.id)
                          toast.success(`${driver.fullName} verified`)
                        } catch (error) {
                          toast.error(parseApiError(error).message)
                        } finally {
                          setVerifyingDriverId(null)
                        }
                      }}
                    >
                      Verify
                    </Button>
                  ) : null}
                  {driver.status === 'VERIFIED' ? (
                    <Button size="sm" variant="outline" onClick={() => setSuspendingDriver(driver)}>
                      Suspend
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </div>

      <PaginationControls pagination={driversQuery.data?.pagination} onPageChange={setPage} />

      {licenceDriver ? <LicenceDialog key={licenceDriver.id} driver={licenceDriver} onClose={() => setLicenceDriver(null)} /> : null}

      <ConfirmDialog
        open={Boolean(suspendingDriver)}
        onOpenChange={(open) => {
          if (!open) {
            setSuspendingDriver(null)
          }
        }}
        title="Suspend driver"
        description={suspendingDriver ? `${suspendingDriver.fullName} will no longer be assignable to orders until re-verified.` : undefined}
        confirmLabel="Suspend"
        destructive
        loading={suspendMutation.isPending}
        onConfirm={async () => {
          if (!suspendingDriver) {
            return
          }
          try {
            await suspendMutation.mutateAsync(suspendingDriver.id)
            toast.success(`${suspendingDriver.fullName} suspended`)
            setSuspendingDriver(null)
          } catch (error) {
            toast.error(parseApiError(error).message)
          }
        }}
      />
    </div>
  )
}

function licenceText(driver: Driver) {
  if (driver.licence) return `${driver.licence.ended ? 'Ended on' : 'Until'} ${formatDate(driver.licence.endsOn)}`
  return driver.licenseExpiry ? `Until "${driver.licenseExpiry}"` : 'No end date'
}

/** The photo reader got the day wrong, or the driver showed the new licence another way. */
function LicenceDialog({ driver, onClose }: { driver: Driver; onClose: () => void }) {
  const [day, setDay] = useState(driver.licence?.endsOn ?? '')
  const save = useSetDriverLicenceMutation()
  return (
    <Dialog open onOpenChange={(open) => (open || save.isPending ? undefined : onClose())}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Until when is the licence valid?</DialogTitle>
          <DialogDescription>{driver.fullName}. Look at the photo first: a driver without a valid licence can't go online.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate(
              { driverId: driver.id, validUntil: day },
              {
                onSuccess: () => {
                  toast.success('Saved')
                  onClose()
                },
              },
            )
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="licence-day">Last valid day</Label>
            <Input id="licence-day" type="date" className="max-w-48" value={day} onChange={(event) => setDay(event.target.value)} />
            {save.isError ? (
              <p role="alert" className="text-sm text-rose-700">
                {parseApiError(save.error).message}
              </p>
            ) : null}
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={save.isPending} disabled={!day}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
