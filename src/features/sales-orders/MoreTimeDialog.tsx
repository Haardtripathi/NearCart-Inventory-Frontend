import { toast } from 'react-hot-toast'

import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui'
import { parseApiError } from '@/lib/utils'
import { useMoreTimeMutation } from './sales-orders.api'

/** One click: the customer sees the new time instead of wondering where the order is. */
export function MoreTimeDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const ask = useMoreTimeMutation()
  return (
    <Dialog open onOpenChange={(open) => (open || ask.isPending ? undefined : onClose())}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>How much longer?</DialogTitle>
          <DialogDescription>We tell the customer right away. You can do this twice for an order.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {[10, 20, 30].map((minutes) => (
            <Button
              key={minutes}
              variant="outline"
              disabled={ask.isPending}
              loading={ask.isPending && ask.variables?.minutes === minutes}
              onClick={() =>
                ask.mutate(
                  { id: orderId, minutes },
                  {
                    onSuccess: () => {
                      toast.success('The customer knows the new time')
                      onClose()
                    },
                  },
                )
              }
            >
              {minutes} minutes
            </Button>
          ))}
        </div>
        {ask.isError ? (
          <p role="alert" className="text-sm text-rose-700">
            {parseApiError(ask.error).message}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
