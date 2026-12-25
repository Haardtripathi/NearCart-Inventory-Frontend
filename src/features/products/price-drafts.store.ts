import { create } from 'zustand'

import { useAuthStore } from '@/store/auth.store'

/** Prices typed on "Change prices" and not saved yet, by size. Kept when the person leaves the page. */
interface PriceDrafts {
  prices: Record<string, string>
  type: (variantId: string, text: string) => void
  forget: (variantIds: string[]) => void
  clear: () => void
}

const without = (prices: Record<string, string>, ids: string[]) => Object.fromEntries(Object.entries(prices).filter(([id]) => !ids.includes(id)))

export const usePriceDrafts = create<PriceDrafts>((set) => ({
  prices: {},
  type: (variantId, text) => set(({ prices }) => ({ prices: text ? { ...prices, [variantId]: text } : without(prices, [variantId]) })),
  forget: (variantIds) => set(({ prices }) => ({ prices: without(prices, variantIds) })),
  clear: () => set({ prices: {} }),
}))

// They belong to one shop and one login.
useAuthStore.subscribe((state, before) => {
  if (state.activeOrganizationId !== before.activeOrganizationId) usePriceDrafts.getState().clear()
})
