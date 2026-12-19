import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, Phone } from 'lucide-react'

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common'
import { Button, Card, Input, Textarea } from '@/components/ui'
import { newMessageId, useOrderCaseMutation, useOrderCasesQuery, type Desk, type OrderCase } from '@/features/order-cases/order-cases.api'
import { cn, formatDateTime, parseApiError } from '@/lib/utils'

const COPY = {
  shop: {
    title: 'Customer reports',
    description: 'Missing, wrong or damaged items and other problems. Answer within 24 hours, or NearCart decides.',
    empty: 'No customer has an open problem with your orders.',
  },
  admin: {
    title: 'Reports for NearCart',
    description: 'Driver problems, missing deliveries, and reports a shop did not answer or the customer did not accept.',
    empty: 'Nothing is waiting anywhere.',
  },
}

/** Customer reports: the shop's own, or everything for NearCart's admins. */
export function OrderCasesPage({ desk }: { desk: Desk }) {
  const [params] = useSearchParams()
  const [open, setOpen] = useState(true)
  const query = useOrderCasesQuery(desk, open)
  const items = query.data?.items ?? []

  return (
    <div className="space-y-6">
      <PageHeader description={COPY[desk].description} title={COPY[desk].title} />
      <div className="flex gap-2" role="group" aria-label="Which reports">
        {[true, false].map((value) => (
          <Button aria-pressed={open === value} key={String(value)} onClick={() => setOpen(value)} variant={open === value ? 'default' : 'outline'}>
            {value ? 'Open' : 'Closed'}
          </Button>
        ))}
      </div>
      {query.isLoading ? (
        <LoadingState variant="list" />
      ) : query.isError ? (
        <ErrorState description={parseApiError(query.error).message} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState description={open ? COPY[desk].empty : 'Closed reports appear here.'} title={open ? 'No open reports' : 'No closed reports'} />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <CaseCard desk={desk} item={item} key={item.id} startOpen={params.get('case') === item.id || (item.myTurn && items.length === 1)} />
          ))}
        </div>
      )}
    </div>
  )
}

function statusOf(item: OrderCase, desk: Desk): { label: string; tone: string } {
  if (item.myTurn) return { label: 'Your answer needed', tone: 'bg-rose-100 text-rose-800' }
  if (item.status === 'WAITING_CUSTOMER') return { label: 'Waiting for the customer', tone: 'bg-blue-50 text-blue-800' }
  if (item.status === 'CLOSED') return { label: 'Closed', tone: 'bg-slate-100 text-slate-700' }
  return { label: desk === 'shop' ? 'NearCart is deciding' : 'Waiting for the shop', tone: 'bg-amber-50 text-amber-900' }
}

function eventLine(event: OrderCase['events'][number], item: OrderCase) {
  const side = { CUSTOMER: item.order.customer?.name ?? 'Customer', SHOP: item.order.shopName, ADMIN: 'NearCart', SYSTEM: 'NearCart' }[event.side]
  const who = event.authorName ? `${side} (${event.authorName})` : side
  const text = {
    MESSAGE: event.text ?? '',
    PAYBACK: `Pays back ₹${event.amount ?? 0}.${event.text ? ` ${event.text}` : ''}`,
    NO_PAYBACK: `Nothing is paid back. ${event.text ?? ''}`,
    TO_ADMIN: event.side === 'SYSTEM' ? 'The shop did not answer in time. NearCart decides now.' : `Not satisfied, asked NearCart.${event.text ? ` ${event.text}` : ''}`,
    CONFIRMED: event.amount ? `Got the ₹${event.amount}.` : 'Closed the report.',
    CLOSED: 'Closed: the customer did not reply for 7 days.',
  }[event.type]
  return { who, text }
}

function Photos({ title, urls }: { title: string; urls: string[] }) {
  if (urls.length === 0) return null
  return (
    <div>
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {urls.map((url, index) => (
          <a href={url} key={url} rel="noreferrer" target="_blank">
            <img alt={`${title} ${index + 1}`} className="h-20 w-20 rounded-md border border-slate-200 object-cover" loading="lazy" src={url} />
          </a>
        ))}
      </div>
    </div>
  )
}

function CaseCard({ desk, item, startOpen }: { desk: Desk; item: OrderCase; startOpen: boolean }) {
  const [isOpen, setIsOpen] = useState(startOpen)
  const mutation = useOrderCaseMutation(desk, item.id)
  const [text, setText] = useState('')
  const messageId = useRef(newMessageId())
  const status = statusOf(item, desk)
  const { order } = item

  function sendMessage(event: FormEvent) {
    event.preventDefault()
    if (!text.trim()) return
    mutation.mutate(
      { action: 'messages', body: { clientId: messageId.current, text: text.trim() } },
      {
        onSuccess: () => {
          setText('')
          messageId.current = newMessageId()
        },
      },
    )
  }

  return (
    <Card className="overflow-hidden" id={item.id}>
      <button aria-expanded={isOpen} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-slate-50" onClick={() => setIsOpen(!isOpen)} type="button">
        <span className="min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{item.title}</span>
            <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', status.tone)}>{status.label}</span>
          </span>
          <span className="block text-sm text-slate-600">
            {desk === 'admin' ? `${order.shopName} · ` : ''}Order {order.orderNumber} · {order.customer?.name ?? 'Customer'} · {formatDateTime(item.createdAt)}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={cn('h-5 w-5 shrink-0 text-slate-500 transition', isOpen && 'rotate-180')} />
      </button>

      {isOpen ? (
        <div className="grid gap-6 border-t border-slate-200 p-5 lg:grid-cols-[1.2fr_1fr]">
          <div className="min-w-0 space-y-5">
            {item.items.length > 0 ? (
              <ul className="space-y-1 text-slate-800">
                {item.items.map((line) => (
                  <li key={line.id}>
                    {line.quantity} × {line.name} <span className="text-sm text-slate-600">(₹{Math.round(line.unitPrice * line.quantity)})</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {item.description ? <p className="whitespace-pre-wrap text-slate-800 [overflow-wrap:anywhere]">“{item.description}”</p> : null}
            <Photos title="Customer’s photo" urls={item.photos} />
            <Photos title="Photo at pickup" urls={order.pickupPhotos} />
            <Photos title="Photo at delivery" urls={order.deliveryPhotos} />
            <dl className="space-y-1 text-sm text-slate-700">
              {order.customer?.phone ? <Contact label={order.customer.name} phone={order.customer.phone} /> : null}
              {order.driver ? <Contact label={`Driver ${order.driver.fullName}`} phone={order.driver.phone} /> : null}
              {order.deliveredAt ? <div>Delivered {formatDateTime(order.deliveredAt)}</div> : null}
            </dl>
            {desk === 'shop' ? (
              <Button asChild size="sm" variant="outline">
                <Link to={`/sales-orders/${order.id}`}>Open the order</Link>
              </Button>
            ) : null}
          </div>

          <div className="min-w-0 space-y-5">
            {item.actions.decide ? <DecideForm desk={desk} item={item} /> : null}
            {item.events.length > 0 ? (
              <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
                {item.events.map((event) => {
                  const { who, text: line } = eventLine(event, item)
                  return (
                    <li key={event.id}>
                      <p className="text-sm text-slate-600"><span className="font-semibold text-slate-900">{who}</span> · {formatDateTime(event.createdAt)}</p>
                      <p className="whitespace-pre-wrap text-slate-800 [overflow-wrap:anywhere]">{line}</p>
                    </li>
                  )
                })}
              </ol>
            ) : null}
            {item.actions.message ? (
              <form className="flex gap-2" onSubmit={sendMessage}>
                <Input aria-label="Write to the customer" maxLength={500} onChange={(event) => setText(event.target.value)} placeholder="Ask or tell the customer something" value={text} />
                <Button disabled={!text.trim()} loading={mutation.isPending} type="submit" variant="outline">Send</Button>
              </form>
            ) : null}
            {mutation.isError ? <p className="text-sm text-rose-700" role="alert">{parseApiError(mutation.error).message}</p> : null}
          </div>
        </div>
      ) : null}
    </Card>
  )
}

function Contact({ label, phone }: { label: string; phone: string }) {
  return (
    <div>
      <a className="inline-flex min-h-8 items-center gap-2 font-medium text-slate-900 underline" href={`tel:${phone}`}>
        <Phone aria-hidden="true" className="h-4 w-4" /> {label}: {phone}
      </a>
    </div>
  )
}

function DecideForm({ desk, item }: { desk: Desk; item: OrderCase }) {
  const { order } = item
  const [answer, setAnswer] = useState<'PAY' | 'NO' | null>(null)
  const [amount, setAmount] = useState(order.itemsTotal > 0 ? String(Math.min(order.itemsTotal, order.paybackLimit)) : '')
  const [note, setNote] = useState('')
  const mutation = useOrderCaseMutation(desk, item.id)
  const rupees = Number(amount)
  const amountOk = /^\d+$/.test(amount) && rupees > 0 && rupees <= order.paybackLimit
  const ready = answer === 'PAY' ? amountOk : note.trim().length > 0

  return (
    <div className="space-y-4 rounded-md border border-slate-200 bg-slate-50 p-4">
      <p className="font-semibold text-slate-900">Your answer</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button aria-pressed={answer === 'PAY'} onClick={() => setAnswer('PAY')} variant={answer === 'PAY' ? 'default' : 'outline'}>Pay money back</Button>
        <Button aria-pressed={answer === 'NO'} onClick={() => setAnswer('NO')} variant={answer === 'NO' ? 'default' : 'outline'}>Don’t pay back</Button>
      </div>
      {answer ? (
        <>
          {answer === 'PAY' ? (
            <label className="block text-sm font-semibold text-slate-900">
              How much, in rupees?
              <Input className="mt-2" inputMode="numeric" maxLength={6} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ''))} value={amount} />
              <span className="mt-1 block font-normal text-slate-600">
                At most ₹{order.paybackLimit}. {desk === 'shop' ? 'You pay' : item.payer === 'SHOP' ? 'The shop pays' : 'NearCart pays'} the customer directly, by UPI or cash. The app only writes it down.
              </span>
            </label>
          ) : null}
          <label className="block text-sm font-semibold text-slate-900">
            {answer === 'PAY' ? 'Note for the customer (optional)' : 'Tell the customer why'}
            <Textarea className="mt-2 min-h-[84px]" maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder={answer === 'PAY' ? 'For example: I will send it by UPI today' : ''} value={note} />
          </label>
          <Button
            className="w-full"
            disabled={!ready}
            loading={mutation.isPending}
            onClick={() => mutation.mutate({ action: 'decide', body: { paybackAmount: answer === 'PAY' ? rupees : 0, note: note.trim() } })}
          >
            {answer === 'PAY' ? (amountOk ? `Send: ₹${rupees} back` : 'Enter the amount') : 'Send answer'}
          </Button>
        </>
      ) : null}
      {item.shopAnswerBy ? <p className="text-sm text-slate-600">Please answer by {formatDateTime(item.shopAnswerBy)}.</p> : null}
      {mutation.isError ? <p className="text-sm text-rose-700" role="alert">{parseApiError(mutation.error).message}</p> : null}
    </div>
  )
}
