import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'

import { salesOrdersKeys } from '@/features/sales-orders/sales-orders.api'
import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'
import type { PaginatedResponse } from '@/types/api'
import type { SalesOrderStatus } from '@/types/common'
import type { GoodsPayment, NotificationLog, SalesOrder } from '@/types/inventory'

/** One payment in "Money with drivers". `id` is the paymentId. */
export interface GoodsPaymentItem extends Omit<GoodsPayment, 'paymentId'> {
  id: string
  order: { id: string; orderNumber: string; status: SalesOrderStatus }
  branch: { id: string; name: string }
  driver: { id: string; fullName: string; phone: string }
  todo: 'ANSWER' | 'GIVE_BACK' | 'WAIT_FOR_DRIVER' | null
  /** NearCart is deciding about it. */
  withNearCart: boolean
  createdAt: string
}

export interface GoodsPaymentsPage extends PaginatedResponse<GoodsPaymentItem> {
  totals: { waitingForAnswer: number; owedAfterDelivery: number; refundsToGive: number }
}

const HISTORY_PAGE_SIZE = 20

const fetchPayments = (state: 'open' | 'all', page: number, limit: number) =>
  unwrapResponse<GoodsPaymentsPage>(api.get('/goods-payments', { params: { state, page, limit } }))

/** `null` instead of an error where the backend does not know the page yet. */
export async function nullIfMissing<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) return null
    throw error
  }
}

/**
 * Everything still open between this shop and its drivers. Polled, because the driver stands at
 * the counter waiting for the answer. `null` = the backend does not know this feature yet; then it
 * is not asked again.
 */
export function useOpenGoodsPaymentsQuery() {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['goods-payments', organizationId, 'open'],
    queryFn: () => nullIfMissing(fetchPayments('open', 1, 100)),
    enabled: Boolean(organizationId),
    staleTime: 5_000,
    refetchInterval: (query) => (query.state.data === null ? false : 15_000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })
}

/** "Money with drivers" is only worth a place in the menu once a driver has paid this shop. */
export function useHasDriverMoney(): boolean {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  const open = useOpenGoodsPaymentsQuery().data
  const history = useQuery({
    queryKey: ['goods-payments', organizationId, 'any'],
    queryFn: () => fetchPayments('all', 1, 1),
    enabled: Boolean(organizationId) && open?.items.length === 0,
    staleTime: 5 * 60_000,
  })
  return Boolean(open?.items.length || history.data?.pagination.totalItems)
}

export function useGoodsPaymentHistoryQuery(page: number, enabled: boolean) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['goods-payments', organizationId, 'history', page],
    queryFn: () => fetchPayments('all', page, HISTORY_PAGE_SIZE),
    enabled: enabled && Boolean(organizationId),
    staleTime: 5_000,
    placeholderData: keepPreviousData,
  })
}

/** Whether the shop was told that a driver could not pay for this order (alert GOODS_NO_CASH). */
export function useNoCashAlertQuery(orderId: string, enabled: boolean) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['notifications', organizationId, 'no-cash', orderId],
    queryFn: async () => {
      const { items } = await unwrapResponse<PaginatedResponse<NotificationLog>>(api.get('/notifications', { params: { page: 1, limit: 50 } }))
      return items.some(({ data }) => data?.type === 'GOODS_NO_CASH' && data.salesOrderId === orderId)
    },
    enabled,
    staleTime: 15_000,
  })
}

/** Every action answers with the full order; show that at once and refresh the lists behind it. A
 *  refused action means a colleague or the driver was faster, so everything is read again then too. */
function useGoodsPaymentMutation<TVariables extends { orderId: string }>(action: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ orderId, ...body }: TVariables) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${orderId}/goods-payment/${action}`, body)),
    onSuccess: (order) => queryClient.setQueryData(salesOrdersKeys.detail(order.id), order),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['goods-payments'] })
      void queryClient.invalidateQueries({ queryKey: ['sales-orders'] })
    },
  })
}

/** "Did you get it?" Any staff member. */
export const useAnswerGoodsPaymentMutation = () =>
  useGoodsPaymentMutation<{ orderId: string; received: boolean; paymentId?: string }>('answer')

/** "I gave it back." Managers. */
export const useRefundGivenMutation = () => useGoodsPaymentMutation<{ orderId: string; paymentId?: string }>('refund-given')

/** The driver may take the goods now and pay later. Managers, while the order waits for pickup. */
export const useAllowPayAfterDeliveryMutation = () => useGoodsPaymentMutation<{ orderId: string }>('allow-after-delivery')
