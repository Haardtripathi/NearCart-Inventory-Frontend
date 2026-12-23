import { useCallback } from 'react'
import { toast } from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { parseApiError } from '@/lib/utils'

/** Waits for a saved answer and says how it went. A promise, not mutate's own callbacks: those are
 *  skipped when the answer itself makes the button disappear. */
export function useMoneyAction() {
  const { t } = useTranslation('goodsPayments')
  return useCallback(
    async (request: Promise<unknown>, done: string): Promise<boolean> => {
      try {
        await request
        toast.success(done)
        return true
      } catch (error) {
        toast.error(parseApiError(error).message || t('saved.failed'))
        return false
      }
    },
    [t],
  )
}
