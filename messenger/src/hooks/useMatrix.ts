import { useCallback, useEffect, useState } from 'react'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  authenticate,
  getDeviceCryptoStatus,
  listRoomSummaries,
  logoutClient,
  refreshEncryptionFlags,
  restoreSession,
  subscribeRoomUpdates,
  subscribeSyncStatus,
  type AuthInput,
  type DeviceCryptoStatus,
  type RoomSummary,
  type SyncStatus,
} from '../matrix/client'

export type MatrixStatus = 'booting' | 'signed_out' | 'ready' | 'error'

export function useMatrix() {
  const [status, setStatus] = useState<MatrixStatus>('booting')
  const [client, setClient] = useState<MatrixClient | null>(null)
  const [rooms, setRooms] = useState<RoomSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('stopped')
  const [cryptoStatus, setCryptoStatus] = useState<DeviceCryptoStatus | null>(null)

  const refreshRooms = useCallback(async (matrixClient: MatrixClient) => {
    const base = listRoomSummaries(matrixClient)
    const withFlags = await refreshEncryptionFlags(matrixClient, base)
    setRooms(withFlags)
  }, [])

  const refreshCrypto = useCallback(async (matrixClient: MatrixClient) => {
    try {
      setCryptoStatus(await getDeviceCryptoStatus(matrixClient))
    } catch {
      setCryptoStatus(null)
    }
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
        await refreshCrypto(restored)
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
  }, [refreshRooms, refreshCrypto])

  useEffect(() => {
    if (!client) return
    const unsubRooms = subscribeRoomUpdates(client, () => {
      void refreshRooms(client)
    })
    const unsubSync = subscribeSyncStatus(client, setSyncStatus)
    return () => {
      unsubRooms()
      unsubSync()
    }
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
        await refreshCrypto(result.client)
        setStatus('ready')
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Authentication failed')
        setStatus('signed_out')
      } finally {
        setBusy(false)
      }
    },
    [refreshRooms, refreshCrypto],
  )

  const signOut = useCallback(async () => {
    setBusy(true)
    try {
      await logoutClient()
      setClient(null)
      setRooms([])
      setRecoveryKey(null)
      setCryptoStatus(null)
      setSyncStatus('stopped')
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
    syncStatus,
    cryptoStatus,
    signIn,
    signOut,
    clearRecoveryKeyBanner: () => setRecoveryKey(null),
    refreshRooms,
    refreshCrypto,
  }
}
