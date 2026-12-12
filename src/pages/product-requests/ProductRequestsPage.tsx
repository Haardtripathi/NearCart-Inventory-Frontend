import { useState } from 'react'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common'
import { Button, Textarea } from '@/components/ui'
import { api, unwrapResponse } from '@/lib/axios'
import { formatDateTime, parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'

interface ProductRequest {
  id: string
  shopName: string
  branch: { name: string }
  note: string
  reply: string | null
  createdAt: string
}

interface ProductRequestDetail extends ProductRequest {
  photoDataUrl: string
}

interface RequestPage {
  items: ProductRequest[]
  nextCursor: string | null
}

const endpoint = '/product-requests'
const card = 'space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5'

export function ProductRequestsPage() {
  const { id } = useParams()
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  const staffId = useAuthStore((state) => state.user?.id)
  const key = ['product-requests', organizationId, staffId] as const
  const requests = useInfiniteQuery({
    queryKey: [...key, 'list'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => unwrapResponse<RequestPage>(api.get(endpoint, { params: { before: pageParam }, signal })),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(organizationId && staffId && !id),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  })
  const detail = useQuery({
    queryKey: [...key, 'detail', id],
    queryFn: ({ signal }) => unwrapResponse<ProductRequestDetail>(api.get(`${endpoint}/${id}`, { signal })),
    enabled: Boolean(organizationId && staffId && id),
    gcTime: 0,
    refetchInterval: (query) => query.state.data?.reply ? false : 30_000,
    refetchOnWindowFocus: true,
  })
  const current = id ? detail : requests
  const items = (!requests.isError || requests.isFetchNextPageError) ? requests.data?.pages.flatMap((page) => page.items) ?? [] : []

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        title={id ? 'Product request' : 'Product requests'}
        description={id ? 'Check the item photo and reply to the customer.' : 'See the photos and notes customers send about items they couldn’t find.'}
        actions={id ? <Button asChild variant="outline"><Link to={endpoint}>Back to requests</Link></Button>
          : <Button variant="outline" onClick={() => void current.refetch()} disabled={current.isFetching || !organizationId}>Refresh</Button>}
      />
      {!organizationId ? <EmptyState title="Select an organization" description="Choose a shop to see its product requests." /> : null}
      {organizationId && current.isPending ? <LoadingState label="Loading product requests..." /> : null}
      {current.isError ? <ErrorState description={parseApiError(current.error).message} onRetry={() => void current.refetch()} /> : null}
      {organizationId && staffId && id && detail.data && !detail.isError ? <RequestDetail key={`${organizationId}:${staffId}:${id}`} item={detail.data} queryKey={key} /> : null}
      {!id && !items.length && requests.isSuccess ? <EmptyState title="No product requests yet" description="New customer requests will appear here." /> : null}
      {!id && items.map((item) => (
        <Link className={card + ' block transition hover:border-primary focus-visible:ring-2 focus-visible:ring-ring'} to={`${endpoint}/${item.id}`} key={item.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">{item.shopName}</h2>
            <span className="text-sm text-muted-foreground">{item.reply ? 'Replied' : 'Awaiting reply'}</span>
          </div>
          <p className="line-clamp-2 break-words">{item.note}</p>
          <p className="text-sm text-muted-foreground">{item.branch.name} · {formatDateTime(item.createdAt)}</p>
        </Link>
      ))}
      {!id && requests.hasNextPage ? <Button variant="outline" disabled={requests.isFetchingNextPage} onClick={() => void requests.fetchNextPage()}>{requests.isFetchNextPageError ? 'Retry older requests' : 'Load older requests'}</Button> : null}
    </div>
  )
}

function RequestDetail({ item, queryKey }: { item: ProductRequestDetail; queryKey: readonly [string, string | null, string | undefined] }) {
  const queryClient = useQueryClient()
  const [reply, setReply] = useState('')
  const send = useMutation({
    mutationFn: () => unwrapResponse<ProductRequest>(api.patch(`${endpoint}/${item.id}/reply`, { reply: reply.trim() })),
    onSuccess: (updated) => {
      queryClient.setQueryData<ProductRequestDetail>([...queryKey, 'detail', item.id], { ...item, ...updated })
      void queryClient.invalidateQueries({ queryKey: [...queryKey, 'list'] })
    },
  })

  return (
    <>
      <article className={card}>
        <h2 className="text-lg font-semibold">{item.shopName}</h2>
        <p className="text-sm text-muted-foreground">{item.branch.name} · {formatDateTime(item.createdAt)}</p>
        <img src={item.photoDataUrl} className="max-h-80 w-full rounded-lg bg-muted object-contain" alt="Item requested by the customer" />
        <h3 className="font-semibold">Customer message</h3>
        <p className="whitespace-pre-wrap break-words">{item.note}</p>
      </article>
      {item.reply ? (
        <article className={card}>
          <h3 className="font-semibold">Shop reply</h3>
          <p className="whitespace-pre-wrap break-words">{item.reply}</p>
        </article>
      ) : (
        <form className={card} onSubmit={(event) => { event.preventDefault(); if (reply.trim() && !send.isPending) send.mutate() }}>
          <label className="block text-sm font-semibold">
            Reply to the customer
            <Textarea className="mt-2 font-normal" rows={4} maxLength={500} value={reply} onChange={(event) => setReply(event.target.value)} disabled={send.isPending} required placeholder="Tell them if you stock it and include any helpful details." />
          </label>
          {send.isError ? <p className="text-sm text-destructive" role="alert">{parseApiError(send.error).message}</p> : null}
          <Button type="submit" disabled={!reply.trim() || send.isPending}>{send.isPending ? 'Sending…' : 'Send reply'}</Button>
        </form>
      )}
    </>
  )
}
