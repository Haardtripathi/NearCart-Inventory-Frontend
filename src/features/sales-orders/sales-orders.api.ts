import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'
import type { PaginatedResponse } from '@/types/api'
import type { PaymentStatus, OrderSource, SalesOrderStatus } from '@/types/common'
import type { ReplacementChoice, SalesOrder, SalesOrderPayload } from '@/types/inventory'

export interface SalesOrderFilters {
  page?: number
  limit?: number
  search?: string
  branchId?: string
  customerId?: string
  status?: SalesOrderStatus
  paymentStatus?: PaymentStatus
  source?: OrderSource
}

export const salesOrdersKeys = {
  list: (organizationId: string | null, filters: SalesOrderFilters) => ['sales-orders', organizationId, filters] as const,
  detail: (id: string) => ['sales-orders', id] as const,
}

// New orders land here via the marketplace bridge / walk-in entry without any action from
// whoever has this list open — the global QueryClient default (`refetchOnWindowFocus: false`,
// no interval, see lib/queryClient.ts) meant a staff member watching this screen would never see
// a new order appear on its own, not even by tabbing back to the browser. Overridden per-query
// here (not globally) so unrelated screens keep the quieter default. 20s keeps it comfortably
// above the "avoid sub-10s polling" guidance.
const SALES_ORDERS_POLL_INTERVAL_MS = 20_000

export function useSalesOrdersQuery(filters: SalesOrderFilters) {
  const activeOrganizationId = useAuthStore((state) => state.activeOrganizationId)

  return useQuery({
    queryKey: salesOrdersKeys.list(activeOrganizationId, filters),
    queryFn: async () =>
      unwrapResponse<PaginatedResponse<SalesOrder>>(api.get('/sales-orders', { params: filters })),
    enabled: Boolean(activeOrganizationId),
    refetchInterval: SALES_ORDERS_POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })
}

// EXPORT_PAGE_SIZE matches this endpoint's server-side cap (validated 400 above 100 — see
// sales-orders.validation.ts), so each page request is already at the maximum allowed size.
// EXPORT_MAX_PAGES bounds the CSV export feature to 5,000 orders as a sane ceiling against an
// unbounded loop (an org with more matching orders than that should filter by branch/date/status
// first) rather than a real expectation of hitting it in normal use.
const EXPORT_PAGE_SIZE = 100
const EXPORT_MAX_PAGES = 50

/**
 * Fetches every SalesOrder matching `filters` across all pages (used by the CSV export button —
 * see SalesOrdersPage.tsx), not just whatever page is currently on screen. A plain sequential loop
 * rather than `Promise.all`: page N's total-pages count isn't known until page 1 resolves, and
 * this is a rare, user-initiated one-off action, not something worth optimizing for concurrency.
 */
export async function fetchAllSalesOrdersForExport(
  filters: Omit<SalesOrderFilters, 'page' | 'limit'>,
): Promise<SalesOrder[]> {
  const results: SalesOrder[] = []
  let page = 1

  for (; page <= EXPORT_MAX_PAGES; page += 1) {
    const response = await unwrapResponse<PaginatedResponse<SalesOrder>>(
      api.get('/sales-orders', { params: { ...filters, page, limit: EXPORT_PAGE_SIZE } }),
    )
    results.push(...response.items)
    if (page >= response.pagination.totalPages) break
  }

  return results
}

export function useSalesOrderQuery(id?: string) {
  return useQuery({
    queryKey: salesOrdersKeys.detail(id ?? 'unknown'),
    queryFn: async () => unwrapResponse<SalesOrder>(api.get(`/sales-orders/${id}`)),
    enabled: Boolean(id),
    // A single order's detail page is exactly where a staff member watches for the next status
    // change (confirm -> ready -> driver assigned -> out for delivery -> delivered) — same
    // rationale as the list query above, just a shorter interval since there's only one row to
    // fetch and the payoff (seeing "driver assigned" appear live) matters more here.
    refetchInterval: (query) => (query.state.data?.addingItems ? 5_000 : 15_000),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  })
}

export function useCreateSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: SalesOrderPayload) =>
      unwrapResponse<SalesOrder>(api.post('/sales-orders', payload)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['sales-orders'] })
    },
  })
}

export function useUpdateSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<SalesOrderPayload> }) =>
      unwrapResponse<SalesOrder>(api.patch(`/sales-orders/${id}`, payload)),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(variables.id) }),
      ])
    },
  })
}

export function useConfirmSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/confirm`)),
    onSuccess: async (_, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(id) }),
      ])
    },
  })
}

export function useRejectSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, rejectionReason }: { id: string; rejectionReason: string }) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/reject`, { rejectionReason })),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(variables.id) }),
      ])
    },
  })
}

export function useCancelSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/cancel`)),
    onSuccess: async (_, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(id) }),
      ])
    },
  })
}

export function useDeliverSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/deliver`)),
    onSuccess: async (_, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(id) }),
      ])
    },
  })
}

export interface MarkReadyChoice {
  id: string
  /** Omitted = NEARCART (nearest free driver — the backend's default). */
  dispatchMode?: 'NEARCART' | 'OWN_DRIVER'
  /** Required with OWN_DRIVER: one of the order branch's own drivers, online and free. */
  driverId?: string
}

// CONFIRMED -> READY. `PATCH /api/sales-orders/:id/mark-ready` with an optional
// `{ dispatchMode, driverId }` body, same as the Partner app. A combinedDelivery order only
// accepts NEARCART; an OWN_DRIVER pick that went offline/busy is a 409 and the order stays
// CONFIRMED.
export function useMarkSalesOrderReadyMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, dispatchMode, driverId }: MarkReadyChoice) =>
      unwrapResponse<SalesOrder>(
        api.patch(
          `/sales-orders/${id}/mark-ready`,
          dispatchMode ? { dispatchMode, ...(dispatchMode === 'OWN_DRIVER' && driverId ? { driverId } : {}) } : undefined,
        ),
      ),
    onSuccess: async (_, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(id) }),
      ])
    },
  })
}

/** POST /sales-orders/:id/more-time — the customer sees the new time. Twice per order at most. */
export function useMoreTimeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, minutes }: { id: string; minutes: number }) => unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/more-time`, { minutes })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
  })
}

// Requires status READY. Per PHASE1_REQUIREMENTS.md: `POST /api/sales-orders/:id/assign-driver`
// with body `{ driverId }`, sets `assignedDriverId`.
export function useAssignSalesOrderDriverMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, driverId }: { id: string; driverId: string }) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/assign-driver`, { driverId })),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(variables.id) }),
      ])
    },
  })
}

// READY order with no driver -> let NearCart pick the nearest free driver (or re-pick after an
// own driver declined/timed out). OWN_DRIVER without a driver only works for an order packed long
// before its hour: it settles who delivers. `POST /api/sales-orders/:id/dispatch`.
export function useDispatchSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, dispatchMode = 'NEARCART' }: { id: string; dispatchMode?: 'NEARCART' | 'OWN_DRIVER' }) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/dispatch`, { dispatchMode })),
    onSuccess: async (_, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(id) }),
      ])
    },
  })
}

export function useReplaceSalesOrderDriverMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; dispatchMode: 'NEARCART' | 'OWN_DRIVER'; driverId?: string; reason?: string } & NonNullable<SalesOrder['driverReplacement']>) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/replace-driver`, body)),
    onSettled: async (_data, _error, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(id) }),
      ])
    },
  })
}

export interface ProposePartialPayload {
  id: string
  /** Every order line with what the shop can supply (0 = none), never more than ordered. */
  items: Array<{ salesOrderItemId: string; availableQuantity: number; replacement?: { variantId: string; quantity: number } }>
  /** Optional one-liner the customer sees. */
  note?: string
}

// "Some items unavailable": `POST /api/sales-orders/:id/propose-partial` (MANAGER_ROLES, PENDING
// only, at least one line must stay above 0). The order stays PENDING while the customer decides;
// the backend confirms/cancels it on their answer and pushes the shop. No stock moves here.
export function usePricePhotoItemsMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, lines }: { id: string; lines: Array<{ lineId: string; unitPrice: number | null }> }) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/photo-items/price`, { lines })),
    onSettled: async (_data, _error, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(variables.id) }),
      ])
    },
  })
}

/** What to offer for an item the shop is short of. Without a term: the closest things in stock. */
export function useReplacementsQuery(orderId: string, itemId: string, search: string) {
  return useQuery({
    queryKey: ['sales-orders', 'replacements', orderId, itemId, search] as const,
    queryFn: () =>
      unwrapResponse<{ items: ReplacementChoice[] }>(
        api.get(`/sales-orders/${orderId}/items/${itemId}/replacements`, { params: search ? { search } : undefined }),
      ),
    placeholderData: keepPreviousData,
  })
}

/** "Something is missing" after accepting: the order gets smaller at once and the customer is told. */
export function useTakeOffItemsMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, ...body }: { id: string; items: Array<{ salesOrderItemId: string; availableQuantity: number }>; soldOut: boolean }) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/take-off`, body)),
    onSettled: async (_data, _error, { id }) => {
      await Promise.all(
        [['sales-orders'], salesOrdersKeys.detail(id), ['inventory']].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      )
    },
  })
}

export function useProposePartialSalesOrderMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ id, items, note }: ProposePartialPayload) =>
      unwrapResponse<SalesOrder>(api.post(`/sales-orders/${id}/propose-partial`, { items, ...(note ? { note } : {}) })),
    onSuccess: async (_, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
        queryClient.invalidateQueries({ queryKey: salesOrdersKeys.detail(variables.id) }),
      ])
    },
  })
}
