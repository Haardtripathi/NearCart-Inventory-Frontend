import type { CustomerHistory } from '@/types/inventory'

/** What earlier orders say about this customer; null when the server didn't look. */
export function historyText(history: CustomerHistory | null | undefined): { label: string; tone: 'info' | 'success' | 'danger' } | null {
  if (!history) return null
  const { delivered, notTaken } = history
  if (notTaken > 0) return { label: `Did not take ${notTaken} of ${delivered + notTaken} orders`, tone: 'danger' }
  if (delivered > 0) return { label: `${delivered} order${delivered === 1 ? '' : 's'} before, all taken`, tone: 'success' }
  return { label: 'First order from your shop', tone: 'info' }
}
