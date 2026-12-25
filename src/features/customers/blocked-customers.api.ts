import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { salesOrdersKeys } from '@/features/sales-orders/sales-orders.api'
import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'
import type { CustomerHistory } from '@/types/inventory'

interface BlockedCustomer {
  id: string
  name: string
  phone: string
  reason: string | null
  createdAt: string
}

/** People this shop takes no NearCart orders from. */
export function useBlockedCustomersQuery() {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['customers', organizationId, 'blocked'],
    queryFn: () => unwrapResponse<{ items: BlockedCustomer[] }>(api.get('/customers/blocked')),
    enabled: Boolean(organizationId),
  })
}

/** No new orders from the customer of this order. Running ones stay. */
export function useBlockCustomerMutation(orderId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => unwrapResponse<{ customerHistory: CustomerHistory }>(api.post(`/sales-orders/${orderId}/block-customer`, {})),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(orderId) }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
      ]),
  })
}

export function useUnblockCustomerMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => unwrapResponse(api.delete(`/customers/blocked/${id}`)),
    onSettled: () =>
      Promise.all([queryClient.invalidateQueries({ queryKey: ['customers'] }), queryClient.invalidateQueries({ queryKey: ['sales-orders'] })]),
  })
}
