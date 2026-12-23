import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'
import { useAuthStore } from '@/store/auth.store'

/** Whose reports: the active shop's, or NearCart's own desk (platform admins). */
export type Desk = 'shop' | 'admin'

export interface OrderCase {
  bagDetails?: { received: number; seal: 'INTACT' | 'OPEN' | 'DAMAGED' | 'UNKNOWN' } | null
  assignment?: { agent: { id: string; fullName: string } | null; revision: number; canAssign: boolean }
  evidenceHold?: { reason: string | null; revision: number }
  privateNotes?: Array<{ id: string; authorName: string | null; text: string; createdAt: string }>
  id: string
  title: string
  status: 'WAITING_SHOP' | 'WAITING_ADMIN' | 'WAITING_CUSTOMER' | 'CLOSED'
  myTurn: boolean
  items: Array<{ id: string; name: string; quantity: number; unitPrice: number }>
  description: string | null
  photos: string[]
  createdAt: string
  shopAnswerBy: string | null
  payer: 'SHOP' | 'NEARCART'
  decision: { paybackAmount: number; note: string | null; by: 'SHOP' | 'ADMIN'; payer: 'SHOP' | 'NEARCART' } | null
  events: Array<{
    id: string
    side: 'CUSTOMER' | 'SHOP' | 'ADMIN' | 'SYSTEM'
    authorName: string | null
    type: 'MESSAGE' | 'PAYBACK' | 'NO_PAYBACK' | 'TO_ADMIN' | 'CONFIRMED' | 'CLOSED'
    text: string | null
    amount: number | null
    createdAt: string
  }>
  actions: { message: boolean; decide: boolean }
  order: {
    id: string
    orderNumber: string
    shopName: string
    organizationId: string
    customer: { name: string; phone: string | null } | null
    deliveredAt: string | null
    driver: { fullName: string; phone: string } | null
    pickupPhotos: string[]
    deliveryPhotos: string[]
    /** What the reported items cost. */
    itemsTotal: number
    paybackLimit: number
  }
}

const base = (desk: Desk) => (desk === 'admin' ? '/platform/order-cases' : '/order-cases')
const key = (desk: Desk) => ['order-cases', desk] as const

export interface CaseFilters {
  owner?: 'mine' | 'unassigned'
  status?: OrderCase['status']
  kind?: string
  olderThanHours?: number
  orderNumber?: string
}

export function useOrderCasesQuery(desk: Desk, open = true, enabled = true, filters: CaseFilters = {}, caseId?: string) {
  const organizationId = useAuthStore((state) => state.activeOrganizationId)
  return useQuery({
    queryKey: [...key(desk), desk === 'shop' ? organizationId : null, open, filters, caseId],
    queryFn: async () => {
      if (caseId) {
        const item = await unwrapResponse<OrderCase>(api.get(`${base(desk)}/${encodeURIComponent(caseId)}`));
        return { waiting: 0, items: [item] };
      }
      return unwrapResponse<{ waiting: number; items: OrderCase[] }>(api.get(base(desk), { params: { open, ...filters } }));
    },
    enabled: enabled && (desk === 'admin' || Boolean(organizationId)),
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  })
}

export function useCaseAgentsQuery() {
  return useQuery({
    queryKey: ['support-case-agents'],
    queryFn: () => unwrapResponse<{ selfId: string; items: Array<{ id: string; fullName: string }> }>(api.get('/platform/order-cases/agents')),
  })
}

export function useOrderCaseMutation(desk: Desk, caseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { action: 'messages' | 'private-notes'; body: { clientId: string; text: string } } | { action: 'decide'; body: { paybackAmount: number; note: string } } | { action: 'assignment'; body: { agentId: string | null; expectedRevision: number } } | { action: 'evidence-hold'; body: { hold: boolean; reason: string; expectedRevision: number } }) =>
      unwrapResponse<OrderCase>(input.action === 'assignment' || input.action === 'evidence-hold'
        ? api.patch(`${base(desk)}/${caseId}/${input.action}`, input.body)
        : api.post(`${base(desk)}/${caseId}/${input.action}`, input.body)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key(desk) }),
  })
}

export const newMessageId = () => `c_${crypto.getRandomValues(new Uint32Array(4)).join('_')}`
