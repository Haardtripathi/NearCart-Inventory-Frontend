import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import type { Driver, DriverRating, DriverShopCode, DriverStatus, DriverSummary, ListState, ShopDriver } from '@/types/common'

/**
 * Platform-wide gig-driver pool (Swiggy/Zomato-style) — see PHASE1_REQUIREMENTS.md
 * "Driver API contract" (locked 2026-07-24). Two consumers of this module:
 *
 *  - Org-staff assignment (`useVerifiedDriversQuery`): any shop's MANAGER_ROLES staff can see
 *    the shared VERIFIED pool to assign a driver to a READY sales order.
 *  - Platform-admin verification (`usePlatformDriversQuery` + verify/suspend mutations):
 *    Inventory SUPER_ADMIN only.
 *
 * Response shapes cross-checked directly against the real backend implementation
 * (platform.service.ts): `GET /drivers` (org-staff dropdown) returns a plain array — no
 * pagination, it's a `findMany` with no skip/take. `GET /platform/drivers` (platform-admin list)
 * DOES paginate (`{ items, pagination }`, same shape as every other real paginated list endpoint
 * in this codebase) — it was previously mistyped here as a plain array, which would have thrown
 * at render time the first time a SUPER_ADMIN opened this page (`items.map is not a function`
 * inside DataTable). DriversPage pages through it with PaginationControls — it used to request a
 * single `limit: 100` page with no pager, so driver 101+ was unreachable for verification.
 */
const DRIVERS_PAGE_SIZE = 20

/** LICENCE_ENDED: can't go online until the licence is put right. */
export type PlatformDriverFilter = DriverStatus | 'LICENCE_ENDED'

export const driversKeys = {
  verified: ['drivers', 'verified'] as const,
  shop: (branchId: string | null) => ['drivers', 'shop', branchId] as const,
  ownPicker: (branchId: string | null) => ['drivers', 'own-picker', branchId] as const,
  platformList: (status: PlatformDriverFilter | '' | undefined, page: number) =>
    ['platform', 'drivers', status || 'ALL', page] as const,
}

// GET /api/drivers?status=VERIFIED — minimal fields (id, fullName, phone, vehicleType) for the
// sales-order "Assign driver" dropdown. Any shop can see/assign any verified driver (shared pool).
// `enabled` defaults to true but callers that only need this for a READY, unassigned order (e.g.
// SalesOrderDetailPage) should pass a scoped condition — otherwise every order-detail page view
// (including DRAFT/CONFIRMED/DELIVERED orders that will never show the assign-driver UI) fires an
// unnecessary request.
// `branchId` (the order's branch) narrows the list to what the backend will actually accept for
// that order: the NearCart pool plus THAT branch's own drivers — without it the list also offered
// other branches' own drivers, which assign-driver refuses. `shopOnly` = only the branch's own
// drivers (an OWN_DRIVER order).
export function useVerifiedDriversQuery(enabled = true, scope: { branchId?: string; shopOnly?: boolean } = {}) {
  return useQuery({
    queryKey: [...driversKeys.verified, scope.branchId ?? null, Boolean(scope.shopOnly)],
    queryFn: async () =>
      unwrapResponse<DriverSummary[]>(
        api.get('/drivers', {
          params: {
            status: 'VERIFIED',
            ...(scope.branchId ? { branchId: scope.branchId } : {}),
            ...(scope.shopOnly ? { shopOnly: true } : {}),
          },
        }),
      ),
    staleTime: 30_000,
    enabled,
  })
}

// GET /api/platform/drivers?status=PENDING_VERIFICATION|VERIFIED|SUSPENDED — SUPER_ADMIN only.
// `enabled` mirrors useVerifiedDriversQuery/usePlatformOrganizationsOverviewQuery's pattern:
// callers should gate this on the SUPER_ADMIN-only permission check so a non-SUPER_ADMIN who
// reaches the page (e.g. by direct URL — there's no route-level guard) never fires this request,
// which the backend would 403 anyway.
export function usePlatformDriversQuery(status?: PlatformDriverFilter | '', enabled = true, page = 1) {
  return useQuery({
    queryKey: driversKeys.platformList(status, page),
    queryFn: async () =>
      unwrapResponse<ListState<Driver>>(
        api.get('/platform/drivers', {
          params: { page, limit: DRIVERS_PAGE_SIZE, ...(status === 'LICENCE_ENDED' ? { licence: 'ENDED' } : status ? { status } : undefined) },
        }),
      ),
    enabled,
  })
}

/** The admin looked at the licence and typed until when it is valid. */
export function useSetDriverLicenceMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ driverId, validUntil }: { driverId: string; validUntil: string }) =>
      unwrapResponse<Driver>(api.patch(`/platform/drivers/${driverId}/licence`, { validUntil })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['platform', 'drivers'] }),
  })
}

// PATCH /api/platform/drivers/:id/verify — PENDING_VERIFICATION or SUSPENDED -> VERIFIED.
export function useVerifyDriverMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => unwrapResponse<Driver>(api.patch(`/platform/drivers/${id}/verify`)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['platform', 'drivers'] }),
        queryClient.invalidateQueries({ queryKey: driversKeys.verified }),
      ])
    },
  })
}

// PATCH /api/platform/drivers/:id/suspend — VERIFIED -> SUSPENDED.
export function useSuspendDriverMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (id: string) => unwrapResponse<Driver>(api.patch(`/platform/drivers/${id}/suspend`)),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['platform', 'drivers'] }),
        queryClient.invalidateQueries({ queryKey: driversKeys.verified }),
      ])
    },
  })
}

// ---- Shop-owned drivers (MANAGER_ROLES; same endpoints as the Partner app) ----

// GET /api/drivers/shop — drivers who joined this org's branches with a store code (already
// narrowed server-side to the caller's branch access). Optional `branchId` filter.
export function useShopDriversQuery(enabled = true, branchId?: string | null) {
  return useQuery({
    queryKey: driversKeys.shop(branchId ?? null),
    queryFn: async () => unwrapResponse<ShopDriver[]>(api.get('/drivers/shop', { params: branchId ? { branchId } : {} })),
    enabled,
    // Online/busy changes while the page is open.
    refetchInterval: 30_000,
  })
}

// GET /api/drivers?branchId=&shopOnly=true — the branch's own drivers with online/busy state, for
// the "send with my own driver" choice when marking an order ready.
export function useOwnDriverPickerQuery(branchId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: driversKeys.ownPicker(branchId ?? null),
    queryFn: async () => unwrapResponse<DriverSummary[]>(api.get('/drivers', { params: { branchId, shopOnly: true } })),
    enabled: enabled && Boolean(branchId),
    staleTime: 10_000,
  })
}

// POST /api/drivers/shop-codes — a one-time, single-driver store code (~3 minutes) for a branch.
// The driver types it at sign-up or in their profile and joins that branch.
export function useCreateShopDriverCodeMutation() {
  return useMutation({
    mutationFn: async (branchId: string) => unwrapResponse<DriverShopCode>(api.post('/drivers/shop-codes', { branchId })),
  })
}

// DELETE /api/drivers/shop/:driverId — the driver goes back to being a regular NearCart driver.
export function useRemoveShopDriverMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (driverId: string) => unwrapResponse<{ id: string }>(api.delete(`/drivers/shop/${driverId}`)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['drivers'] })
    },
  })
}

/** "4.6 ★ from 12 customers" */
export const formatDriverRating = ({ average, count }: DriverRating) => `${average.toFixed(1)} ★ from ${count} customer${count === 1 ? '' : 's'}`
