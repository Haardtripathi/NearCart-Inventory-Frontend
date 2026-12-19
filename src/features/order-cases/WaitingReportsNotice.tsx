import { Link } from 'react-router-dom'
import { MessageSquareWarning } from 'lucide-react'

import { usePermissions } from '@/hooks/usePermissions'
import { useOrderCasesQuery } from './order-cases.api'

/** On the orders page: customers are waiting for the shop's answer. */
export function WaitingReportsNotice() {
  const { canManageSalesOrderLifecycle } = usePermissions()
  const waiting = useOrderCasesQuery('shop', true, canManageSalesOrderLifecycle).data?.waiting ?? 0
  if (waiting === 0) return null
  return (
    <Link className="flex items-center gap-3 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900 hover:bg-rose-100" to="/order-cases">
      <MessageSquareWarning aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className="font-semibold">{waiting === 1 ? '1 customer report is' : `${waiting} customer reports are`} waiting for your answer</span>
      <span className="ml-auto underline">Open</span>
    </Link>
  )
}
