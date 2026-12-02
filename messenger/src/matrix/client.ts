import {
  ClientEvent,
  EventType,
  MatrixClient,
  MatrixEvent,
  MsgType,
  Preset,
  ReceiptType,
  RoomEvent,
  RoomMemberEvent,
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
  recoveryKey?: string
  displayName?: string
}

export type RoomSummary = {
  roomId: string
  name: string
  encrypted: boolean
  lastMessage: string
  lastTs: number
  unread: number
  membership: string
  memberCount: number
}

export type TimelineMessage = {
  id: string
  eventId: string | null
  sender: string
  senderName: string
  body: string
  ts: number
  encrypted: boolean
  decrypted: boolean
  mine: boolean
  pending: boolean
  failed: boolean
  redacted: boolean
}

export type DeviceCryptoStatus = {
  deviceId: string | null
  crossSigningReady: boolean
  secretStorageReady: boolean
  keyBackupEnabled: boolean
  deviceCount: number
}

export type SyncStatus = 'stopped' | 'prepared' | 'syncing' | 'catchup' | 'error' | 'reconnecting'

let activeClient: MatrixClient | null = null

export function resolveHomeserverUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '')
  if (!trimmed) return 'http://localhost:8008'
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function localpart(userId: string): string {
  return userId.startsWith('@') ? userId.slice(1).split(':')[0] : userId
}

function displayNameFor(client: MatrixClient, userId: string): string {
  const roomMemberName = client
    .getRooms()
    .map((room) => room.getMember(userId)?.name)
    .find(Boolean)
  return roomMemberName || localpart(userId)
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
      await crypto
        .bootstrapCrossSigning({
          authUploadDeviceSigningKeys: async (makeRequest) => makeRequest({}),
        })
        .catch(() => {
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
    client.startClient({ initialSyncLimit: 40 }).catch(reject)
  })

  return { client, recoveryKey }
}

export async function authenticate(input: AuthInput): Promise<{
  client: MatrixClient
  recoveryKey: string | null
}> {
  const baseUrl = resolveHomeserverUrl(input.baseUrl)
  if (input.recoveryKey?.trim()) {
    saveRecoveryKey(input.recoveryKey.trim())
  }

  const bootstrap = createClient({ baseUrl })

  if (input.mode === 'register') {
    try {
      await bootstrap.registerRequest({
        username: input.username,
        password: input.password,
        auth: { type: 'm.login.dummy' },
        initial_device_display_name: input.displayName?.trim() || 'Seal Web',
      })
    } catch (error) {
      const status = (error as { httpStatus?: number }).httpStatus
      if (status !== 400 && status !== 401) throw error
    }
  }

  const login = await bootstrap.loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: input.username },
    password: input.password,
    initial_device_display_name: input.displayName?.trim() || 'Seal Web',
  })

  const session: StoredSession = {
    baseUrl,
    userId: login.user_id,
    deviceId: login.device_id!,
    accessToken: login.access_token,
  }
  saveSession(session)

  const client = createClient(buildClientOpts(session, input.password))
  const started = await startPreparedClient(client, input.password)

  if (input.displayName?.trim()) {
    try {
      await started.client.setDisplayName(input.displayName.trim())
    } catch {
      // Non-fatal: messaging still works with the Matrix ID.
    }
  }

  return started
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

function isMessageLike(event: MatrixEvent): boolean {
  const type = event.getType()
  return type === EventType.RoomMessage || type === EventType.RoomMessageEncrypted
}

function previewForEvent(event: MatrixEvent | undefined, fallback: string): string {
  if (!event) return fallback
  if (event.isRedacted()) return 'Message removed'
  const content = event.getClearContent?.() ?? event.getContent()
  if (typeof content.body === 'string' && content.body) return content.body
  if (event.isDecryptionFailure?.() || event.getType() === EventType.RoomMessageEncrypted) {
    return 'Encrypted message'
  }
  return fallback
}

export function listRoomSummaries(client: MatrixClient): RoomSummary[] {
  return client
    .getRooms()
    .filter((room) => room.getMyMembership() === 'join' || room.getMyMembership() === 'invite')
    .map((room) => {
      const timeline = room.getLiveTimeline().getEvents()
      let pending: MatrixEvent[] = []
      try {
        pending = room.getPendingEvents()
      } catch {
        pending = []
      }
      const last = [...timeline, ...pending].reverse().find(isMessageLike)
      const fallback =
        room.getMyMembership() === 'invite' ? 'Invite pending' : 'No messages yet'
      return {
        roomId: room.roomId,
        name: room.name || room.roomId,
        encrypted: false,
        lastMessage: previewForEvent(last, fallback),
        lastTs: last?.getTs() || room.getLastActiveTimestamp() || 0,
        unread: room.getUnreadNotificationCount() || 0,
        membership: room.getMyMembership() || 'join',
        memberCount: room.getJoinedMemberCount(),
      }
    })
    .sort((a, b) => b.lastTs - a.lastTs || a.name.localeCompare(b.name))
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
    .map((event) => eventToMessage(client, event, myId))
}

function eventToMessage(
  client: MatrixClient,
  event: MatrixEvent,
  myId: string | null,
): TimelineMessage {
  const content = event.getContent()
  const clear = event.getClearContent?.() ?? content
  const sender = event.getSender() || 'unknown'
  const redacted = event.isRedacted()
  const body = redacted
    ? 'Message removed'
    : typeof clear?.body === 'string'
      ? clear.body
      : event.isDecryptionFailure?.()
        ? 'Unable to decrypt'
        : event.getType() === EventType.RoomMessageEncrypted
          ? 'Encrypted message'
          : ''
  return {
    id: event.getId() || `${event.getTxnId()}-${event.getTs()}`,
    eventId: event.getId() || null,
    sender,
    senderName: displayNameFor(client, sender),
    body,
    ts: event.getTs(),
    encrypted:
      event.getType() === EventType.RoomMessageEncrypted ||
      Boolean(event.getWireContent?.()?.algorithm),
    decrypted: event.getType() === EventType.RoomMessage || Boolean(clear?.body),
    mine: sender === myId,
    pending: event.status === 'sending' || event.isSending?.() === true,
    failed: event.status === 'not_sent',
    redacted,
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

export async function redactMessage(
  client: MatrixClient,
  roomId: string,
  eventId: string,
): Promise<void> {
  await client.redactEvent(roomId, eventId)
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

export async function joinRoomById(client: MatrixClient, roomIdOrAlias: string): Promise<string> {
  const room = await client.joinRoom(roomIdOrAlias.trim())
  return room.roomId
}

export async function leaveRoom(client: MatrixClient, roomId: string): Promise<void> {
  await client.leave(roomId)
}

export async function inviteUser(
  client: MatrixClient,
  roomId: string,
  userId: string,
): Promise<void> {
  const invitee = userId.includes(':') ? userId : `@${localpart(userId)}:${client.getDomain()}`
  await client.invite(roomId, invitee)
}

export async function sendTyping(
  client: MatrixClient,
  roomId: string,
  typing: boolean,
): Promise<void> {
  await client.sendTyping(roomId, typing, typing ? 8000 : 0)
}

export function getTypingUsers(client: MatrixClient, roomId: string): string[] {
  const room = client.getRoom(roomId)
  if (!room) return []
  const myId = client.getUserId()
  return room
    .getJoinedMembers()
    .filter((member) => member.typing && member.userId !== myId)
    .map((member) => member.name || localpart(member.userId))
}

export async function markRoomRead(client: MatrixClient, roomId: string): Promise<void> {
  const room = client.getRoom(roomId)
  if (!room) return
  const events = room.getLiveTimeline().getEvents()
  const last = [...events].reverse().find((event) => event.getId())
  if (!last?.getId()) return
  await client.sendReadReceipt(last, ReceiptType.Read)
}

export function getRoomMembers(client: MatrixClient, roomId: string): string[] {
  const room = client.getRoom(roomId)
  if (!room) return []
  return room.getJoinedMembers().map((member) => member.name || member.userId)
}

export async function getDeviceCryptoStatus(client: MatrixClient): Promise<DeviceCryptoStatus> {
  const crypto = client.getCrypto()
  const userId = client.getUserId()
  let crossSigningReady = false
  let secretStorageReady = false
  let keyBackupEnabled = false
  let deviceCount = 1

  if (crypto) {
    try {
      const status = await crypto.getCrossSigningStatus()
      crossSigningReady = Boolean(status.privateKeysInSecretStorage || status.publicKeysOnDevice)
    } catch {
      crossSigningReady = false
    }
    try {
      secretStorageReady = await crypto.isSecretStorageReady()
    } catch {
      secretStorageReady = Boolean(loadRecoveryKey())
    }
    try {
      keyBackupEnabled = (await crypto.checkKeyBackupAndEnable()) !== null
    } catch {
      keyBackupEnabled = false
    }
    if (userId) {
      try {
        const devices = await crypto.getUserDeviceInfo([userId])
        deviceCount = devices.get(userId)?.size || 1
      } catch {
        deviceCount = 1
      }
    }
  }

  return {
    deviceId: client.getDeviceId(),
    crossSigningReady,
    secretStorageReady,
    keyBackupEnabled,
    deviceCount,
  }
}

export function mapSyncState(state: SyncState | null): SyncStatus {
  switch (state) {
    case SyncState.Prepared:
      return 'prepared'
    case SyncState.Syncing:
      return 'syncing'
    case SyncState.Catchup:
      return 'catchup'
    case SyncState.Error:
      return 'error'
    case SyncState.Reconnecting:
      return 'reconnecting'
    case SyncState.Stopped:
    default:
      return 'stopped'
  }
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
  client.on(RoomEvent.Receipt, handler)
  client.on(RoomEvent.LocalEchoUpdated, handler)
  client.on(RoomMemberEvent.Typing, handler)
  return () => {
    client.removeListener(ClientEvent.Sync, handler)
    client.removeListener(RoomEvent.Timeline, handler)
    client.removeListener(RoomEvent.Name, handler)
    client.removeListener(RoomEvent.MyMembership, handler)
    client.removeListener(RoomEvent.Receipt, handler)
    client.removeListener(RoomEvent.LocalEchoUpdated, handler)
    client.removeListener(RoomMemberEvent.Typing, handler)
  }
}

export function subscribeSyncStatus(
  client: MatrixClient,
  onChange: (status: SyncStatus) => void,
): () => void {
  const handler = (state: SyncState) => onChange(mapSyncState(state))
  client.on(ClientEvent.Sync, handler)
  onChange(mapSyncState(client.getSyncState()))
  return () => client.removeListener(ClientEvent.Sync, handler)
}
