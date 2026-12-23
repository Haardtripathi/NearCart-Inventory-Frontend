import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'

import { api } from '@/lib/axios'
import { parseApiError } from '@/lib/utils'
import './order-chats.css'

/** One chat about an order. Who may write, until when, and the quick replies come from the server. */
interface OrderChat {
  room: string
  with: 'CUSTOMER' | 'SHOP' | 'DRIVER'
  name: string
  /** false: a driver who is no longer on this order. */
  current: boolean
  canWrite: boolean
  unread: number
  /** The other side has read up to here. */
  seenSeq: number
  lastMessage: { body: string; mine: boolean } | null
  quickReplies: string[]
}

interface ChatMessage {
  id: string
  seq: number
  mine: boolean
  authorName: string | null
  body: string
  clientMessageId: string | null
  createdAt: string
}

interface PendingMessage {
  clientMessageId: string
  text: string
  failed: boolean
}

interface ChatPage {
  chat: OrderChat
  messages: ChatMessage[]
  hasMore: boolean
}

const LIST_POLL_MS = 10_000
const CHAT_POLL_MS = 4_000
const base = (orderId: string) => `/sales-orders/${orderId}/chats`

async function get<T>(url: string, params?: object): Promise<T> {
  const { data } = await api.get(url, { params })
  return data.data as T
}

async function post<T>(url: string, body: object): Promise<T> {
  const { data } = await api.post(url, body)
  return data.data as T
}

const statusOf = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status

/** Runs at once and then every `ms`, never two at a time, and not while the tab is in the background. */
function usePolling(run: () => Promise<void>, ms: number, active = true) {
  useEffect(() => {
    if (!active) return
    let stopped = false
    let timer: number | undefined
    const loop = async () => {
      if (document.visibilityState === 'visible') await run()
      if (!stopped) timer = window.setTimeout(() => void loop(), ms)
    }
    void loop()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [run, ms, active])
}

function formatTime(iso: string) {
  const at = new Date(iso)
  const time = at.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
  return at.toDateString() === new Date().toDateString()
    ? time
    : `${at.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, ${time}`
}

/** The chats of one order; tapping one opens it in place. Nothing is shown when there are none. */
export function OrderChats({ orderId }: { orderId: string }) {
  const [chats, setChats] = useState<OrderChat[]>([])
  const [openRoom, setOpenRoom] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setChats((await get<{ items: OrderChat[] }>(base(orderId))).items)
    } catch (error) {
      // Not this order's chats any more, for example a driver it was taken from.
      if (statusOf(error) === 404) setChats([])
    }
  }, [orderId])
  usePolling(refresh, LIST_POLL_MS)

  const shown = chats.filter((chat) => chat.canWrite || chat.lastMessage)
  if (shown.length === 0) return null

  return (
    <section aria-label="Chats" className="order-chats">
      {shown.map((chat) => {
        const open = chat.room === openRoom
        return (
          <div className="order-chats__item" key={chat.room}>
            <button aria-expanded={open} className="order-chats__row" onClick={() => setOpenRoom(open ? null : chat.room)} type="button">
              <span className="order-chats__text">
                <span className="order-chats__title">Chat with {chat.name}</span>
                <span className={chat.unread > 0 ? 'order-chats__last order-chats__last--unread' : 'order-chats__last'}>
                  {chat.current ? '' : 'Earlier driver · '}
                  {chat.lastMessage ? `${chat.lastMessage.mine ? 'You: ' : ''}${chat.lastMessage.body}` : 'Send a message about this order'}
                </span>
              </span>
              {chat.unread > 0 ? <span aria-label={`${chat.unread} new`} className="order-chats__badge">{chat.unread > 9 ? '9+' : chat.unread}</span> : null}
              <span aria-hidden="true" className="order-chats__arrow">{open ? '▴' : '▾'}</span>
            </button>
            {open ? <ChatThread onRead={refresh} orderId={orderId} room={chat.room} /> : null}
          </div>
        )
      })}
    </section>
  )
}

function mergeMessages(current: ChatMessage[], more: ChatMessage[]) {
  const bySeq = new Map(current.map((message) => [message.seq, message]))
  more.forEach((message) => bySeq.set(message.seq, message))
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq)
}

function ReportMessage({ endpoint }: { endpoint: string }) {
  const [reason, setReason] = useState('')
  const [sending, setSending] = useState(false)
  const [reported, setReported] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending || !reason.trim()) return
    setSending(true)
    setError(null)
    try {
      await post(endpoint, { reason: reason.trim() })
      setReported(true)
    } catch (failure) {
      setError(parseApiError(failure).message)
    } finally {
      setSending(false)
    }
  }

  if (reported) return <p className="order-chats__note" role="status">Reported to NearCart support.</p>
  return (
    <details className="order-chats__report">
      <summary>Report message</summary>
      <form className="order-chats__form" onSubmit={submit}>
        <input aria-label="Reason for reporting" maxLength={500} onChange={(event) => setReason(event.target.value)} placeholder="Reason for reporting" value={reason} />
        <button disabled={sending || !reason.trim()} type="submit">{sending ? 'Sending…' : 'Send report'}</button>
      </form>
      {error ? <p className="order-chats__error" role="alert">{error}</p> : null}
    </details>
  )
}

function ChatThread({ orderId, room, onRead }: { orderId: string; room: string; onRead: () => Promise<void> }) {
  const [chat, setChat] = useState<OrderChat | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [pending, setPending] = useState<PendingMessage[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [gone, setGone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const lastSeq = useRef(0)
  const loaded = useRef(false)
  const sending = useRef<Promise<unknown>>(Promise.resolve())
  const list = useRef<HTMLDivElement>(null)
  const url = `${base(orderId)}/${room}`

  const receive = useCallback((fresh: ChatMessage[]) => {
    if (fresh.length === 0) return
    lastSeq.current = Math.max(lastSeq.current, ...fresh.map((message) => message.seq))
    setMessages((current) => mergeMessages(current, fresh))
    // A message whose reply got lost did arrive after all.
    const arrived = new Set(fresh.map((message) => message.clientMessageId))
    setPending((items) => items.filter((item) => !arrived.has(item.clientMessageId)))
  }, [])

  const refresh = useCallback(async () => {
    try {
      const first = !loaded.current
      const page = await get<ChatPage>(`${url}/messages`, first ? undefined : { after: lastSeq.current })
      loaded.current = true
      setChat(page.chat)
      setError(null)
      if (first) setHasOlder(page.hasMore)
      receive(page.messages)
      if (page.chat.unread > 0 && lastSeq.current > 0) {
        await post(`${url}/read`, { seq: lastSeq.current })
        void onRead()
      }
    } catch (problem) {
      if (statusOf(problem) === 404) {
        setGone(true)
        setMessages([])
        setPending([])
      } else {
        setError(parseApiError(problem).message)
      }
    }
  }, [url, receive, onRead])
  usePolling(refresh, CHAT_POLL_MS, !gone)

  // Follow the conversation; reading older messages leaves the newest one, and so this, alone.
  const newest = pending.at(-1)?.clientMessageId ?? messages.at(-1)?.id
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [newest])

  async function loadOlder() {
    try {
      const page = await get<ChatPage>(`${url}/messages`, { before: messages[0]?.seq })
      setHasOlder(page.hasMore)
      setMessages((current) => mergeMessages(current, page.messages))
    } catch (problem) {
      setError(parseApiError(problem).message)
    }
  }

  function deliver(item: PendingMessage) {
    // One after the other, so two quick clicks arrive in the order they were made.
    sending.current = sending.current.then(async () => {
      try {
        receive([await post<ChatMessage>(`${url}/messages`, { clientMessageId: item.clientMessageId, text: item.text })])
      } catch (problem) {
        setPending((items) => items.map((other) => (other.clientMessageId === item.clientMessageId ? { ...other, failed: true } : other)))
        setError(parseApiError(problem).message)
        if ([404, 409].includes(statusOf(problem) ?? 0)) void refresh()
      }
    })
  }

  function send(value: string) {
    const trimmed = value.trim()
    if (!trimmed) return
    const item = { clientMessageId: `m_${crypto.getRandomValues(new Uint32Array(4)).join('_')}`, text: trimmed, failed: false }
    setPending((items) => [...items, item])
    deliver(item)
  }

  /** The same message again: the server recognises it, so it can't appear twice. */
  function retry(item: PendingMessage) {
    setPending((items) => items.map((other) => (other.clientMessageId === item.clientMessageId ? { ...other, failed: false } : other)))
    setError(null)
    deliver(item)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    send(text)
    setText('')
  }

  if (gone) return <p className="order-chats__note">This chat is no longer available.</p>
  if (!chat) return <p className="order-chats__note">{error ?? 'Loading…'}</p>

  const lastMine = messages.findLast((message) => message.mine)

  return (
    <div className="order-chats__thread">
      <div aria-live="polite" className="order-chats__messages" ref={list}>
        {hasOlder ? <button className="order-chats__older" onClick={() => void loadOlder()} type="button">Show older messages</button> : null}
        {messages.length + pending.length === 0 ? <p className="order-chats__note">No messages yet.</p> : null}
        {messages.map((message) => (
          <div className={message.mine ? 'order-chats__bubble order-chats__bubble--mine' : 'order-chats__bubble'} key={message.id}>
            {message.mine && message.authorName ? <span className="order-chats__author">{message.authorName}</span> : null}
            {message.body}
            <span className="order-chats__time">
              {formatTime(message.createdAt)}
              {message === lastMine && chat.seenSeq >= message.seq ? ' · Seen' : ''}
            </span>
            {!message.mine ? <ReportMessage endpoint={`${base(orderId)}/${encodeURIComponent(room)}/messages/${encodeURIComponent(message.id)}/report`} /> : null}
          </div>
        ))}
        {pending.map((item) => (
          <div className="order-chats__bubble order-chats__bubble--mine" key={item.clientMessageId}>
            {item.text}
            {item.failed ? (
              <button className="order-chats__retry" onClick={() => retry(item)} type="button">Not sent. Try again</button>
            ) : (
              <span className="order-chats__time">Sending…</span>
            )}
          </div>
        ))}
      </div>

      {error ? <p className="order-chats__error" role="alert">{error}</p> : null}

      {chat.canWrite ? (
        <>
          {text ? null : (
            <div className="order-chats__replies">
              {chat.quickReplies.map((reply) => (
                <button key={reply} onClick={() => send(reply)} type="button">{reply}</button>
              ))}
            </div>
          )}
          <form className="order-chats__form" onSubmit={submit}>
            <input aria-label="Write a message" autoComplete="off" maxLength={500} onChange={(event) => setText(event.target.value)} placeholder="Write a message" value={text} />
            <button disabled={!text.trim()} type="submit">Send</button>
          </form>
        </>
      ) : (
        <p className="order-chats__note">
          {chat.current ? 'This chat is closed. You can still read it.' : `${chat.name} is no longer on this order. You can still read this chat.`}
        </p>
      )}
    </div>
  )
}
