import { useQuery } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'

import { PageHeader } from '@/components/common'
import { Button, Card } from '@/components/ui'
import { api, unwrapResponse } from '@/lib/axios'
import { formatDateTime, parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'

interface WaitingAreas {
  customers: number
  items: Array<{ area: string | null; latitude: number; longitude: number; customers: number; lastAskedAt: string }>
}

const people = (count: number) => `${count} ${count === 1 ? 'customer' : 'customers'}`

/** NearCart admins only: where customers asked to be told when a shop delivers to them. */
export function WaitingAreasPage() {
  const role = useAuthStore((state) => state.role)
  const userId = useAuthStore((state) => state.user?.id)
  const areas = useQuery({
    queryKey: ['platform-waiting-areas', userId],
    queryFn: () => unwrapResponse<WaitingAreas>(api.get('/platform/area-requests')),
    enabled: role === 'SUPER_ADMIN',
  })
  if (role !== 'SUPER_ADMIN') return <p role="alert">You don’t have access to this page.</p>
  return (
    <div className="space-y-4">
      <PageHeader
        title="Where people wait"
        description={areas.data?.customers ? `${people(areas.data.customers)} without a shop near them. A good place to look for the next shop.` : 'Places without a shop.'}
      />
      {areas.isPending ? <p role="status">Loading places…</p> : null}
      {areas.isError && !areas.data ? (
        <div role="alert">
          <p>{parseApiError(areas.error).message}</p>
          <Button variant="outline" onClick={() => void areas.refetch()}>Try again</Button>
        </div>
      ) : null}
      {areas.data?.items.length === 0 ? <p>Nobody is waiting. When no shop delivers to a customer, they can ask to be told. Those places show up here.</p> : null}
      {areas.data?.items.map((item) => (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4" key={`${item.latitude},${item.longitude}`}>
          <div>
            <p className="font-medium text-slate-900">{item.area ?? 'Place without a name'}</p>
            <p className="text-sm text-slate-600">{people(item.customers)} · last asked {formatDateTime(item.lastAskedAt)}</p>
          </div>
          <a className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline" href={`https://www.google.com/maps/search/?api=1&query=${item.latitude},${item.longitude}`} target="_blank" rel="noreferrer">
            <MapPin className="h-4 w-4" aria-hidden="true" /> Open map
          </a>
        </Card>
      ))}
    </div>
  )
}
