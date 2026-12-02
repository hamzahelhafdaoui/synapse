export type StoredSession = {
  baseUrl: string
  userId: string
  deviceId: string
  accessToken: string
}

const SESSION_KEY = 'seal.matrix.session'
const RECOVERY_KEY = 'seal.matrix.recoveryKey'

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSession
    if (!parsed.baseUrl || !parsed.userId || !parsed.deviceId || !parsed.accessToken) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export function saveSession(session: StoredSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY)
}

export function loadRecoveryKey(): string | null {
  return localStorage.getItem(RECOVERY_KEY)
}

export function saveRecoveryKey(key: string): void {
  localStorage.setItem(RECOVERY_KEY, key)
}

export function clearRecoveryKey(): void {
  localStorage.removeItem(RECOVERY_KEY)
}
