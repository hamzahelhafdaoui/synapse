import { useState } from 'react'
import type { FormEvent } from 'react'
import type { AuthMode } from '../matrix/client'

type Props = {
  busy: boolean
  error: string | null
  onSubmit: (input: {
    baseUrl: string
    username: string
    password: string
    mode: AuthMode
    recoveryKey?: string
    displayName?: string
  }) => Promise<void>
}

const DEFAULT_HS = import.meta.env.VITE_HOMESERVER_URL ?? 'http://localhost:8008'

export function AuthScreen({ busy, error, onSubmit }: Props) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [baseUrl, setBaseUrl] = useState(DEFAULT_HS)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    await onSubmit({
      baseUrl,
      username: username.trim(),
      password,
      mode,
      recoveryKey: recoveryKey.trim() || undefined,
      displayName: displayName.trim() || undefined,
    })
  }

  return (
    <div className="auth-shell">
      <div className="auth-atmosphere" aria-hidden="true" />
      <main className="auth-panel">
        <p className="brand">Seal</p>
        <h1>Encrypted Matrix messaging</h1>
        <p className="lede">
          Sign in to your homeserver. Seal turns on Megolm end-to-end encryption for every new room.
        </p>

        <div className="mode-toggle" role="tablist" aria-label="Authentication mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => setMode('login')}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => setMode('register')}
          >
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            Homeserver
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              autoComplete="url"
              placeholder="http://localhost:8008"
              required
            />
          </label>
          <label>
            Username
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              placeholder="alice"
              required
            />
          </label>
          {mode === 'register' ? (
            <label>
              Display name
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="nickname"
                placeholder="Alice"
              />
            </label>
          ) : null}
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>

          <button
            type="button"
            className="ghost-btn advanced-toggle"
            onClick={() => setShowAdvanced((value) => !value)}
          >
            {showAdvanced ? 'Hide recovery options' : 'Have a recovery key?'}
          </button>

          {showAdvanced ? (
            <label>
              Recovery key
              <textarea
                value={recoveryKey}
                onChange={(e) => setRecoveryKey(e.target.value)}
                placeholder="EsTx … paste to unlock secret storage on this device"
                rows={3}
              />
            </label>
          ) : null}

          {error ? <p className="form-error">{error}</p> : null}

          <button className="primary-cta" type="submit" disabled={busy}>
            {busy ? 'Connecting…' : mode === 'login' ? 'Enter Seal' : 'Create sealed account'}
          </button>
        </form>
      </main>
    </div>
  )
}
