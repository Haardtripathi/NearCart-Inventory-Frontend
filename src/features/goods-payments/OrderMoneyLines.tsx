import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { cn } from '@/lib/utils'
import { MONEY_TONE, moneyWords, type DriverMoney } from './goods-payments.logic'

/** Who owes what, in one line per payment, inside the order list. */
export function OrderMoneyLines({ money }: { money: DriverMoney[] }) {
  const { t } = useTranslation('goodsPayments')
  return money.map((entry) => {
    const { title, tone, icon: Icon } = moneyWords(t, entry)
    return (
      <Link className={cn('flex max-w-[16rem] items-start gap-1.5 text-xs font-semibold leading-5 hover:underline', MONEY_TONE[tone].text)} key={entry.paymentId ?? 'current'} to={`/sales-orders/${entry.orderId}`}>
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        {title}
      </Link>
    )
  })
}
