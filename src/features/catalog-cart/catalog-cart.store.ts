import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import type { CatalogCartLine } from '@/types/masterCatalog'
import type { CartNumberField } from './catalog-cart.logic'

const STORAGE_KEY = 'nearcart-catalog-cart'
const NO_LINES: CatalogCartLine[] = []

interface CatalogCartState {
  /** `catalogCartKey(...)` → sizes waiting to be added there, oldest first. */
  carts: Record<string, CatalogCartLine[]>
  /** organizationId → shop type picked by hand, when it isn't the one the shop registered with. */
  shopTypes: Record<string, string>
  /** `catalogOwnerKey(...)` → branch picked for the cart. Only counts while the branch chosen in the
   *  header is still what it was (`whenActive`), so switching branch there always wins. */
  branches: Record<string, { branchId: string; whenActive: string | null }>
  addLines: (cartKey: string, lines: CatalogCartLine[]) => void
  removeLines: (cartKey: string, lineKeys: string[]) => void
  setField: (cartKey: string, lineKey: string, field: CartNumberField, value: string) => void
  setFields: (cartKey: string, changes: Array<{ key: string; field: CartNumberField; to: string }>) => void
  setFailures: (cartKey: string, failures: Record<string, string>) => void
  setShopType: (organizationId: string, industryId: string) => void
  /** Picks the branch the cart is for and takes the lines along. */
  moveToBranch: (ownerKey: string, fromBranchId: string, toBranchId: string, whenActive: string | null) => void
}

/** One person in one shop. Two people sharing a computer each keep their own cart, and it is still
 *  there after logging out and in again. */
export function catalogOwnerKey(userId: string, organizationId: string) {
  return `${userId}:${organizationId}`
}

export function catalogCartKey(ownerKey: string, branchId: string) {
  return `${ownerKey}:${branchId}`
}

function withCart(carts: CatalogCartState['carts'], cartKey: string, lines: CatalogCartLine[]) {
  const next = { ...carts }

  if (lines.length > 0) {
    next[cartKey] = lines
  } else {
    delete next[cartKey]
  }

  return next
}

function edited(line: CatalogCartLine, field: CartNumberField, value: string): CatalogCartLine {
  return { ...line, [field]: value, failure: undefined }
}

/** The "add to my shop" cart. Kept in this browser per person, shop and branch until it is sent. */
export const useCatalogCartStore = create<CatalogCartState>()(
  persist(
    (set) => ({
      carts: {},
      shopTypes: {},
      branches: {},
      addLines: (cartKey, lines) =>
        set(({ carts }) => {
          const current = carts[cartKey] ?? NO_LINES
          const known = new Set(current.map((line) => line.key))
          return { carts: withCart(carts, cartKey, [...current, ...lines.filter((line) => !known.has(line.key))]) }
        }),
      removeLines: (cartKey, lineKeys) =>
        set(({ carts }) => {
          const gone = new Set(lineKeys)
          return { carts: withCart(carts, cartKey, (carts[cartKey] ?? NO_LINES).filter((line) => !gone.has(line.key))) }
        }),
      setField: (cartKey, lineKey, field, value) =>
        set(({ carts }) => ({
          carts: withCart(
            carts,
            cartKey,
            (carts[cartKey] ?? NO_LINES).map((line) => (line.key === lineKey ? edited(line, field, value) : line)),
          ),
        })),
      setFields: (cartKey, changes) =>
        set(({ carts }) => {
          const byKey = new Map(changes.map((change) => [change.key, change]))
          const lines = (carts[cartKey] ?? NO_LINES).map((line) => {
            const change = byKey.get(line.key)
            return change ? edited(line, change.field, change.to) : line
          })
          return { carts: withCart(carts, cartKey, lines) }
        }),
      setFailures: (cartKey, failures) =>
        set(({ carts }) => ({
          carts: withCart(
            carts,
            cartKey,
            (carts[cartKey] ?? NO_LINES).map((line) => (failures[line.key] ? { ...line, failure: failures[line.key] } : line)),
          ),
        })),
      setShopType: (organizationId, industryId) =>
        set(({ shopTypes }) => ({ shopTypes: { ...shopTypes, [organizationId]: industryId } })),
      moveToBranch: (ownerKey, fromBranchId, toBranchId, whenActive) =>
        set(({ carts, branches }) => {
          const fromKey = catalogCartKey(ownerKey, fromBranchId)
          const toKey = catalogCartKey(ownerKey, toBranchId)
          const nextBranches = { ...branches, [ownerKey]: { branchId: toBranchId, whenActive } }

          if (fromKey === toKey) {
            return { branches: nextBranches }
          }

          // The reasons came from the other branch's try.
          const moving = (carts[fromKey] ?? NO_LINES).map((line) => ({ ...line, failure: undefined }))
          const movingKeys = new Set(moving.map((line) => line.key))
          const staying = (carts[toKey] ?? NO_LINES).filter((line) => !movingKeys.has(line.key))
          return {
            branches: nextBranches,
            carts: withCart(withCart(carts, fromKey, []), toKey, [...staying, ...moving]),
          }
        }),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ carts, shopTypes, branches }) => ({ carts, shopTypes, branches }),
    },
  ),
)

// A second tab of the same shop: take over what it saved instead of overwriting it later.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      void useCatalogCartStore.persist.rehydrate()
    }
  })
}

export function useCatalogCartLines(cartKey: string | null) {
  return useCatalogCartStore((state) => (cartKey ? state.carts[cartKey] : undefined) ?? NO_LINES)
}
