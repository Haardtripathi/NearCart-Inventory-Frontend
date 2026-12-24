import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { PageHeader } from '@/components/common'
import { Button, Card } from '@/components/ui'
import { api, unwrapResponse } from '@/lib/axios'
import { formatDateTime, parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'

interface ChatReport {
  id: string
  side: string
  reason: string
  createdAt: string
  message: {
    body: string
    side: string
    chat: { salesOrder: { orderNumber: string } }
  }
}

const endpoint = '/platform/chat-reports'
export function ChatReportsPage() {
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.role)
  const userId = useAuthStore((state) => state.user?.id)
  const queryKey = ['platform-chat-reports', userId]
  const reports = useQuery({
    queryKey,
    queryFn: () => unwrapResponse<{ items: ChatReport[] }>(api.get(endpoint)),
    enabled: role === 'SUPER_ADMIN',
  })
  const review = useMutation({
    mutationFn: (id: string) => unwrapResponse(api.post(`${endpoint}/${encodeURIComponent(id)}/review`)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  })
  if (role !== 'SUPER_ADMIN') return <p role="alert">You don’t have access to chat reports.</p>
  return (
    <div className="space-y-4">
      <PageHeader title="Chat reports" description="Review messages reported by customers, drivers and shops." />
      {reports.isPending ? <p role="status">Loading chat reports…</p> : null}
      {reports.isError ? (
        <div role="alert">
          <p>{parseApiError(reports.error).message}</p>
          <Button variant="outline" onClick={() => void reports.refetch()}>Try again</Button>
        </div>
      ) : null}
      {reports.data?.items.length === 0 ? <p>No chat reports are waiting for review.</p> : null}
      {review.isError ? <p role="alert">{parseApiError(review.error).message}</p> : null}
      {reports.data?.items.map((report) => (
        <Card className="space-y-3 p-4" key={report.id}>
          <h2 className="font-semibold">Order {report.message.chat.salesOrder.orderNumber}</h2>
          <p className="text-sm">Reported by {report.side.toLowerCase()} · {formatDateTime(report.createdAt)}</p>
          <p className="whitespace-pre-wrap break-words">{report.reason}</p>
          <blockquote className="whitespace-pre-wrap break-words border-l-2 pl-3">
            <span className="block text-sm font-medium">Message from {report.message.side.toLowerCase()}</span>
            {report.message.body}
          </blockquote>
          <Button disabled={review.isPending} variant="outline" onClick={() => review.mutate(report.id)}>Mark reviewed</Button>
        </Card>
      ))}
    </div>
  )
}
