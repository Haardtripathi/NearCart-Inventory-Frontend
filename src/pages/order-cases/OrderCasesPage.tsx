import { useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronDown, Phone } from 'lucide-react'

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/common'
import { Button, Card, Input, Textarea } from '@/components/ui'
import { newMessageId, useCaseAgentsQuery, useOrderCaseMutation, useOrderCasesQuery, type CaseFilters, type Desk, type OrderCase } from '@/features/order-cases/order-cases.api'
import { cn, formatDateTime, parseApiError, failed } from '@/lib/utils'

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

const issues = [["LATE","Late order"],["MISSING_ITEMS","Missing items"],["WRONG_ITEMS","Wrong items"],["DAMAGED_ITEMS","Damaged items"],["NOT_RECEIVED","Missing delivery"],["DRIVER_PROBLEM","Driver problem"],["PAYMENT","Payment problem"],["OTHER","Something else"]] as const
const states = [["WAITING_SHOP","Waiting for shop"],["WAITING_ADMIN","Waiting for NearCart"],["WAITING_CUSTOMER","Waiting for customer"]] as const

/** Customer reports: the shop's own, or everything for NearCart's admins. */
export function OrderCasesPage({ desk }: { desk: Desk }) {
  const [params, setParams] = useSearchParams()
  const caseId = params.get('case') || undefined
  const [open, setOpen] = useState(true)
  const [filters, setFilters] = useState<CaseFilters>({})
  const [orderNumber, setOrderNumber] = useState('')
  const query = useOrderCasesQuery(desk, open, true, filters, caseId)
  const filtered = Object.values(filters).some(Boolean)
  const items = query.data?.items ?? []

  return (
    <div className="space-y-6">
      <PageHeader description={COPY[desk].description} title={COPY[desk].title} />
      {caseId ? (
        <Button type="button" variant="outline" onClick={() => {
          const next = new URLSearchParams(params)
          next.delete('case')
          setParams(next)
        }}>All reports</Button>
      ) : (
      <>
      <div className="flex gap-2" role="group" aria-label="Which reports">
        {[true, false].map((value) => (
          <Button aria-pressed={open === value} key={String(value)} onClick={() => {
            setOpen(value)
            setFilters((current) => ({ ...current, status: undefined }))
          }} variant={open === value ? 'default' : 'outline'}>
            {value ? 'Open' : 'Closed'}
          </Button>
        ))}
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault()
        setFilters((current) => ({ ...current, orderNumber: orderNumber.trim() || undefined }))
      }}>
        <label className="grid gap-1 text-sm">
          Issue
          <select className="rounded-md border border-slate-300 p-2" value={filters.kind ?? ''} onChange={(event) => setFilters({ ...filters, kind: event.target.value || undefined })}>
            <option value="">All issues</option>
            {issues.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {open ? (
          <label className="grid gap-1 text-sm">
            Status
            <select className="rounded-md border border-slate-300 p-2" value={filters.status ?? ''} onChange={(event) => setFilters({ ...filters, status: (event.target.value || undefined) as CaseFilters['status'] })}>
              <option value="">All open statuses</option>
              {states.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        ) : null}
        <label className="grid gap-1 text-sm">
          Report age
          <select className="rounded-md border border-slate-300 p-2" value={filters.olderThanHours ?? ''} onChange={(event) => setFilters({ ...filters, olderThanHours: Number(event.target.value) || undefined })}>
            <option value="">Any age</option>
            <option value="24">At least 1 day old</option>
            <option value="168">At least 7 days old</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Order number
          <Input maxLength={80} value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} />
        </label>
        {desk === 'admin' ? (
          <label className="grid gap-1 text-sm">
            Agent
            <select className="rounded-md border border-slate-300 p-2" value={filters.owner ?? ''} onChange={(event) => setFilters({ ...filters, owner: (event.target.value || undefined) as CaseFilters['owner'] })}>
              <option value="">All agents</option>
              <option value="mine">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </label>
        ) : null}
        <Button type="submit" variant="outline">Find order</Button>
        {filtered ? <Button type="button" variant="ghost" onClick={() => { setFilters({}); setOrderNumber('') }}>Clear filters</Button> : null}
      </form>
      </>
      )}
      {query.isLoading ? (
        <LoadingState variant="list" />
      ) : failed(query) ? (
        <ErrorState description={parseApiError(query.error).message} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState description={filtered ? 'Change or clear your filters to see more reports.' : open ? COPY[desk].empty : 'Closed reports appear here.'} title={filtered ? 'No matching reports' : open ? 'No open reports' : 'No closed reports'} />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <CaseCard desk={desk} item={item} key={`${item.id}:${Boolean(caseId)}`} startOpen={caseId === item.id || (item.myTurn && items.length === 1)} />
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
            {item.assignment ? (
              <section className="space-y-2" aria-label="Case owner">
                <p className="text-sm">Case owner: {item.assignment.agent?.fullName ?? 'Unassigned'}</p>
                {item.assignment.canAssign ? <CaseAssignment item={item} assignment={item.assignment} /> : null}
              </section>
            ) : null}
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
            {item.bagDetails ? <p className="text-sm text-slate-700">Bags received: {item.bagDetails.received} · Seal: {item.bagDetails.seal.toLowerCase()}</p> : null}
            <Photos title="Photo at pickup" urls={order.pickupPhotos} />
            <Photos title="Photo at delivery" urls={order.deliveryPhotos} />
            {item.evidenceHold ? <EvidenceHold caseId={item.id} hold={item.evidenceHold} /> : null}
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
            {desk === 'admin' ? <PrivateNotes item={item} /> : null}
          </div>
        </div>
      ) : null}
    </Card>
  )
}

function EvidenceHold({ caseId, hold }: { caseId: string; hold: NonNullable<OrderCase['evidenceHold']> }) {
  const [reason, setReason] = useState('')
  const mutation = useOrderCaseMutation('admin', caseId)
  const active = hold.reason !== null
  return (
    <form className="space-y-2" onSubmit={(event) => {
      event.preventDefault()
      if (!reason.trim()) return
      mutation.mutate({ action: 'evidence-hold', body: { hold: !active, reason: reason.trim(), expectedRevision: hold.revision } }, {
        onSuccess: () => setReason(''),
      })
    }}>
      <h3 className="text-sm font-semibold">Evidence retention</h3>
      {active ? <p className="whitespace-pre-wrap break-words text-sm">Hold in effect · {hold.reason}</p> : null}
      <Input aria-label={active ? 'Reason for releasing hold' : 'Reason for placing hold'} maxLength={500} onChange={(event) => setReason(event.target.value)} placeholder={active ? 'Reason for releasing hold' : 'Reason for placing hold'} value={reason} />
      <Button type="submit" variant="outline" disabled={!reason.trim() || mutation.isPending}>
        {active ? 'Release hold' : 'Place evidence hold'}
      </Button>
      {mutation.isError ? <p className="text-sm text-red-700" role="alert">{parseApiError(mutation.error).message}</p> : null}
    </form>
  )
}

function CaseAssignment({ item, assignment }: { item: OrderCase; assignment: NonNullable<OrderCase['assignment']> }) {
  const agents = useCaseAgentsQuery()
  const mutation = useOrderCaseMutation('admin', item.id)
  const [choice, setChoice] = useState<{ agentId: string | null; expectedRevision: number }>()
  const save = () => {
    if (choice) mutation.mutate({ action: 'assignment', body: choice }, { onSettled: () => setChoice(undefined) })
  }
  return (
    <div className="space-y-2">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        Assign to
        <select className="rounded-md border border-slate-300 p-2" value={choice ? choice.agentId ?? '' : assignment.agent?.id ?? ''} disabled={!agents.data || mutation.isPending} onChange={(event) => setChoice({ agentId: event.target.value || null, expectedRevision: assignment.revision })}>
          <option value="">Unassigned</option>
          {agents.data?.items.map((agent) => <option key={agent.id} value={agent.id}>{agent.fullName}{agent.id === agents.data?.selfId ? ' (me)' : ''}</option>)}
        </select>
      </label>
      <Button type="button" size="sm" variant="outline" disabled={!choice || choice.agentId === (assignment.agent?.id ?? null)} loading={mutation.isPending} onClick={save}>Save assignment</Button>
      {agents.isError ? <Button type="button" size="sm" variant="ghost" onClick={() => void agents.refetch()}>Retry loading agents</Button> : null}
      {mutation.isError ? <p className="text-sm text-rose-700" role="alert">{parseApiError(mutation.error).message}</p> : null}
    </div>
  )
}

function PrivateNotes({ item }: { item: OrderCase }) {
  const [text, setText] = useState('')
  const requestId = useRef(newMessageId())
  const mutation = useOrderCaseMutation('admin', item.id)
  return (
    <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-label="Private notes">
      <div>
        <h3 className="font-semibold text-slate-900">Private notes</h3>
        <p className="text-sm text-slate-600">Visible only to NearCart support.</p>
      </div>
      {item.privateNotes?.map((note) => (
        <div key={note.id}>
          <p className="text-sm text-slate-600">{note.authorName ?? 'NearCart support'} · {formatDateTime(note.createdAt)}</p>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.text}</p>
        </div>
      ))}
      <form className="space-y-2" onSubmit={(event) => {
        event.preventDefault()
        if (!text.trim() || mutation.isPending) return
        mutation.mutate({ action: 'private-notes', body: { clientId: requestId.current, text: text.trim() } }, {
          onSuccess: () => { setText(''); requestId.current = newMessageId() },
        })
      }}>
        <Textarea aria-label="Private note" maxLength={500} value={text} disabled={mutation.isPending} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" variant="outline" loading={mutation.isPending} disabled={!text.trim()}>Save private note</Button>
      </form>
      {mutation.isError ? <p className="text-sm text-rose-700" role="alert">{parseApiError(mutation.error).message}</p> : null}
    </section>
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
