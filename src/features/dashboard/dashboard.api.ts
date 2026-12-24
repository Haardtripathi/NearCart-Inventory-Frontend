import { useQuery } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'
import { useUiStore } from '@/store/ui.store'
import type { PaginatedResponse } from '@/types/api'
import type { DashboardState, InventoryBalance, InventoryLedgerEntry, SalesOrder } from '@/types/inventory'
import type { Product } from '@/types/product'

export const dashboardKeys = {
  summary: (organizationId: string | null, language: string) => ['dashboard', organizationId, language] as const,
  wanted: (organizationId: string | null, language: string) => ['dashboard', organizationId, language, 'wanted'] as const,
  today: (organizationId: string | null) => ['dashboard', organizationId, 'today'] as const,
}

interface TrendDay {
  date: string
  orders: number
  /** Orders that brought in `revenue` (not rejected, cancelled or returned). */
  sales?: number
  revenue: string
}

export interface TodayFigures {
  today: TrendDay | null
  yesterday: TrendDay | null
  newOrders: number
  preparing: number
  ready: number
}

/** Most customers first. */
interface Wanted {
  days: number
  /** Searched near the shop and found nowhere, with what the shop could add for it (never empty). */
  searches: Array<{
    term: string
    customers: number
    items: Array<{ id: string; industryId: string; name: string; imageUrl: string | null }>
  }>
  /** The shop's own sold-out items that customers wait for. */
  waiting: Array<{ productId: string; variantId: string; productName: string; variantName: string | null; imageUrl: string | null; customers: number }>
}

/** What customers near the shop ask for and can't get. */
export function useWantedQuery() {
  const activeOrganizationId = useAuthStore((state) => state.activeOrganizationId)
  const language = useUiStore((state) => state.language)

  return useQuery({
    queryKey: dashboardKeys.wanted(activeOrganizationId, language),
    queryFn: () => unwrapResponse<Wanted>(api.get('/analytics/wanted')),
    enabled: Boolean(activeOrganizationId),
    staleTime: 5 * 60_000,
    retry: false,
  })
}

const OPEN_STATUSES = ['PENDING', 'CONFIRMED', 'READY'] as const

/** What a shop looks at all day: today's sales and the orders waiting for it. The same calls as
 *  the Partner app's home screen; every 30 s while the page is open, as nothing is pushed here. */
export function useTodayQuery() {
  const activeOrganizationId = useAuthStore((state) => state.activeOrganizationId)

  return useQuery({
    queryKey: dashboardKeys.today(activeOrganizationId),
    queryFn: async (): Promise<TodayFigures> => {
      const [overview, ...open] = await Promise.all([
        unwrapResponse<{ salesTrend: TrendDay[] }>(api.get('/analytics/overview')),
        ...OPEN_STATUSES.map((status) =>
          unwrapResponse<PaginatedResponse<SalesOrder>>(api.get('/sales-orders', { params: { page: 1, limit: 1, status } })),
        ),
      ])
      // The last day of the trend is today, in the shop's own calendar (the server decides).
      const [yesterday = null, today = null] = overview.salesTrend.slice(-2)
      const [newOrders, preparing, ready] = open.map((page) => page.pagination.totalItems)
      return { today, yesterday, newOrders, preparing, ready }
    },
    enabled: Boolean(activeOrganizationId),
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })
}

export function useDashboardQuery() {
  const activeOrganizationId = useAuthStore((state) => state.activeOrganizationId)
  const language = useUiStore((state) => state.language)

  return useQuery({
    queryKey: dashboardKeys.summary(activeOrganizationId, language),
    queryFn: async (): Promise<DashboardState> => {
      const [
        totalProducts,
        lowStockItems,
        recentMovements,
        recentOrders,
        importedCandidates,
      ] = await Promise.all([
        unwrapResponse<PaginatedResponse<Product>>(api.get('/products', { params: { page: 1, limit: 1 } })),
        unwrapResponse<PaginatedResponse<InventoryBalance>>(api.get('/inventory/balances', { params: { page: 1, limit: 5, lowStock: true } })),
        unwrapResponse<PaginatedResponse<InventoryLedgerEntry>>(api.get('/inventory/ledger', { params: { page: 1, limit: 6 } })),
        unwrapResponse<PaginatedResponse<SalesOrder>>(api.get('/sales-orders', { params: { page: 1, limit: 6 } })),
        unwrapResponse<PaginatedResponse<Product>>(api.get('/products', { params: { page: 1, limit: 50 } })),
      ])

      return {
        totalProducts: totalProducts.pagination.totalItems,
        // `.items` is capped at the `limit: 5` request above (just enough for the preview list) —
        // confirmed live 2026-08-08: with 6 real low-stock balances in the org, `.items.length`
        // read 5 while `.pagination.totalItems` correctly read 6. The metric card must use the
        // latter, not `lowStockItems.length`, or it silently under-reports past 5.
        lowStockItems: lowStockItems.items,
        lowStockItemsTotal: lowStockItems.pagination.totalItems,
        recentMovements: recentMovements.items,
        recentOrders: recentOrders.items,
        importedMasterProducts: importedCandidates.items.filter((item) => item.sourceType === 'MASTER_TEMPLATE'),
      }
    },
    enabled: Boolean(activeOrganizationId),
    staleTime: 30_000,
    // Surfaces recentOrders, which is order-relevant per the global
    // refetchOnWindowFocus:false default audit (lib/queryClient.ts). This is a 5-endpoint
    // fan-out per fetch, so a tab-focus refetch (not a fixed interval) is the appropriate fix
    // here rather than continuous polling, which would multiply into a lot of backend load.
    refetchOnWindowFocus: true,
  })
}
