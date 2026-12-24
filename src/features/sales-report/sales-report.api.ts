import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'

/** Amounts are rupees as text. `sales` = orders the shop accepted; rejected, cancelled and returned ones don't count. */
interface Sum {
  sales: number
  revenue: string
}

export interface SoldItem {
  productId: string
  variantId: string
  productName: string
  variantName: string
  sku: string
  quantity: number
  revenue: string
}

export interface UnsoldItem {
  productId: string
  variantId: string
  productName: string
  variantName: string
  onHand: number
  /** Stock x selling price. */
  value: string
}

export interface SalesReport {
  from: string
  to: string
  totals: Sum & { averageOrder: string | null }
  previous: Sum & { from: string; to: string }
  notCompleted: Record<'REJECTED' | 'CANCELLED' | 'RETURNED', number>
  byDay: Array<Sum & { date: string }>
  /** Orders per hour of the day, 0 to 23. */
  byHour: number[]
  bySource: Array<Sum & { source: string }>
  items: SoldItem[]
  itemsTotal: number
  notSelling: { items: UnsoldItem[]; total: number }
}

export interface SalesReportFilters {
  from: string
  to: string
  branchId?: string
}

export function useSalesReportQuery(filters: SalesReportFilters) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: ['sales-report', organizationId, filters],
    queryFn: () => unwrapResponse<SalesReport>(api.get('/analytics/sales-report', { params: filters })),
    enabled: Boolean(organizationId),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
}
