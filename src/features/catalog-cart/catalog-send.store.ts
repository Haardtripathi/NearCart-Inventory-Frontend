import type { QueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { create } from 'zustand'

import { importCatalogCart, refreshAfterCatalogImport } from '@/features/master-catalog/master-catalog.api'
import { parseApiError } from '@/lib/utils'
import { useAuthStore } from '@/store/auth.store'
import type { CatalogCartLine } from '@/types/masterCatalog'
import { cartLineKey, toImportLine } from './catalog-cart.logic'
import { useCatalogCartStore } from './catalog-cart.store'

/** The server takes at most this many lines in one request. */
export const IMPORT_BATCH_SIZE = 200

export interface CatalogSendResult {
  added: CatalogCartLine[]
  /** `reason` says under which name, when the shop has it as another product (same barcode). */
  alreadyInShop: Array<{ line: CatalogCartLine; reason: string | null }>
  failed: Array<{ line: CatalogCartLine; reason: string | null }>
  /** Never reached the shop, or no answer came back. Still in the cart; safe to send again. */
  notSent: CatalogCartLine[]
  /** Why sending stopped, when something is in `notSent`. Null = no connection. */
  stoppedBecause: string | null
}

interface CatalogSendState {
  sending: boolean
  /** The cart being sent or just sent, so a result never shows up for another person or shop. */
  cartKey: string | null
  total: number
  handled: number
  result: CatalogSendResult | null
}

/** One sending at a time. Lives outside the pages so that opening another page halfway neither
 *  stops it nor lets it start twice. */
export const useCatalogSendStore = create<CatalogSendState>(() => ({
  sending: false,
  cartKey: null,
  total: 0,
  handled: 0,
  result: null,
}))

export function clearCatalogSendResult() {
  useCatalogSendStore.setState({ result: null })
}

/** Lines whose request got no answer, exactly as they were sent. If the shop turns out to have them
 *  on the next try, that lost request added them, so they count as added. */
const unanswered = new Map<string, string>()

/**
 * Sends lines to the shop in batches. After every answered batch the added lines leave the cart and
 * the refused ones stay with their reason, so a lost connection or a closed page never loses or
 * doubles anything: whatever is still in the cart can simply be sent again.
 */
export async function sendCatalogCart(
  queryClient: QueryClient,
  cartKey: string,
  branchId: string,
  lines: CatalogCartLine[],
  messages: { couldNotAdd: string; switchedAccount: string },
) {
  if (useCatalogSendStore.getState().sending || lines.length === 0) {
    return
  }

  const { activeOrganizationId, user } = useAuthStore.getState()
  const cart = useCatalogCartStore.getState()
  const result: CatalogSendResult = { added: [], alreadyInShop: [], failed: [], notSent: [], stoppedBecause: null }
  const fingerprint = (line: CatalogCartLine) => JSON.stringify([cartKey, toImportLine(line)])
  useCatalogSendStore.setState({ sending: true, cartKey, total: lines.length, handled: 0, result: null })

  for (let start = 0; start < lines.length; start += IMPORT_BATCH_SIZE) {
    const batch = lines.slice(start, start + IMPORT_BATCH_SIZE)

    // Requests carry whoever is signed in, and the shop that is active, right now. Never add one
    // person's list as somebody else or to another shop.
    const now = useAuthStore.getState()
    if (now.activeOrganizationId !== activeOrganizationId || now.user?.id !== user?.id) {
      result.notSent = lines.slice(start)
      result.stoppedBecause = messages.switchedAccount
      break
    }

    try {
      const response = await importCatalogCart(branchId, batch.map(toImportLine))
      const answers = new Map(
        response.results.map((entry) => [cartLineKey(entry.masterItemId, entry.variantTemplateId), entry]),
      )
      const finished: string[] = []
      const failures: Record<string, string> = {}

      for (const line of batch) {
        const answer = answers.get(line.key)

        if (answer?.status === 'ADDED' || answer?.status === 'ALREADY_IN_SHOP') {
          finished.push(line.key)

          if (answer.status === 'ADDED' || unanswered.get(line.key) === fingerprint(line)) {
            result.added.push(line)
          } else {
            result.alreadyInShop.push({ line, reason: answer.reason })
          }
        } else {
          const reason = answer?.reason ?? messages.couldNotAdd
          failures[line.key] = reason
          result.failed.push({ line, reason })
        }

        unanswered.delete(line.key)
      }

      cart.removeLines(cartKey, finished)
      cart.setFailures(cartKey, failures)
      useCatalogSendStore.setState({ handled: start + batch.length })
    } catch (error) {
      const answered = axios.isAxiosError(error) && Boolean(error.response)

      if (!answered) {
        batch.forEach((line) => unanswered.set(line.key, fingerprint(line)))
      }

      result.notSent = lines.slice(start)
      result.stoppedBecause = answered ? parseApiError(error).message : null
      break
    }
  }

  useCatalogSendStore.setState({ sending: false, result })
  // Also after a lost connection: the last batch may have arrived without its answer.
  void refreshAfterCatalogImport(queryClient)
}
