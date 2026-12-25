import { Badge } from '@/components/ui'
import { COMBINED_DELIVERY_NOTE } from '@/features/sales-orders/delivery-batching'
import { windowText } from '@/features/sales-orders/delivery-window'
import type { SalesOrder } from '@/types/inventory'

type ChipOrder = Pick<SalesOrder, 'deliverySpeed' | 'combinedDelivery' | 'deliverFrom' | 'deliverUntil'>

/** The chosen hour, "Saver" and "Combined delivery". Renders nothing for an ordinary order. */
export function DeliveryChips({ order, className }: { order: ChipOrder; className?: string }) {
  const when = windowText(order)
  const saver = order.deliverySpeed === 'SAVER'
  const combined = order.combinedDelivery === true
  if (!when && !saver && !combined) return null
  return (
    <span className={`inline-flex flex-wrap gap-1.5 ${className ?? ''}`}>
      {when ? <Badge tone="warning">For {when}</Badge> : null}
      {saver ? (
        <Badge tone="success" title="Customer chose cheaper, shared delivery — the driver may carry other customers' orders.">
          Saver
        </Badge>
      ) : null}
      {combined ? (
        <Badge tone="info" title={COMBINED_DELIVERY_NOTE}>
          Combined delivery
        </Badge>
      ) : null}
    </span>
  )
}
