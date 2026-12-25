import axios from 'axios'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'
import { serverNow } from '@/lib/clock'

/**
 * NearCart's daily "is this shop taking orders today" switch, proxied by this backend
 * (GET/PATCH /api/shop-status). The owner must confirm OPEN each day; until they do the shop
 * reads PENDING_CONFIRMATION and customers can't check out. Same contract as the Partner app's
 * features/shop-status/shop-status.api.ts.
 */
export type ShopTodayStatus = 'OPEN' | 'CLOSED' | 'PENDING_CONFIRMATION'

export interface ShopHoliday {
  /** India dates, "YYYY-MM-DD", both included. */
  from: string
  to: string
  reason?: string
}

/** Only the fields sent are changed. */
export interface ShopScheduleChanges {
  breakTime?: { from: string; to: string } | null
  weeklyOffDays?: number[]
  holidays?: ShopHoliday[]
  /** null = take orders again now. */
  pauseMinutes?: number | null
}

export interface ShopStatusItem {
  shopId: string
  name: string
  slug: string
  /** null = a NearCart listing for the whole organization rather than one branch. */
  inventoryBranchId: string | null
  todayStatus: ShopTodayStatus
  isOpenToday: boolean | null
  todayStatusReason: string | null
  todayStatusUpdatedAt: string | null
  /** 24h "HH:MM" (null when never set). */
  openingTime?: string | null
  closingTime?: string | null
  // Below: since 2026-12-25; an older server leaves them out.
  /** Whether customers can order at this moment. */
  takingOrders?: boolean
  /** What customers read while they can't: "Break till 4:00 PM". */
  openNote?: string | null
  closedKind?: 'TODAY' | 'PLANNED' | 'PAUSED' | 'BREAK' | 'HOURS' | null
  breakStart?: string | null
  breakEnd?: string | null
  /** 0 = Sunday. */
  weeklyOffDays?: number[]
  holidays?: ShopHoliday[]
  /** PENDING = waiting for NearCart to approve it; customers don't see the shop yet. */
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED'
  /** Changes NearCart still has to agree to; customers see the old ones until then. */
  detailsWaiting?: Array<'name' | 'address'>
  /** Orders for later that fall on a time this shop is now closed. */
  ordersWhileClosed?: Array<{ id: string; orderNumber: string; when: string }>
}

/** "HH:MM" to minutes since midnight; null when missing or malformed. */
export function clockMinutes(value?: string | null): number | null {
  const match = value?.match(/^(\d{1,2}):(\d{2})$/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/**
 * Where the clock in India is against the shop's hours. NearCart takes no orders outside them, even
 * from a shop that opened for the day (same rule as its isShopOpenNow).
 */
export function hoursState(item: Pick<ShopStatusItem, 'openingTime' | 'closingTime'>, now = new Date(serverNow())): 'WITHIN' | 'BEFORE_OPENING' | 'AFTER_CLOSING' {
  const opening = clockMinutes(item.openingTime)
  const closing = clockMinutes(item.closingTime)
  if (opening == null || closing == null || opening === closing) return 'WITHIN'
  const current = Math.floor(now.getTime() / 60_000 + 330) % 1440
  // Open past midnight, e.g. 07:00 to 02:00.
  if (closing < opening) return current >= opening || current <= closing ? 'WITHIN' : 'BEFORE_OPENING'
  if (current < opening) return 'BEFORE_OPENING'
  return current > closing ? 'AFTER_CLOSING' : 'WITHIN'
}

export interface ShopStatusResult {
  /** false = 404 "This shop isn't listed on NearCart yet" — a normal state, not an error. */
  linked: boolean
  /** Why it isn't listed, e.g. "Add your shop's pincode to get listed on NearCart." */
  notListedReason?: string
  items: ShopStatusItem[]
  /** Whether "open/close every listed shop at once" is allowed for this user. false for a
   *  manager limited to several branches: the backend refuses that call, so they switch each
   *  branch on its own. */
  canUpdateAll: boolean
}

export interface UpdateShopStatusPayload {
  isOpen: boolean
  reason?: string
  openingTime?: string
  closingTime?: string
  /** The branch to switch; omitted = every listed shop (only when `canUpdateAll`). */
  branchId?: string
}

export const shopStatusKeys = {
  all: ['shop-status'] as const,
  status: (organizationId: string | null) => ['shop-status', organizationId] as const,
}

// Re-polls every few minutes: "today" rolls over at midnight India time, and a shop left open
// overnight must visibly fall back to "not opened yet" without a manual refresh.
export function useShopStatusQuery() {
  const activeOrganizationId = useAuthStore((state) => state.activeOrganizationId)

  return useQuery({
    queryKey: shopStatusKeys.status(activeOrganizationId),
    queryFn: async (): Promise<ShopStatusResult> => {
      try {
        const data = await unwrapResponse<{ items: ShopStatusItem[]; canUpdateAll?: boolean }>(api.get('/shop-status'))
        return {
          linked: data.items.length > 0,
          items: data.items,
          canUpdateAll: data.canUpdateAll ?? data.items.length <= 1,
        }
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          return { linked: false, items: [], canUpdateAll: false, notListedReason: parseApiError(error).message }
        }
        throw error
      }
    },
    enabled: Boolean(activeOrganizationId),
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  })
}

// PATCH /api/shop-status — MANAGER_ROLES only. The answer only holds the shops that changed, so
// it is merged into the cached list rather than replacing it.
/** What a new shop still has to do before customers can buy from it. */
export interface ShopSetup {
  photo: boolean
  /** Details NearCart needs to list the shop, in plain words: "pincode", "location on the map"… */
  missing: string[]
  products: number
  /** At least one product has a price. */
  priced: boolean
  /** At least one product has a price and stock. */
  onSale: boolean
}

/** GET /api/shop-status/setup. null for a business without a store. */
export function useShopSetupQuery(enabled: boolean) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)

  return useQuery({
    queryKey: ['shop-status', 'setup', organizationId],
    queryFn: () => unwrapResponse<ShopSetup | null>(api.get('/shop-status/setup')),
    enabled: enabled && Boolean(organizationId),
    retry: 1,
  })
}

export function useUpdateShopStatusMutation() {
  const queryClient = useQueryClient()
  const activeOrganizationId = useAuthStore((state) => state.activeOrganizationId)
  const queryKey = shopStatusKeys.status(activeOrganizationId)

  return useMutation({
    mutationFn: async (payload: UpdateShopStatusPayload) =>
      unwrapResponse<{ items: ShopStatusItem[] }>(api.patch('/shop-status', payload)),
    onSuccess: (data) => {
      const previous = queryClient.getQueryData<ShopStatusResult>(queryKey)
      if (!previous) return
      const updated = new Map(data.items.map((item) => [item.shopId, item]))
      queryClient.setQueryData<ShopStatusResult>(queryKey, {
        ...previous,
        items: previous.items.map((item) => updated.get(item.shopId) ?? item),
      })
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: shopStatusKeys.all })
    },
  })
}

/** PATCH /api/shop-status/schedule: break, days off, holidays, pause. Managers only. */
export function useUpdateShopScheduleMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: ShopScheduleChanges & { branchId?: string }) =>
      unwrapResponse<{ items: ShopStatusItem[] }>(api.patch('/shop-status/schedule', payload)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: shopStatusKeys.all }),
  })
}
