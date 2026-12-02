import {
  ClientEvent,
  EventType,
  MatrixClient,
  MatrixEvent,
  MsgType,
  Preset,
  RoomEvent,
  SyncState,
  Visibility,
  createClient,
} from 'matrix-js-sdk'
import type { ICreateClientOpts } from 'matrix-js-sdk'
import { decodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api'
import {
  clearRecoveryKey,
  clearSession,
  loadRecoveryKey,
  loadSession,
  saveRecoveryKey,
  saveSession,
  type StoredSession,
} from './session'

export type AuthMode = 'login' | 'register'

export type AuthInput = {
  baseUrl: string
  username: string
  password: string
  mode: AuthMode
}

export type RoomSummary = {
  roomId: string
  name: string
  encrypted: boolean
  lastMessage: string
  unread: number
}

export type TimelineMessage = {
  id: string
  sender: string
  body: string
  ts: number
  encrypted: boolean
  decrypted: boolean
  mine: boolean
  pending: boolean
  failed: boolean
}

let activeClient: MatrixClient | null = null

function normalizeHomeserver(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '')
  if (!trimmed) return 'http://localhost:8008'
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function localpart(userId: string): string {
  return userId.startsWith('@') ? userId.slice(1).split(':')[0] : userId
}

async function bootstrapCrypto(client: MatrixClient, password: string): Promise<string | null> {
  const crypto = client.getCrypto()
  if (!crypto) return null

  let createdRecoveryKey: string | null = null
  const existing = loadRecoveryKey()

  await crypto.bootstrapSecretStorage({
    createSecretStorageKey: async () => {
      const generated = await crypto.createRecoveryKeyFromPassphrase()
      createdRecoveryKey = generated.encodedPrivateKey ?? null
      if (createdRecoveryKey) saveRecoveryKey(createdRecoveryKey)
      return generated
    },
    setupNewSecretStorage: !existing,
  })

  await crypto.bootstrapCrossSigning({
    setupNewCrossSigning: true,
    authUploadDeviceSigningKeys: async (makeRequest) =>
      makeRequest({
        type: 'm.login.password',
        identifier: {
          type: 'm.id.user',
          user: client.getUserId()!,
        },
        password,
      }),
  })

  const backup = await crypto.checkKeyBackupAndEnable()
  if (!backup) {
    await crypto.resetKeyBackup()
  }

  return createdRecoveryKey ?? existing
}

function buildClientOpts(session: StoredSession, password?: string): ICreateClientOpts {
  return {
    baseUrl: session.baseUrl,
    userId: session.userId,
    deviceId: session.deviceId,
    accessToken: session.accessToken,
    timelineSupport: true,
    cryptoCallbacks: {
      getSecretStorageKey: async ({ keys }) => {
        const stored = loadRecoveryKey()
        if (!stored) return null
        const keyId = Object.keys(keys)[0]
        if (!keyId) return null
        try {
          return [keyId, decodeRecoveryKey(stored)]
        } catch {
          void password
          return null
        }
      },
    },
  }
}

async function startPreparedClient(
  client: MatrixClient,
  password?: string,
): Promise<{ client: MatrixClient; recoveryKey: string | null }> {
  if (activeClient && activeClient !== client) {
    activeClient.stopClient()
  }
  activeClient = client

  await client.initRustCrypto()
  let recoveryKey: string | null = null
  if (password) {
    recoveryKey = await bootstrapCrypto(client, password)
  } else {
    const crypto = client.getCrypto()
    if (crypto) {
      await crypto.bootstrapSecretStorage({})
      await crypto.bootstrapCrossSigning({
        authUploadDeviceSigningKeys: async (makeRequest) => makeRequest({}),
      }).catch(() => {
        // Cross-signing may already be set; continue without blocking chat.
      })
    }
  }

  await new Promise<void>((resolve, reject) => {
    const onSync = (state: SyncState) => {
      if (state === SyncState.Prepared) {
        client.removeListener(ClientEvent.Sync, onSync)
        resolve()
      } else if (state === SyncState.Error) {
        client.removeListener(ClientEvent.Sync, onSync)
        reject(new Error('Matrix sync failed'))
      }
    }
    client.on(ClientEvent.Sync, onSync)
    client.startClient({ initialSyncLimit: 30 }).catch(reject)
  })

  return { client, recoveryKey }
}

export async function authenticate(input: AuthInput): Promise<{
  client: MatrixClient
  recoveryKey: string | null
}> {
  const baseUrl = normalizeHomeserver(input.baseUrl)
  const bootstrap = createClient({ baseUrl })

  let login
  if (input.mode === 'register') {
    try {
      await bootstrap.registerRequest({
        username: input.username,
        password: input.password,
        auth: { type: 'm.login.dummy' },
        initial_device_display_name: 'Seal Web',
      })
    } catch (error) {
      const status = (error as { httpStatus?: number }).httpStatus
      // Some servers complete registration via UIA flows; retry login if user exists.
      if (status !== 400 && status !== 401) throw error
    }
  }

  login = await bootstrap.loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: input.username },
    password: input.password,
    initial_device_display_name: 'Seal Web',
  })

  const session: StoredSession = {
    baseUrl,
    userId: login.user_id,
    deviceId: login.device_id!,
    accessToken: login.access_token,
  }
  saveSession(session)

  const client = createClient(buildClientOpts(session, input.password))
  return startPreparedClient(client, input.password)
}

export async function restoreSession(): Promise<MatrixClient | null> {
  const session = loadSession()
  if (!session) return null
  const client = createClient(buildClientOpts(session))
  const { client: started } = await startPreparedClient(client)
  return started
}

export async function logoutClient(): Promise<void> {
  const client = activeClient
  activeClient = null
  clearSession()
  clearRecoveryKey()
  if (!client) return
  try {
    client.stopClient()
    await client.logout(true)
  } catch {
    // Ignore logout network errors after local session is cleared.
  }
}

export function getActiveClient(): MatrixClient | null {
  return activeClient
}

export function listRoomSummaries(client: MatrixClient): RoomSummary[] {
  return client
    .getRooms()
    .filter((room) => room.getMyMembership() === 'join' || room.getMyMembership() === 'invite')
    .map((room) => {
      const timeline = room.getLiveTimeline().getEvents()
      const last = [...timeline].reverse().find((event) => {
        const type = event.getType()
        return type === EventType.RoomMessage || type === EventType.RoomMessageEncrypted
      })
      let lastMessage = 'No messages yet'
      if (last) {
        const content = last.getContent()
        if (typeof content.body === 'string' && content.body) {
          lastMessage = content.body
        } else if (last.isDecryptionFailure?.() || last.getType() === EventType.RoomMessageEncrypted) {
          lastMessage = 'Encrypted message'
        }
      }
      return {
        roomId: room.roomId,
        name: room.name || room.roomId,
        encrypted: Boolean(client.getCrypto()?.isEncryptionEnabledInRoom?.(room.roomId)),
        lastMessage,
        unread: room.getUnreadNotificationCount() || 0,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function refreshEncryptionFlags(
  client: MatrixClient,
  rooms: RoomSummary[],
): Promise<RoomSummary[]> {
  const crypto = client.getCrypto()
  if (!crypto) return rooms
  return Promise.all(
    rooms.map(async (room) => ({
      ...room,
      encrypted: await crypto.isEncryptionEnabledInRoom(room.roomId),
    })),
  )
}

export function readTimeline(client: MatrixClient, roomId: string): TimelineMessage[] {
  const room = client.getRoom(roomId)
  if (!room) return []
  const myId = client.getUserId()
  return room
    .getLiveTimeline()
    .getEvents()
    .filter((event) => {
      const type = event.getType()
      return type === EventType.RoomMessage || type === EventType.RoomMessageEncrypted
    })
    .map((event) => eventToMessage(event, myId))
}

function eventToMessage(event: MatrixEvent, myId: string | null): TimelineMessage {
  const content = event.getContent()
  const clear = event.getClearContent?.() ?? content
  const body =
    typeof clear?.body === 'string'
      ? clear.body
      : event.isDecryptionFailure?.()
        ? 'Unable to decrypt'
        : event.getType() === EventType.RoomMessageEncrypted
          ? 'Encrypted message'
          : ''
  return {
    id: event.getId() || `${event.getTxnId()}-${event.getTs()}`,
    sender: event.getSender() || 'unknown',
    body,
    ts: event.getTs(),
    encrypted:
      event.getType() === EventType.RoomMessageEncrypted ||
      Boolean(event.getWireContent?.()?.algorithm),
    decrypted: event.getType() === EventType.RoomMessage || Boolean(clear?.body),
    mine: event.getSender() === myId,
    pending: event.status === 'sending' || event.isSending?.() === true,
    failed: event.status === 'not_sent',
  }
}

export async function sendPlainMessage(
  client: MatrixClient,
  roomId: string,
  body: string,
): Promise<void> {
  await client.sendMessage(roomId, {
    msgtype: MsgType.Text,
    body,
  })
}

export async function createEncryptedDirectMessage(
  client: MatrixClient,
  targetUserId: string,
): Promise<string> {
  const invitee = targetUserId.includes(':')
    ? targetUserId
    : `@${localpart(targetUserId)}:${client.getDomain()}`

  const { room_id: roomId } = await client.createRoom({
    preset: Preset.PrivateChat,
    visibility: Visibility.Private,
    invite: [invitee],
    is_direct: true,
    initial_state: [
      {
        type: EventType.RoomEncryption,
        state_key: '',
        content: {
          algorithm: 'm.megolm.v1.aes-sha2',
        },
      },
    ],
  })

  return roomId
}

export async function createEncryptedRoom(
  client: MatrixClient,
  name: string,
): Promise<string> {
  const { room_id: roomId } = await client.createRoom({
    name,
    preset: Preset.PrivateChat,
    visibility: Visibility.Private,
    initial_state: [
      {
        type: EventType.RoomEncryption,
        state_key: '',
        content: {
          algorithm: 'm.megolm.v1.aes-sha2',
        },
      },
    ],
  })
  return roomId
}

export async function acceptInvite(client: MatrixClient, roomId: string): Promise<void> {
  await client.joinRoom(roomId)
}

export function subscribeRoomUpdates(
  client: MatrixClient,
  onChange: () => void,
): () => void {
  const handler = () => onChange()
  client.on(ClientEvent.Sync, handler)
  client.on(RoomEvent.Timeline, handler)
  client.on(RoomEvent.Name, handler)
  client.on(RoomEvent.MyMembership, handler)
  return () => {
    client.removeListener(ClientEvent.Sync, handler)
    client.removeListener(RoomEvent.Timeline, handler)
    client.removeListener(RoomEvent.Name, handler)
    client.removeListener(RoomEvent.MyMembership, handler)
  }
}
