import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'

interface Notice {
  id: string
  title: string
  message: string
  /** Customers there can't place new orders until it ends. */
  pausesOrders: boolean
  /** Null = everywhere. */
  areaName: string | null
  endsAt: string
}

/** What NearCart tells this shop right now: heavy rain, a curfew, a pause of all orders. */
export function useNoticesQuery() {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['notices', organizationId],
    queryFn: () => unwrapResponse<{ items: Notice[] }>(api.get('/notices')),
    enabled: Boolean(organizationId),
    refetchInterval: 60_000,
  })
}

export type NoticeAudience = 'ALL' | 'CUSTOMERS' | 'SHOPS' | 'DRIVERS'

export interface AdminNotice extends Notice {
  audience: NoticeAudience
  createdAt: string
  endedEarlyAt: string | null
}

export interface NoticePlace {
  id: string
  name: string
  shopName: string
  addressLine1: string | null
  city: string | null
}

export interface NewNotice {
  title: string
  message: string
  audience: NoticeAudience
  pausesOrders: boolean
  minutes: number
  area?: { branchId: string; radiusKm: number }
}

const adminKey = ['platform', 'notices']

export function useAdminNoticesQuery(enabled: boolean) {
  return useQuery({
    queryKey: adminKey,
    queryFn: () => unwrapResponse<{ running: AdminNotice[]; past: AdminNotice[] }>(api.get('/platform/notices')),
    enabled,
    refetchInterval: 60_000,
  })
}

/** Shops to put in the middle of an area. */
export function useNoticePlacesQuery(search: string, enabled: boolean) {
  return useQuery({
    queryKey: ['platform', 'notice-places', search],
    queryFn: () => unwrapResponse<{ items: NoticePlace[] }>(api.get('/platform/notices/places', { params: search ? { search } : undefined })),
    enabled,
  })
}

function useNoticeChange<T>(mutationFn: (value: T) => Promise<AdminNotice>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: adminKey }), queryClient.invalidateQueries({ queryKey: ['notices'] })]),
  })
}

export const useCreateNoticeMutation = () => useNoticeChange((notice: NewNotice) => unwrapResponse<AdminNotice>(api.post('/platform/notices', notice)))

export const useEndNoticeMutation = () => useNoticeChange((id: string) => unwrapResponse<AdminNotice>(api.post(`/platform/notices/${id}/end`)))
