import { useMemo } from 'react'

import { useBranchesQuery } from '@/features/branches/branches.api'
import { useIndustriesQuery } from '@/features/meta/meta.api'
import { useActiveOrganizationContext } from '@/hooks/useActiveOrganizationContext'
import { useAuth } from '@/hooks/useAuth'
import { useOrgStore } from '@/store/org.store'
import { catalogCartKey, catalogOwnerKey, useCatalogCartStore } from './catalog-cart.store'

/** Neighbourhood shops first; the rest stay in the server's order. */
const COMMON_SHOPS = ['grocery', 'pharmacy', 'bakery', 'stationery', 'beauty', 'hardware', 'electronics', 'fashion']

function shopRank(code: string) {
  const index = COMMON_SHOPS.indexOf(code.toLowerCase())
  return index === -1 ? COMMON_SHOPS.length : index
}

/** Which kind of shop's catalog to show: what was picked here, else what the shop registered as.
 *  `industryId` is null when neither is known and the owner has to choose. */
export function useCatalogShopType() {
  const { activeOrganizationId } = useAuth()
  const { defaultIndustryId, isLoading } = useActiveOrganizationContext()
  const industriesQuery = useIndustriesQuery()
  const picked = useCatalogCartStore((state) => (activeOrganizationId ? state.shopTypes[activeOrganizationId] : undefined))
  const setShopType = useCatalogCartStore((state) => state.setShopType)
  const options = useMemo(
    () => [...(industriesQuery.data ?? [])].sort((a, b) => shopRank(a.code) - shopRank(b.code)),
    [industriesQuery.data],
  )
  const industryId = [picked, defaultIndustryId].find((id) => id && options.some((industry) => industry.id === id)) ?? null

  return {
    industryId,
    options,
    isLoading: isLoading || industriesQuery.isLoading,
    isError: industriesQuery.isError,
    refetch: industriesQuery.refetch,
    choose: (nextIndustryId: string) => {
      if (activeOrganizationId) {
        setShopType(activeOrganizationId, nextIndustryId)
      }
    },
  }
}

/** The branch the cart is for: picked on the cart page, else the one chosen in the header, else the
 *  shop's first one. */
export function useCatalogBranch() {
  const { activeOrganizationId, user } = useAuth()
  const { activeMembership } = useActiveOrganizationContext()
  const activeBranchId = useOrgStore((state) => state.activeBranchId)
  const ownerKey = user && activeOrganizationId ? catalogOwnerKey(user.id, activeOrganizationId) : null
  const chosen = useCatalogCartStore((state) => (ownerKey ? state.branches[ownerKey] : undefined))
  const moveToBranch = useCatalogCartStore((state) => state.moveToBranch)
  const branchesQuery = useBranchesQuery({ page: 1, limit: 100, isActive: true })
  const access = activeMembership?.branchAccess
  const branches = useMemo(() => {
    const all = branchesQuery.data?.items ?? []
    return access?.scope === 'SELECTED' ? all.filter((branch) => access.branchIds.includes(branch.id)) : all
  }, [branchesQuery.data, access])
  const wanted = [chosen && chosen.whenActive === activeBranchId ? chosen.branchId : null, activeBranchId]
  // Branches come newest first; the oldest is nearly always the main shop.
  const branch = wanted.map((id) => branches.find((candidate) => candidate.id === id)).find(Boolean) ?? branches.at(-1) ?? null

  return {
    branch,
    branches,
    cartKey: ownerKey && branch ? catalogCartKey(ownerKey, branch.id) : null,
    query: branchesQuery,
    choose: (branchId: string) => {
      if (ownerKey && branch) {
        moveToBranch(ownerKey, branch.id, branchId, activeBranchId)
      }
    },
  }
}
