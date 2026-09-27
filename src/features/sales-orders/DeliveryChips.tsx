import { Badge } from '@/components/ui'
import { COMBINED_DELIVERY_NOTE } from '@/features/sales-orders/delivery-batching'
import type { SalesOrder } from '@/types/inventory'

/** "Saver" / "Combined delivery" chips. Renders nothing for an ordinary order. */
export function DeliveryChips({ order, className }: { order: Pick<SalesOrder, 'deliverySpeed' | 'combinedDelivery'>; className?: string }) {
  const saver = order.deliverySpeed === 'SAVER'
  const combined = order.combinedDelivery === true
  if (!saver && !combined) return null
  return (
    <span className={`inline-flex flex-wrap gap-1.5 ${className ?? ''}`}>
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
