import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'

export interface ShopReview {
  id: string
  rating: number
  comment: string | null
  createdAt: string
  reviewerName: string
  orderNumber: string
  shopName: string
  reply: string | null
  repliedAt: string | null
}

interface ReviewPage {
  items: ShopReview[]
  meta: { page: number; totalPages: number; averageRating: number | null; reviewCount: number; toAnswer: number }
}

export function useReviewsQuery(filters: { branchId?: string; page: number; toAnswer: boolean }) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['reviews', organizationId, filters],
    queryFn: () => unwrapResponse<ReviewPage>(api.get('/reviews', { params: filters })),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
  })
}

export type ReviewReportReason = 'RUDE' | 'PRIVATE' | 'NOT_TRUE' | 'OTHER'

export function useReportReviewMutation() {
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: ReviewReportReason }) => unwrapResponse(api.post(`/reviews/${id}/report`, { reason })),
  })
}

/** An empty text takes the answer back. */
export function useAnswerReviewMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) => unwrapResponse<ShopReview>(api.put(`/reviews/${id}/reply`, { text })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['reviews'] }),
  })
}
