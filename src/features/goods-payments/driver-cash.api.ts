import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { api, unwrapResponse } from '@/lib/axios'
import type { PaginatedResponse } from '@/types/api'
import type { SalesOrderStatus } from '@/types/common'
import type { GoodsPayment } from '@/types/inventory'
import { nullIfMissing } from './goods-payments.api'

export type DisputeOutcome = 'PAID' | 'NOT_PAID' | 'REFUNDED' | 'NOT_REFUNDED'

export interface GoodsDispute extends Omit<GoodsPayment, 'paymentId'> {
  id: string
  reason: 'NO_ANSWER' | 'NOT_RECEIVED' | 'REFUND_NOT_GIVEN' | 'REFUND_NO_ANSWER' | 'REFUND_DISPUTED' | null
  since: string | null
  order: { id: string; orderNumber: string; status: SalesOrderStatus }
  shop: { branchId: string; name: string; organizationName: string; phone: string | null }
  driver: { id: string; fullName: string; phone: string }
  /** What the server accepts as a decision for this payment. */
  outcomes: DisputeOutcome[]
  events: Array<{ type: string; side: 'DRIVER' | 'SHOP' | 'ADMIN' | 'SYSTEM'; amount: number; note: string | null; createdAt: string }>
}

export interface DriverWeek {
  driver: { id: string; fullName: string; phone: string }
  deliveryCollected: number
  earned: number
  /** Above zero NearCart owes the driver, below zero the driver owes NearCart. */
  balance: number
  settledAt: string | null
  note: string | null
}

const DISPUTES_PAGE_SIZE = 20
const disputesKey = (page: number) => ['platform', 'cash', 'disputes', page] as const

/** Open disputes, the longest waiting first. `null` = the backend does not know them yet. */
export function useGoodsDisputesQuery(page: number, enabled = true) {
  const { role } = useAuth()
  return useQuery({
    queryKey: disputesKey(page),
    queryFn: () => nullIfMissing(unwrapResponse<PaginatedResponse<GoodsDispute>>(api.get('/platform/cash/disputes', { params: { page, limit: DISPUTES_PAGE_SIZE } }))),
    enabled: enabled && role === 'SUPER_ADMIN',
    refetchInterval: (query) => (query.state.data === null ? false : 60_000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  })
}

export function useResolveDisputeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ paymentId, ...body }: { paymentId: string; outcome: DisputeOutcome; note: string }) =>
      unwrapResponse<GoodsDispute>(api.post(`/platform/cash/disputes/${paymentId}/resolve`, body)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['platform', 'cash', 'disputes'] }),
  })
}

/** Monday to Sunday (India). Any day of the week will do; none = this week. */
export function useDriverWeeksQuery(day?: string) {
  const { role } = useAuth()
  return useQuery({
    queryKey: ['platform', 'cash', 'weeks', day ?? 'now'],
    queryFn: () => nullIfMissing(unwrapResponse<{ start: string; end: string; items: DriverWeek[] }>(api.get('/platform/cash/weeks', { params: { start: day } }))),
    enabled: role === 'SUPER_ADMIN',
    refetchOnWindowFocus: true,
  })
}

export function useSettleWeekMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: { driverId: string; weekStart: string; note?: string }) => unwrapResponse<DriverWeek>(api.post('/platform/cash/weeks/settle', body)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['platform', 'cash', 'weeks'] }),
  })
}
