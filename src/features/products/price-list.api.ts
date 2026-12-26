import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api, unwrapResponse } from '@/lib/axios'

export const PRICE_LIST_FIELDS = ['name', 'price', 'stock', 'mrp', 'cost', 'size', 'barcode', 'code'] as const
export type PriceListField = (typeof PRICE_LIST_FIELDS)[number]
export type PriceListColumns = Partial<Record<PriceListField, number>>

export interface PriceListLine {
  line: number
  name: string
  size: string
  barcode: string | null
  price: number | null
  mrp: number | null
  cost: number | null
  stock: number | null
  /** The shop's product this line belongs to; null = the shop doesn't have it yet. */
  match: { variantId: string; name: string; size: string; price: number; mrp: number | null; cost: number; stock: number | null } | null
  catalogName: string | null
  problem: string | null
  note: string | null
}

export interface PriceList {
  headings: Array<{ title: string; example: string }>
  columns: PriceListColumns
  lines: PriceListLine[]
  /** The server can't tell which column is which: the shop says it. */
  needsColumns: boolean
  /** The file has more lines than one list can have. */
  cutOff: boolean
}

export interface PriceListResult {
  added: number
  changed: number
  same: number
  failed: Array<{ line: number; message: string }>
}

/** Reads the file on the server; nothing is saved. */
export function useReadPriceListMutation() {
  return useMutation({
    mutationFn: ({ branchId, file, columns }: { branchId: string; file: File; columns?: PriceListColumns }) => {
      const form = new FormData()
      form.append('file', file)
      form.append('branchId', branchId)
      if (columns) form.append('columns', JSON.stringify(columns))
      return unwrapResponse<PriceList>(api.post('/products/price-list/read', form, { timeout: 120_000 }))
    },
  })
}

const PART = 50

/** Saves the ticked lines, 50 at a time; `onProgress` gets how many are done. Sending a line twice is safe. */
export function useApplyPriceListMutation(onProgress: (done: number) => void) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ branchId, lines }: { branchId: string; lines: PriceListLine[] }) => {
      const total: PriceListResult = { added: 0, changed: 0, same: 0, failed: [] }
      for (let from = 0; from < lines.length; from += PART) {
        onProgress(from)
        const part = lines
          .slice(from, from + PART)
          .map(({ line, name, size, barcode, price, mrp, cost, stock, match }) => ({ line, name, size, barcode, price, mrp, cost, stock, variantId: match?.variantId }))
        const result = await unwrapResponse<PriceListResult>(api.post('/products/price-list/apply', { branchId, lines: part }, { timeout: 120_000 }))
        total.added += result.added
        total.changed += result.changed
        total.same += result.same
        total.failed.push(...result.failed)
      }
      return total
    },
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['products'] }), queryClient.invalidateQueries({ queryKey: ['inventory'] })]),
  })
}
