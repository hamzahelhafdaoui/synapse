import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  acceptInvite,
  getRoomMembers,
  getTypingUsers,
  leaveRoom,
  markRoomRead,
  readTimeline,
  redactMessage,
  sendPlainMessage,
  sendTyping,
  subscribeRoomUpdates,
  inviteUser,
  type TimelineMessage,
} from '../matrix/client'

type Props = {
  client: MatrixClient
  roomId: string | null
  encrypted: boolean
  onLeftRoom: (roomId: string) => void
}

export function ChatView({ client, roomId, encrypted, onLeftRoom }: Props) {
  const [messages, setMessages] = useState<TimelineMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typingUsers, setTypingUsers] = useState<string[]>([])
  const [members, setMembers] = useState<string[]>([])
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteUserId, setInviteUserId] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const typingTimer = useRef<number | null>(null)
  const typingActive = useRef(false)

  const room = roomId ? client.getRoom(roomId) : null
  const membership = room?.getMyMembership()
  const title = room?.name || 'Select a room'

  useEffect(() => {
    if (!roomId) return
    const refresh = () => {
      setMessages(readTimeline(client, roomId))
      setTypingUsers(getTypingUsers(client, roomId))
      setMembers(getRoomMembers(client, roomId))
    }
    refresh()
    void markRoomRead(client, roomId).catch(() => undefined)
    return subscribeRoomUpdates(client, refresh)
  }, [client, roomId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, roomId])

  useEffect(() => {
    return () => {
      if (typingTimer.current) window.clearTimeout(typingTimer.current)
      if (roomId && typingActive.current) {
        void sendTyping(client, roomId, false)
      }
    }
  }, [client, roomId])

  const subtitle = useMemo(() => {
    if (!roomId) return 'Your sealed conversations live here.'
    const memberLabel =
      members.length > 0 ? ` · ${members.slice(0, 3).join(', ')}${members.length > 3 ? '…' : ''}` : ''
    return encrypted
      ? `Megolm end-to-end encryption on${memberLabel}`
      : `This room is not encrypted${memberLabel}`
  }, [encrypted, members, roomId])

  async function handleSend(event: FormEvent) {
    event.preventDefault()
    if (!roomId || !draft.trim()) return
    setSending(true)
    setError(null)
    try {
      if (typingActive.current) {
        typingActive.current = false
        await sendTyping(client, roomId, false)
      }
      await sendPlainMessage(client, roomId, draft.trim())
      setDraft('')
      await markRoomRead(client, roomId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send')
    } finally {
      setSending(false)
    }
  }

  function handleDraftChange(value: string) {
    setDraft(value)
    if (!roomId) return
    if (!typingActive.current && value.trim()) {
      typingActive.current = true
      void sendTyping(client, roomId, true)
    }
    if (typingTimer.current) window.clearTimeout(typingTimer.current)
    typingTimer.current = window.setTimeout(() => {
      if (typingActive.current && roomId) {
        typingActive.current = false
        void sendTyping(client, roomId, false)
      }
    }, 2500)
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

  async function handleLeave() {
    if (!roomId) return
    setError(null)
    try {
      await leaveRoom(client, roomId)
      onLeftRoom(roomId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to leave room')
    }
  }

  async function handleRedact(eventId: string | null) {
    if (!roomId || !eventId) return
    setError(null)
    try {
      await redactMessage(client, roomId, eventId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove message')
    }
  }

  async function handleInvite(event: FormEvent) {
    event.preventDefault()
    if (!roomId || !inviteUserId.trim()) return
    setError(null)
    try {
      await inviteUser(client, roomId, inviteUserId.trim())
      setInviteUserId('')
      setInviteOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite user')
    }
  }

  const visibleMessages = roomId ? messages : []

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
        <div className="chat-header-actions">
          <button type="button" className="ghost-btn" onClick={() => setInviteOpen((v) => !v)}>
            Invite
          </button>
          <button type="button" className="ghost-btn" onClick={() => void handleLeave()}>
            Leave
          </button>
        </div>
      </header>

      {inviteOpen ? (
        <form className="inline-invite" onSubmit={handleInvite}>
          <input
            value={inviteUserId}
            onChange={(e) => setInviteUserId(e.target.value)}
            placeholder="@friend:localhost"
            aria-label="Invite user ID"
          />
          <button type="submit" className="secondary-cta">
            Send invite
          </button>
        </form>
      ) : null}

      {membership === 'invite' ? (
        <div className="invite-banner">
          <p>You were invited to this room.</p>
          <button type="button" className="primary-cta" onClick={() => void handleJoin()}>
            Accept invite
          </button>
        </div>
      ) : (
        <>
          <div className="timeline" role="log" aria-live="polite">
            {visibleMessages.map((message) => (
              <article
                key={message.id}
                className={`bubble ${message.mine ? 'mine' : 'theirs'} ${message.failed ? 'failed' : ''} ${message.redacted ? 'redacted' : ''}`}
              >
                {!message.mine ? <span className="sender">{message.senderName}</span> : null}
                <p>{message.body || '…'}</p>
                <footer>
                  <time dateTime={new Date(message.ts).toISOString()}>
                    {new Date(message.ts).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                  {message.encrypted && !message.redacted ? (
                    <span className="enc-tag">encrypted</span>
                  ) : null}
                  {message.pending ? <span className="enc-tag">sending</span> : null}
                  {message.mine && message.eventId && !message.redacted ? (
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => void handleRedact(message.eventId)}
                    >
                      Remove
                    </button>
                  ) : null}
                </footer>
              </article>
            ))}
            <div ref={bottomRef} />
          </div>

          <div className="typing-line" aria-live="polite">
            {typingUsers.length > 0
              ? `${typingUsers.join(', ')} ${typingUsers.length === 1 ? 'is' : 'are'} typing…`
              : '\u00A0'}
          </div>

          <form className="composer" onSubmit={handleSend}>
            {error ? <p className="form-error">{error}</p> : null}
            <input
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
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
