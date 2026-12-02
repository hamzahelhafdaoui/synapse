/**
 * Local E2EE smoke test against a homeserver (default http://127.0.0.1:8008).
 * Usage: node scripts/e2ee-smoke.mjs
 */
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sdk = await import(
  pathToFileURL(path.join(root, 'node_modules/matrix-js-sdk/lib/matrix.js')).href
)

const {
  ClientEvent,
  EventType,
  MsgType,
  Preset,
  SyncState,
  Visibility,
  createClient,
} = sdk

const baseUrl = process.env.HOMESERVER_URL || 'http://127.0.0.1:8008'
const suffix = Date.now().toString(36)

async function register(username, password) {
  const bootstrap = createClient({ baseUrl })
  try {
    await bootstrap.registerRequest({
      username,
      password,
      auth: { type: 'm.login.dummy' },
      initial_device_display_name: 'Seal Smoke',
    })
  } catch {
    // login below
  }
  return bootstrap.loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user: username },
    password,
    initial_device_display_name: 'Seal Smoke',
  })
}

async function startClient(login) {
  const client = createClient({
    baseUrl,
    userId: login.user_id,
    deviceId: login.device_id,
    accessToken: login.access_token,
  })
  await client.initRustCrypto({ useIndexedDB: false })
  await new Promise((resolve, reject) => {
    client.once(ClientEvent.Sync, (state) => {
      if (state === SyncState.Prepared) resolve()
      else if (state === SyncState.Error) reject(new Error('sync error'))
    })
    client.startClient({ initialSyncLimit: 10 }).catch(reject)
  })
  return client
}

function latestBody(client, roomId) {
  const events = client
    .getRoom(roomId)
    .getLiveTimeline()
    .getEvents()
    .filter((e) => {
      const t = e.getType()
      return t === EventType.RoomMessage || t === EventType.RoomMessageEncrypted
    })
  const last = events.at(-1)
  return {
    type: last?.getType() || null,
    body: last?.getClearContent()?.body || last?.getContent()?.body || null,
    failure: last?.isDecryptionFailure?.() ?? false,
  }
}

const alice = await startClient(await register(`alice_${suffix}`, 'alice-pass-123'))
const bob = await startClient(await register(`bob_${suffix}`, 'bob-pass-123'))

const { room_id: roomId } = await alice.createRoom({
  preset: Preset.PrivateChat,
  visibility: Visibility.Private,
  invite: [bob.getUserId()],
  is_direct: true,
  initial_state: [
    {
      type: EventType.RoomEncryption,
      state_key: '',
      content: { algorithm: 'm.megolm.v1.aes-sha2' },
    },
  ],
})

await bob.joinRoom(roomId)
await new Promise((r) => setTimeout(r, 1500))

const encrypted = await alice.getCrypto().isEncryptionEnabledInRoom(roomId)
await alice.sendMessage(roomId, { msgtype: MsgType.Text, body: 'sealed hello from alice' })
await new Promise((r) => setTimeout(r, 2500))
const bobSees = latestBody(bob, roomId)

await bob.sendMessage(roomId, { msgtype: MsgType.Text, body: 'sealed reply from bob' })
await new Promise((r) => setTimeout(r, 2500))
const aliceSees = latestBody(alice, roomId)

await alice.sendTyping(roomId, true, 4000)
await new Promise((r) => setTimeout(r, 800))
const typing = bob.getRoom(roomId).getJoinedMembers().some((m) => m.userId === alice.getUserId() && m.typing)
await alice.sendTyping(roomId, false, 0)

const result = {
  roomId,
  encrypted,
  aliceToBob: bobSees,
  bobToAlice: aliceSees,
  typingObserved: typing,
}
console.log(JSON.stringify(result, null, 2))

alice.stopClient()
bob.stopClient()

const ok =
  encrypted &&
  bobSees.body === 'sealed hello from alice' &&
  aliceSees.body === 'sealed reply from bob' &&
  !bobSees.failure &&
  !aliceSees.failure

process.exit(ok ? 0 : 1)
