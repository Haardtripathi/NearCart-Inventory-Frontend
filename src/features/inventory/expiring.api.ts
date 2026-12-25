import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'

/** One delivery that expires soon. `left` is about how much of it is still on the shelf. */
export interface ExpiringItem {
  id: string
  product: { id: string; name: string; imageUrl: string | null }
  variant: { id: string; name: string }
  branch: { id: string; name: string }
  /** "2027-01-15" */
  expiryDate: string
  /** Below 0 = already expired. */
  daysLeft: number
  left: number
}

export function useExpiringQuery(days: number) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['inventory', 'expiring', organizationId, days],
    queryFn: () => unwrapResponse<{ items: ExpiringItem[]; expired: number }>(api.get('/inventory/expiring', { params: { days } })),
    enabled: Boolean(organizationId),
  })
}

/** `removed` pieces leave the stock; 0 = they were all sold. */
export function useClearExpiringMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, removed }: { id: string; removed: number }) => unwrapResponse(api.post(`/inventory/expiring/${id}/clear`, { removed })),
    onSettled: () => Promise.all(['inventory', 'dashboard', 'analytics'].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))),
  })
}

/** An item that recent sales will empty soon. */
export interface ReorderSuggestion {
  variantId: string
  productId: string
  productName: string
  variantName: string
  branch: { id: string; name: string }
  available: string
  velocityPerDay: string
  daysOfStockLeft: number
  reorderLevel: string
}

export function useReorderSuggestionsQuery() {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['analytics', 'reorder-suggestions', organizationId],
    queryFn: () => unwrapResponse<{ items: ReorderSuggestion[]; windowDays: number; totalCount?: number }>(api.get('/analytics/reorder-suggestions')),
    enabled: Boolean(organizationId),
  })
}
