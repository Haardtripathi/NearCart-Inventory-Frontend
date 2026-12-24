import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { getReferenceTypeLabel } from '@/lib/labels'
import type { ReferenceType } from '@/types/common'

/** For these the reference is the id of a page; the others have a number of their own, like ADJ-… */
const PAGES: Partial<Record<ReferenceType, string>> = {
  SALES_ORDER: '/sales-orders',
  PURCHASE_RECEIPT: '/purchases',
  STOCK_TRANSFER: '/stock-transfers',
}

/** What caused a stock movement, with a link to the order, purchase or transfer. */
export function MovementReference({ type, id }: { type: ReferenceType; id?: string | null }) {
  const { t } = useTranslation('common')
  const label = getReferenceTypeLabel(t, type)
  const page = PAGES[type]

  if (id && page) {
    return (
      <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`${page}/${id}`}>
        {label}
      </Link>
    )
  }
  return (
    <span>
      {label}
      {id ? <span className="block text-xs text-slate-500">{id}</span> : null}
    </span>
  )
}
