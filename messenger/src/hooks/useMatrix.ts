import { useCallback, useEffect, useState } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  authenticate,
  listRoomSummaries,
  logoutClient,
  refreshEncryptionFlags,
  restoreSession,
  subscribeRoomUpdates,
  type AuthInput,
  type RoomSummary,
} from '../matrix/client'

export type MatrixStatus = 'booting' | 'signed_out' | 'ready' | 'error'

export function useMatrix() {
  const [status, setStatus] = useState<MatrixStatus>('booting')
  const [client, setClient] = useState<MatrixClient | null>(null)
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refreshRooms = useCallback(async (matrixClient: MatrixClient) => {
    const base = listRoomSummaries(matrixClient)
    const withFlags = await refreshEncryptionFlags(matrixClient, base)
    setRooms(withFlags)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const restored = await restoreSession()
        if (cancelled) return
        if (!restored) {
          setStatus('signed_out')
          return
        }
        setClient(restored)
        await refreshRooms(restored)
        setStatus('ready')
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Failed to restore session')
        setStatus('signed_out')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refreshRooms])

  useEffect(() => {
    if (!client) return
    return subscribeRoomUpdates(client, () => {
      void refreshRooms(client)
    })
  }, [client, refreshRooms])

  const signIn = useCallback(
    async (input: AuthInput) => {
      setBusy(true)
      setError(null)
      try {
        const result = await authenticate(input)
        setClient(result.client)
        setRecoveryKey(result.recoveryKey)
        await refreshRooms(result.client)
        setStatus('ready')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Authentication failed')
        setStatus('signed_out')
      } finally {
        setBusy(false)
      }
    },
    [refreshRooms],
  )

  const signOut = useCallback(async () => {
    setBusy(true)
    try {
      await logoutClient()
      setClient(null)
      setRooms([])
      setRecoveryKey(null)
      setStatus('signed_out')
    } finally {
      setBusy(false)
    }
  }, [])

  return {
    status,
    client,
    rooms,
    error,
    recoveryKey,
    busy,
    signIn,
    signOut,
    clearRecoveryKeyBanner: () => setRecoveryKey(null),
    refreshRooms,
  }
}
