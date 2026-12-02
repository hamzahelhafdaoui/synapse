import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  acceptInvite,
  readTimeline,
  sendPlainMessage,
  subscribeRoomUpdates,
  type TimelineMessage,
} from '../matrix/client'

type Props = {
  client: MatrixClient
  roomId: string | null
  encrypted: boolean
}

export function ChatView({ client, roomId, encrypted }: Props) {
  const [messages, setMessages] = useState<TimelineMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  const room = roomId ? client.getRoom(roomId) : null
  const membership = room?.getMyMembership()
  const title = room?.name || 'Select a room'

  useEffect(() => {
    if (!roomId) return
    const refresh = () => setMessages(readTimeline(client, roomId))
    refresh()
    return subscribeRoomUpdates(client, refresh)
  }, [client, roomId])

  const visibleMessages = roomId ? messages : []

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, roomId])

  const subtitle = useMemo(() => {
    if (!roomId) return 'Your sealed conversations live here.'
    return encrypted ? 'Megolm end-to-end encryption on' : 'This room is not encrypted'
  }, [encrypted, roomId])

  async function handleSend(event: FormEvent) {
    event.preventDefault()
    if (!roomId || !draft.trim()) return
    setSending(true)
    setError(null)
    try {
      await sendPlainMessage(client, roomId, draft.trim())
      setDraft('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send')
    } finally {
      setSending(false)
    }
  }

  async function handleJoin() {
    if (!roomId) return
    setError(null)
    try {
      await acceptInvite(client, roomId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join room')
    }
  }

  if (!roomId) {
    return (
      <section className="chat-pane empty-chat">
        <p className="brand-mini">Seal</p>
        <h2>Pick a sealed room</h2>
        <p>{subtitle}</p>
      </section>
    )
  }

  return (
    <section className="chat-pane">
      <header className="chat-header">
        <div>
          <h2>{title}</h2>
          <p className={`encryption-status ${encrypted ? 'on' : 'off'}`}>{subtitle}</p>
        </div>
      </header>

      {membership === 'invite' ? (
        <div className="invite-banner">
          <p>You were invited to this room.</p>
          <button type="button" className="primary-cta" onClick={handleJoin}>
            Accept invite
          </button>
        </div>
      ) : (
        <>
          <div className="timeline" role="log" aria-live="polite">
            {visibleMessages.map((message) => (
              <article
                key={message.id}
                className={`bubble ${message.mine ? 'mine' : 'theirs'} ${message.failed ? 'failed' : ''}`}
              >
                {!message.mine ? <span className="sender">{message.sender}</span> : null}
                <p>{message.body || '…'}</p>
                <footer>
                  <time dateTime={new Date(message.ts).toISOString()}>
                    {new Date(message.ts).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                  {message.encrypted ? <span className="enc-tag">encrypted</span> : null}
                  {message.pending ? <span className="enc-tag">sending</span> : null}
                </footer>
              </article>
            ))}
            <div ref={bottomRef} />
          </div>

          <form className="composer" onSubmit={handleSend}>
            {error ? <p className="form-error">{error}</p> : null}
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={encrypted ? 'Write a sealed message…' : 'Write a message…'}
              disabled={sending}
            />
            <button className="primary-cta" type="submit" disabled={sending || !draft.trim()}>
              Send
            </button>
          </form>
        </>
      )}
    </section>
  )
}
