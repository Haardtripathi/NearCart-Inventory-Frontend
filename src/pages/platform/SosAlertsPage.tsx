import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPin, Phone } from 'lucide-react'

import { PageHeader } from '@/components/common'
import { Button, Card, Input } from '@/components/ui'
import { api, unwrapResponse } from '@/lib/axios'
import { formatDateTime, parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'

interface SosAlert {
  id: string
  kind: 'ACCIDENT' | 'UNSAFE' | 'OTHER'
  latitude: number | null
  longitude: number | null
  orderNumbers: string | null
  createdAt: string
  resolvedAt: string | null
  note: string | null
  driver: { fullName: string; phone: string; vehicleType: string; vehicleNumber: string; lastKnownLatitude: number | null; lastKnownLongitude: number | null; lastLocationAt: string | null }
}

const endpoint = '/platform/sos-alerts'
const KIND = { ACCIDENT: 'Had an accident', UNSAFE: "Doesn't feel safe", OTHER: 'Needs help' }
const mapLink = (latitude: number, longitude: number) => `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`

/** Drivers who pressed SOS. The page refreshes by itself: leave it open while somebody needs help. */
export function SosAlertsPage() {
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.role)
  const userId = useAuthStore((state) => state.user?.id)
  const queryKey = ['platform-sos-alerts', userId]
  const alerts = useQuery({
    queryKey,
    queryFn: () => unwrapResponse<{ open: SosAlert[]; closed: SosAlert[] }>(api.get(endpoint)),
    enabled: role === 'SUPER_ADMIN',
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  })
  const close = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string }) => unwrapResponse(api.post(`${endpoint}/${encodeURIComponent(id)}/resolve`, note ? { note } : {})),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  })
  if (role !== 'SUPER_ADMIN') return <p role="alert">You don’t have access to SOS alerts.</p>
  return (
    <div className="space-y-4">
      <PageHeader title="Driver SOS" description="Drivers who asked for help on the road. Call them first, then close the alert." />
      {alerts.isPending ? <p role="status">Loading SOS alerts…</p> : null}
      {alerts.isError ? (
        <div role="alert">
          <p>{parseApiError(alerts.error).message}</p>
          <Button variant="outline" onClick={() => void alerts.refetch()}>Try again</Button>
        </div>
      ) : null}
      {alerts.data?.open.length === 0 ? <p>Nobody needs help right now.</p> : null}
      {close.isError ? <p role="alert">{parseApiError(close.error).message}</p> : null}
      {alerts.data?.open.map((alert) => (
        <OpenAlert key={alert.id} alert={alert} busy={close.isPending} onClose={(note) => close.mutate({ id: alert.id, note })} />
      ))}
      {alerts.data && alerts.data.closed.length > 0 ? (
        <>
          <h2 className="pt-4 font-semibold">Closed</h2>
          {alerts.data.closed.map((alert) => (
            <Card className="p-4 text-sm" key={alert.id}>
              <p className="font-medium">{alert.driver.fullName}: {KIND[alert.kind].toLowerCase()}</p>
              <p className="text-slate-600">{formatDateTime(alert.createdAt)}{alert.resolvedAt ? `, closed ${formatDateTime(alert.resolvedAt)}` : ''}</p>
              {alert.note ? <p className="mt-1 whitespace-pre-wrap break-words">{alert.note}</p> : null}
            </Card>
          ))}
        </>
      ) : null}
    </div>
  )
}

function OpenAlert({ alert, busy, onClose }: { alert: SosAlert; busy: boolean; onClose: (note: string) => void }) {
  const [note, setNote] = useState('')
  const { driver } = alert
  return (
    <Card className="space-y-3 border-rose-300 bg-rose-50 p-4">
      <h2 className="text-lg font-semibold text-rose-900">{driver.fullName}: {KIND[alert.kind].toLowerCase()}</h2>
      <p className="text-sm">
        {formatDateTime(alert.createdAt)} · {driver.vehicleType.toLowerCase()} {driver.vehicleNumber}
        {alert.orderNumbers ? ` · orders ${alert.orderNumbers}` : ''}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild><a href={`tel:${driver.phone}`}><Phone className="h-4 w-4" /> Call {driver.phone}</a></Button>
        {alert.latitude != null && alert.longitude != null ? (
          <Button asChild variant="outline"><a href={mapLink(alert.latitude, alert.longitude)} rel="noreferrer" target="_blank"><MapPin className="h-4 w-4" /> Where they pressed SOS</a></Button>
        ) : null}
        {driver.lastKnownLatitude != null && driver.lastKnownLongitude != null ? (
          <Button asChild variant="outline"><a href={mapLink(driver.lastKnownLatitude, driver.lastKnownLongitude)} rel="noreferrer" target="_blank"><MapPin className="h-4 w-4" /> Last place{driver.lastLocationAt ? `, ${formatDateTime(driver.lastLocationAt)}` : ''}</a></Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input aria-label="What happened" maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="What happened? (for later)" value={note} />
        <Button disabled={busy} onClick={() => onClose(note.trim())} variant="outline">The driver is safe: close</Button>
      </div>
    </Card>
  )
}
