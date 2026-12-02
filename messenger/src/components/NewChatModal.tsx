import { useState } from 'react'
import type { FormEvent } from 'react'

type Mode = 'dm' | 'room'

type Props = {
  mode: Mode
  busy: boolean
  error: string | null
  onClose: () => void
  onSubmit: (value: string) => Promise<void>
}

export function NewChatModal({ mode, busy, error, onClose, onSubmit }: Props) {
  const [value, setValue] = useState('')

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
        <h2 id="new-chat-title">
          {mode === 'dm' ? 'Start encrypted DM' : 'Create encrypted room'}
        </h2>
        <p>
          {mode === 'dm'
            ? 'Invite a Matrix user ID. Seal enables Megolm encryption automatically.'
            : 'Name the room. Encryption is turned on before the first message.'}
        </p>
        <form onSubmit={handleSubmit}>
          <label>
            {mode === 'dm' ? 'User ID' : 'Room name'}
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={mode === 'dm' ? '@friend:localhost' : 'Project sealed chat'}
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
              {busy ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
