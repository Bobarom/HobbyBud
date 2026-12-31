import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { ArrowLeft, MessageSquare, Send } from 'lucide-react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { Client } from './supabase'
import { errorMessage } from './supabase'
import type { Invitation } from './data'
import { fetchLatestMessages, fetchMessages } from './data'
import type { LatestMessage, Message } from './database'
import { Avatar, Notice } from './ui'

const typingWindow = 3000

type ChatEvent =
  | { type: 'message'; message: Message }
  | { type: 'typing' }

function loadReadMarkers(userId: string): Record<string, number> {
  try {
    const raw = localStorage.getItem('hobbybud-read:' + userId)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

const timeFormat = new Intl.DateTimeFormat('bg-BG', { hour: '2-digit', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat('bg-BG', { day: 'numeric', month: 'long' })

function isSameDay(value: string, now: Date) {
  const day = new Date(value)
  return day.getFullYear() === now.getFullYear() && day.getMonth() === now.getMonth() && day.getDate() === now.getDate()
}

export default function Chat({ client, userId, conversations }: {
  client: Client
  userId: string
  conversations: Invitation[]
}) {
  const [previews, setPreviews] = useState<Record<string, LatestMessage> | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [typing, setTyping] = useState<Record<string, number>>({})
  const [readMarkers, setReadMarkers] = useState(() => loadReadMarkers(userId))

  const channelsRef = useRef(new Map<string, RealtimeChannel>())
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  const conversationsRef = useRef(conversations)
  conversationsRef.current = conversations
  const readMarkersRef = useRef(readMarkers)
  readMarkersRef.current = readMarkers
  const lastMessageIdRef = useRef(0)
  const refreshActiveRef = useRef<() => Promise<void>>(async () => {})
  const refreshPreviewsRef = useRef<() => Promise<void>>(async () => {})
  const typingTimer = useRef<number | undefined>(undefined)

  const connectionKey = useMemo(() => conversations.map(({ id }) => id).sort().join(','), [conversations])
  const now = new Date()

  function markRead(connectionId: string, messageId: number) {
    setReadMarkers((prev) => {
      if ((prev[connectionId] ?? 0) >= messageId) return prev
      const next = { ...prev, [connectionId]: messageId }
      try { localStorage.setItem('hobbybud-read:' + userId, JSON.stringify(next)) } catch { /* маркерите са опция, не критични */ }
      return next
    })
  }

  function mergeMessages(rows: Message[]) {
    if (!rows.length) return
    setMessages((prev) => {
      const known = new Set(prev.map((message) => message.id))
      return [...prev, ...rows.filter((message) => !known.has(message.id))]
    })
    markRead(activeIdRef.current as string, rows[rows.length - 1].id)
  }

  function appendMessage(message: Message) {
    setMessages((prev) => prev.some((row) => row.id === message.id) ? prev : [...prev, message])
    markRead(message.connection_id, message.id)
    setPreviews((prev) => {
      const current = prev?.[message.connection_id]
      if (current && current.message_id >= message.id) return prev
      return { ...(prev ?? {}), [message.connection_id]: {
        connection_id: message.connection_id,
        message_id: message.id,
        sender_id: message.sender_id,
        body: message.body.length > 80 ? message.body.slice(0, 80) : message.body,
        created_at: message.created_at,
      } }
    })
  }

  refreshActiveRef.current = async () => {
    const connectionId = activeIdRef.current
    if (!connectionId) return
    try {
      const rows = await fetchMessages(client, connectionId, lastMessageIdRef.current || undefined)
      mergeMessages(rows)
    } catch {
      /* при следващото фокус/връщане ще опитаме отново */
    }
  }

  refreshPreviewsRef.current = async () => {
    try {
      const rows = await fetchLatestMessages(client)
      const next: Record<string, LatestMessage> = {}
      for (const row of rows) next[row.connection_id] = row
      setPreviews(next)
    } catch {
      /* списъкът остава с последните известни прегледи */
    }
  }

  const catchUpTimer = useRef<number | undefined>(undefined)
  function scheduleCatchUp() {
    // При прекъсване всички канали правят ре-join едновременно — единично пресмътрване е достатъчно.
    window.clearTimeout(catchUpTimer.current)
    catchUpTimer.current = window.setTimeout(() => {
      void refreshActiveRef.current()
      void refreshPreviewsRef.current()
    }, 250)
  }

  useEffect(() => {
    lastMessageIdRef.current = messages.length ? messages[messages.length - 1].id : 0
  }, [messages])

  useEffect(() => {
    if (!connectionKey) return
    const connections = connectionKey.split(',')
    const channels = connections.map((connectionId) => {
      const channel = client.channel('chat:' + connectionId, { config: { private: true } })
      channel.on('broadcast', { event: 'message' }, (raw: unknown) => {
        // realtime-js 2.120+ (protocol vsn 2.0.0) доставя обвивката
        // { type: 'broadcast', event, payload } — истинското съдържание е в payload.
        const envelope = raw as { type?: string; payload?: unknown } | undefined
        const content = (envelope && envelope.type === 'broadcast' ? envelope.payload : raw) as Partial<ChatEvent> | undefined
        const message = content && content.type === 'message' ? content.message : undefined
        const conversation = conversationsRef.current.find(({ id }) => id === connectionId)
        if (!message || !conversation) return
        const peerId = conversation.sender_id === userId ? conversation.receiver_id : conversation.sender_id
        if (message.sender_id !== peerId || message.connection_id !== connectionId) return
        if (!Number.isSafeInteger(message.id) || !message.body) return
        if (activeIdRef.current === connectionId) appendMessage(message)
        else setPreviews((prev) => {
          const current = prev?.[connectionId]
          if (current && current.message_id >= message.id) return prev
          return { ...(prev ?? {}), [connectionId]: {
            connection_id: connectionId,
            message_id: message.id,
            sender_id: message.sender_id,
            body: message.body.length > 80 ? message.body.slice(0, 80) : message.body,
            created_at: message.created_at,
          } }
        })
      })
      channel.on('broadcast', { event: 'typing' }, () => {
        if (!conversationsRef.current.some(({ id }) => id === connectionId)) return
        setTyping((prev) => ({ ...prev, [connectionId]: Date.now() + typingWindow }))
      })
      let subscribed = false
      channel.subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        // Повторно SUBSCRIBED означава ре-join след прекъсване, а Broadcast-съобщенията
        // през паузата са изгубени — таблицата е източник на истината и затова
        // пресмътрваме от последното известно съобщение.
        if (subscribed) scheduleCatchUp()
        subscribed = true
      })
      channelsRef.current.set(connectionId, channel)
      return channel
    })

    return () => {
      for (const channel of channels) void client.removeChannel(channel)
      channelsRef.current.clear()
    }
  }, [client, connectionKey, userId])

  useEffect(() => {
    void refreshPreviewsRef.current()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionKey])

  useEffect(() => {
    if (!activeId) {
      setMessages([])
      return
    }
    const controller = new AbortController()
    setError('')
    fetchMessages(client, activeId, undefined, controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return
        setMessages(rows)
        const last = rows[rows.length - 1]
        if (last) markRead(activeId, last.id)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Съобщенията не можеха да се заредят. Опитай отново.')
      })
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, activeId])

  useEffect(() => {
    function onFocus() {
      void refreshActiveRef.current()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [client])

  useEffect(() => {
    if (!Object.keys(typing).length) return
    const timer = window.setInterval(() => {
      const now = Date.now()
      setTyping((prev) => {
        const next = Object.fromEntries(Object.entries(prev).filter(([, until]) => until > now))
        return Object.keys(next).length ? next : {}
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [typing])

  useEffect(() => {
    const end = document.getElementById('chat-message-end')
    end?.scrollIntoView({ block: 'end' })
  }, [messages, activeId, typing])

  useEffect(() => () => {
    window.clearTimeout(typingTimer.current)
    window.clearTimeout(catchUpTimer.current)
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = draft.trim()
    const connectionId = activeId
    if (!body || !connectionId || sending) return
    setSending(true)
    setError('')
    try {
      const { data, error } = await client.from('messages')
        .insert({ connection_id: connectionId, sender_id: userId, body })
        .select()
        .single()
      if (error) throw error
      appendMessage(data)
      markRead(connectionId, data.id)
      void channelsRef.current.get(connectionId)
        ?.send({ type: 'broadcast', event: 'message', payload: { type: 'message', message: data } })
        ?.then((result) => {
          if (result !== 'ok') console.warn('Съобщението не се разпространи наживо:', result)
        })
      setDraft('')
    } catch (failure) {
      setError(errorMessage(failure, 'Съобщението не можа да се изпрати. Опитай отново.'))
    } finally {
      setSending(false)
    }
  }

  function handleDraftChange(value: string) {
    setDraft(value)
    const connectionId = activeIdRef.current
    if (!connectionId || !value.trim()) return
    window.clearTimeout(typingTimer.current)
    typingTimer.current = window.setTimeout(() => {
      channelsRef.current.get(connectionId)
        ?.send({ type: 'broadcast', event: 'typing', payload: { type: 'typing' } })
    }, 1200)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  const active = conversations.find(({ id }) => id === activeId) ?? null

  return (
    <div className={'chat' + (active ? ' chat-open' : '')}>
      <aside className="chat-list panel">
        <h2>Разговори</h2>
        {!conversations.length ? (
          <div className="empty chat-empty">
            <span className="empty-icon"><MessageSquare size={25} aria-hidden="true" /></span>
            <h3>Все още няма разговори</h3>
            <p>Когато се свържете с някого, съобщенията ви ще се появяват тук.</p>
          </div>
        ) : (
          <ul className="conversations">
            {conversations.map((conversation) => {
              const preview = previews?.[conversation.id]
              const peerId = conversation.sender_id === userId ? conversation.receiver_id : conversation.sender_id
              const isTyping = (typing[conversation.id] ?? 0) > now.getTime()
              const unread = Boolean(preview && preview.sender_id === peerId
                && preview.message_id > (readMarkers[conversation.id] ?? 0))
              return (
                <li key={conversation.id}>
                  <button type="button"
                    className={'conversation' + (conversation.id === activeId ? ' active' : '')}
                    onClick={() => { setActiveId(conversation.id); setError(''); setDraft('') }}>
                    <Avatar name={conversation.person.display_name} />
                    <span className="conversation-main">
                      <span className="conversation-name">{conversation.person.display_name}</span>
                      <span className="conversation-preview">
                        {isTyping ? 'пише…' : previews === null ? 'Зареждане…' : preview ? preview.body : 'Няма съобщения'}
                      </span>
                    </span>
                    {preview && (
                      <span className="conversation-meta">
                        <time>{isSameDay(preview.created_at, now) ? timeFormat.format(new Date(preview.created_at)) : dayFormat.format(new Date(preview.created_at))}</time>
                        {unread && <span className="chat-unread" aria-label="Непрочетени съобщения" />}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </aside>

      {active && (
        <section className="chat-thread panel">
          <header className="chat-header">
            <button type="button" className="icon-button chat-back" aria-label="Обратно към разговорите" onClick={() => setActiveId(null)}>
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
            <Avatar name={active.person.display_name} />
            <div className="chat-header-name">
              <h3>{active.person.display_name}</h3>
              {(typing[active.id] ?? 0) > now.getTime() && <span className="typing">пише…</span>}
            </div>
          </header>

          {error && <Notice error>{error}</Notice>}
          <div className="chat-messages" aria-live="polite">
            {!messages.length && <p className="muted chat-empty-thread">Няма съобщения. Започни разговора!</p>}
            {messages.map((message) => (
              <div className={'bubble ' + (message.sender_id === userId ? 'mine' : 'theirs')} key={message.id}>
                <p>{message.body}</p>
                <time>{timeFormat.format(new Date(message.created_at))}</time>
              </div>
            ))}
            <div id="chat-message-end" />
          </div>

          <form className="chat-composer" onSubmit={submit}>
            <textarea rows={1} value={draft} maxLength={2000} placeholder="Напиши съобщение…"
              aria-label="Ново съобщение" onChange={(event) => handleDraftChange(event.target.value)}
              onKeyDown={handleKeyDown} />
            <button type="submit" className="button primary chat-send" disabled={sending || !draft.trim()}>
              <Send size={18} aria-hidden="true" /> {sending ? 'Изпращане…' : 'Изпрати'}
            </button>
          </form>
        </section>
      )}
    </div>
  )
}
