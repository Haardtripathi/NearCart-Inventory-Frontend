import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'

/** NearCart admins only: a review somebody reported. */
export interface ReportedReview {
  id: string
  shopName: string
  orderNumber: string
  reviewerName: string
  rating: number
  comment: string | null
  reply: string | null
  createdAt: string
  reportedAt: string
  reports: Array<{ from: 'SHOP' | 'CUSTOMER'; reason: string }>
}

export type ReportedReviewDecision = 'KEEP' | 'REMOVE_WORDS' | 'REMOVE_ANSWER'

const queryKey = ['reported-reviews']

export function useReportedReviewsQuery() {
  const isAdmin = useAuthStore((state) => state.role) === 'SUPER_ADMIN'
  return useQuery({
    queryKey,
    queryFn: () => unwrapResponse<{ items: ReportedReview[] }>(api.get('/platform/review-reports')),
    enabled: isAdmin,
  })
}

export function useDecideReportedReviewMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: ReportedReviewDecision }) => unwrapResponse(api.post(`/platform/review-reports/${id}`, { decision })),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}
