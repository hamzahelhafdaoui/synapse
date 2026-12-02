import { useState } from 'react'
import type { FormEvent } from 'react'

export type ModalMode = 'dm' | 'room' | 'join'

type Props = {
  mode: ModalMode
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (value: string) => Promise<void>
}

const COPY: Record<
  ModalMode,
  { title: string; help: string; label: string; placeholder: string; cta: string }
> = {
  dm: {
    title: 'Start encrypted DM',
    help: 'Invite a Matrix user ID. Seal enables Megolm encryption automatically.',
    label: 'User ID',
    placeholder: '@friend:localhost',
    cta: 'Create',
  },
  room: {
    title: 'Create encrypted room',
    help: 'Name the room. Encryption is turned on before the first message.',
    label: 'Room name',
    placeholder: 'Project sealed chat',
    cta: 'Create',
  },
  join: {
    title: 'Join a room',
    help: 'Paste a room ID or alias. Encryption follows the room settings.',
    label: 'Room ID or alias',
    placeholder: '!abc:localhost or #room:localhost',
    cta: 'Join',
  },
}

export function NewChatModal({ mode, busy, error, onClose, onSubmit }: Props) {
  const [value, setValue] = useState('')
  const copy = COPY[mode]

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    await onSubmit(value.trim())
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="new-chat-title">{copy.title}</h2>
        <p>{copy.help}</p>
        <form onSubmit={handleSubmit}>
          <label>
            {copy.label}
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={copy.placeholder}
              required
              autoFocus
            />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <div className="modal-actions">
            <button type="button" className="ghost-btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="primary-cta" disabled={busy || !value.trim()}>
              {busy ? 'Working…' : copy.cta}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
