import { useState } from 'react'
import { toast } from 'react-hot-toast'

import {
  useAdminNoticesQuery,
  useCreateNoticeMutation,
  useEndNoticeMutation,
  useNoticePlacesQuery,
  type AdminNotice,
  type NoticeAudience,
  type NoticePlace,
} from '@/features/notices/notices.api'
import { ConfirmDialog, EmptyState, ErrorState, LoadingState, PageHeader, SearchInput, SectionCard } from '@/components/common'
import { CheckboxField, FormField } from '@/components/forms'
import { Badge, Button, Card, Input, OptionSelect, Textarea } from '@/components/ui'
import { useDebounce } from '@/hooks/useDebounce'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'
import { useAuthStore } from '@/store/auth.store'
import { formatDateTime, parseApiError } from '@/lib/utils'

const AUDIENCES: Array<{ label: string; value: NoticeAudience }> = [
  { label: 'Everyone', value: 'ALL' },
  { label: 'Customers', value: 'CUSTOMERS' },
  { label: 'Shops', value: 'SHOPS' },
  { label: 'Drivers', value: 'DRIVERS' },
]
const HOW_LONG = [
  { value: '60', label: '1 hour' },
  { value: '180', label: '3 hours' },
  { value: '360', label: '6 hours' },
  { value: '720', label: '12 hours' },
  { value: '1440', label: '1 day' },
  { value: '4320', label: '3 days' },
  { value: '10080', label: '1 week' },
]
const HOW_FAR = ['3', '5', '10', '25'].map((value) => ({ value, label: `${value} km` }))
const WHERE = [
  { value: 'everywhere', label: 'Everywhere' },
  { value: 'area', label: 'Around a shop' },
]

const plain = (name: string) => name.replace(/[^\p{L}\p{N}]+/gu, ' ')
/** Many shops call their only branch like the shop itself. */
const placeName = (place: NoticePlace) => (plain(place.shopName) === plain(place.name) ? place.name : `${place.shopName}, ${place.name}`)

/** NearCart admins only: tell everyone in an area something, or stop new orders there for a while. */
export function NoticesPage() {
  const isAdmin = useAuthStore((state) => state.role) === 'SUPER_ADMIN'
  const { data, isPending, error, refetch } = useAdminNoticesQuery(isAdmin)
  const end = useEndNoticeMutation()
  const [ending, setEnding] = useState<AdminNotice | null>(null)

  if (!isAdmin) return <AccessDeniedPage />

  const card = (notice: AdminNotice, runs: boolean) => (
    <Card className="p-4" key={notice.id}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">{notice.title}</p>
        {notice.pausesOrders ? <Badge tone={runs ? 'warning' : 'muted'}>{runs ? 'Orders paused' : 'Paused orders'}</Badge> : null}
      </div>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800">{notice.message}</p>
      <p className="mt-1 text-xs text-slate-500">
        {AUDIENCES.find((audience) => audience.value === notice.audience)?.label} · {notice.areaName ?? 'everywhere'} ·{' '}
        {runs ? `until ${formatDateTime(notice.endsAt)}` : `ended ${formatDateTime(notice.endedEarlyAt ?? notice.endsAt)}`}
      </p>
      {runs ? (
        <Button size="sm" variant="outline" className="mt-3" onClick={() => setEnding(notice)}>
          {notice.pausesOrders ? 'Take orders again' : 'End now'}
        </Button>
      ) : null}
    </Card>
  )

  return (
    <div className="animate-fade-in-up space-y-6">
      <PageHeader title="Notices" description="Rain, a curfew, a festival: tell everyone at once. A notice shows on the first screen of the apps until it ends." />
      <NewNotice />
      {isPending ? (
        <LoadingState label="Loading notices..." variant="list" />
      ) : !data ? (
        <ErrorState description={parseApiError(error).message} onRetry={() => void refetch()} />
      ) : data.running.length === 0 && data.past.length === 0 ? (
        <EmptyState title="No notices yet" description="Write the first one above." />
      ) : (
        <>
          {data.running.length > 0 ? <h2 className="font-semibold">Running now</h2> : null}
          {data.running.map((notice) => card(notice, true))}
          {data.past.length > 0 ? <h2 className="font-semibold">Ended</h2> : null}
          {data.past.map((notice) => card(notice, false))}
        </>
      )}
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => (open ? undefined : setEnding(null))}
        title={ending?.pausesOrders ? 'Take orders again now?' : 'End this notice now?'}
        description={ending?.pausesOrders ? 'Shops and drivers there get a message.' : 'It disappears from the apps.'}
        confirmLabel={ending?.pausesOrders ? 'Yes, take orders again' : 'Yes, end it'}
        loading={end.isPending}
        onConfirm={async () => {
          if (!ending) return
          try {
            await end.mutateAsync(ending.id)
            toast.success(ending.pausesOrders ? 'Customers can order again' : 'Notice ended')
            setEnding(null)
          } catch (reason) {
            toast.error(parseApiError(reason).message)
          }
        }}
      />
    </div>
  )
}

function NewNotice() {
  const create = useCreateNoticeMutation()
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [pausesOrders, setPausesOrders] = useState(false)
  const [audience, setAudience] = useState<NoticeAudience>('ALL')
  const [minutes, setMinutes] = useState('180')
  const [where, setWhere] = useState('everywhere')
  const [place, setPlace] = useState<NoticePlace | null>(null)
  const [radiusKm, setRadiusKm] = useState('5')
  const [search, setSearch] = useState('')
  /** Set while the admin is asked once more before orders are paused. Holds the end time shown. */
  const [checking, setChecking] = useState<string | null>(null)
  const places = useNoticePlacesQuery(useDebounce(search.trim()), where === 'area' && !place)

  const ready = title.trim().length >= 3 && message.trim().length >= 3 && (where === 'everywhere' || place !== null)
  const area = where === 'area' && place ? `within ${radiusKm} km of ${placeName(place)}` : 'everywhere'

  const send = async () => {
    try {
      await create.mutateAsync({
        title: title.trim(),
        message: message.trim(),
        audience: pausesOrders ? 'ALL' : audience,
        pausesOrders,
        minutes: Number(minutes),
        ...(where === 'area' && place ? { area: { branchId: place.id, radiusKm: Number(radiusKm) } } : {}),
      })
      toast.success(pausesOrders ? 'New orders are paused' : 'Notice sent')
      setTitle('')
      setMessage('')
      setPausesOrders(false)
    } catch {
      // Shown above the button.
    } finally {
      setChecking(null)
    }
  }

  return (
    <SectionCard title="Write a notice">
      <div className="space-y-4">
        <FormField label="Title" required>
          <Input maxLength={80} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Heavy rain in Ahmedabad" />
        </FormField>
        <FormField label="Message" required>
          <Textarea
            maxLength={300}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="e.g. Deliveries may take longer than usual. Please be patient with the drivers."
          />
        </FormField>
        <CheckboxField
          checked={pausesOrders}
          label="Pause new orders"
          description="Customers can't order until it ends. Running orders go on."
          onCheckedChange={setPausesOrders}
        />
        <div className="grid gap-4 md:grid-cols-3">
          {pausesOrders ? null : (
            <FormField label="Who sees it">
              <OptionSelect value={audience} onValueChange={(value) => setAudience(value as NoticeAudience)} options={AUDIENCES} />
            </FormField>
          )}
          <FormField label="How long">
            <OptionSelect value={minutes} onValueChange={setMinutes} options={HOW_LONG} />
          </FormField>
          <FormField label="Where">
            <OptionSelect value={where} onValueChange={setWhere} options={WHERE} />
          </FormField>
        </div>
        {where === 'area' ? (
          place ? (
            <div className="grid items-end gap-4 md:grid-cols-3">
              <p className="text-sm md:col-span-2">
                Around <strong>{placeName(place)}</strong>{' '}
                <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={() => setPlace(null)}>
                  Change
                </button>
              </p>
              <FormField label="How far around it">
                <OptionSelect value={radiusKm} onValueChange={setRadiusKm} options={HOW_FAR} />
              </FormField>
            </div>
          ) : (
            <div className="space-y-2">
              <SearchInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search the shop in the middle" />
              {places.isError ? <p className="text-sm text-rose-700">{parseApiError(places.error).message}</p> : null}
              <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
                {(places.data?.items ?? []).map((option) => (
                  <li key={option.id}>
                    <button type="button" className="block w-full px-3 py-2 text-left hover:bg-slate-50" onClick={() => setPlace(option)}>
                      <span className="block text-sm font-medium text-slate-900">{placeName(option)}</span>
                      <span className="block text-xs text-slate-500">{[option.addressLine1, option.city].filter(Boolean).join(', ')}</span>
                    </button>
                  </li>
                ))}
                {places.data?.items.length === 0 ? <li className="px-3 py-2 text-sm text-slate-500">No shop found.</li> : null}
              </ul>
            </div>
          )
        ) : null}
        {create.isError ? (
          <p role="alert" className="text-sm text-rose-700">
            {parseApiError(create.error).message}
          </p>
        ) : null}
        <Button
          variant={pausesOrders ? 'destructive' : 'default'}
          disabled={!ready}
          loading={create.isPending}
          loadingText="Sending..."
          onClick={() => (pausesOrders ? setChecking(formatDateTime(new Date(Date.now() + Number(minutes) * 60_000).toISOString())) : void send())}
        >
          {pausesOrders ? 'Pause orders' : 'Send notice'}
        </Button>
      </div>
      <ConfirmDialog
        open={checking !== null}
        onOpenChange={(open) => (open ? undefined : setChecking(null))}
        title="Pause new orders?"
        description={`No customer ${area === 'everywhere' ? 'anywhere' : area} can order until ${checking ?? ''}. Shops and drivers get a message.`}
        confirmLabel="Yes, pause orders"
        destructive
        loading={create.isPending}
        onConfirm={() => void send()}
      />
    </SectionCard>
  )
}
