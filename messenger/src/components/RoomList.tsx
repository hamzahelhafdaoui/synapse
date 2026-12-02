import { useMemo, useState } from 'react'
import type { DeviceCryptoStatus, RoomSummary, SyncStatus } from '../matrix/client'

type Props = {
  rooms: RoomSummary[]
  selectedRoomId: string | null
  userId: string | null
  syncStatus: SyncStatus
  cryptoStatus: DeviceCryptoStatus | null
  onSelect: (roomId: string) => void
  onNewDm: () => void
  onNewRoom: () => void
  onJoinRoom: () => void
  onSignOut: () => void
}

function syncLabel(status: SyncStatus): string {
  switch (status) {
    case 'syncing':
    case 'prepared':
      return 'Live'
    case 'catchup':
      return 'Catching up'
    case 'reconnecting':
      return 'Reconnecting'
    case 'error':
      return 'Sync error'
    default:
      return 'Offline'
  }
}

export function RoomList({
  rooms,
  selectedRoomId,
  userId,
  syncStatus,
  cryptoStatus,
  onSelect,
  onNewDm,
  onNewRoom,
  onJoinRoom,
  onSignOut,
}: Props) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return rooms
    return rooms.filter(
      (room) =>
        room.name.toLowerCase().includes(needle) ||
        room.lastMessage.toLowerCase().includes(needle) ||
        room.roomId.toLowerCase().includes(needle),
    )
  }, [rooms, query])

  return (
    <aside className="room-rail">
      <header className="rail-header">
        <div>
          <p className="brand-mini">Seal</p>
          <p className="user-chip">{userId}</p>
          <p className={`sync-chip sync-${syncStatus}`}>{syncLabel(syncStatus)}</p>
        </div>
        <button type="button" className="ghost-btn" onClick={onSignOut}>
          Sign out
        </button>
      </header>

      {cryptoStatus ? (
        <div className="crypto-strip" aria-label="Encryption status">
          <span className={cryptoStatus.crossSigningReady ? 'ok' : 'warn'}>
            Cross-signing {cryptoStatus.crossSigningReady ? 'ready' : 'pending'}
          </span>
          <span className={cryptoStatus.keyBackupEnabled ? 'ok' : 'warn'}>
            Backup {cryptoStatus.keyBackupEnabled ? 'on' : 'off'}
          </span>
          <span>{cryptoStatus.deviceCount} device{cryptoStatus.deviceCount === 1 ? '' : 's'}</span>
        </div>
      ) : null}

      <div className="rail-actions">
        <button type="button" className="secondary-cta" onClick={onNewDm}>
          New encrypted DM
        </button>
        <button type="button" className="secondary-cta" onClick={onNewRoom}>
          New encrypted room
        </button>
        <button type="button" className="ghost-btn" onClick={onJoinRoom}>
          Join room ID
        </button>
      </div>

      <div className="room-search">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search rooms"
          aria-label="Search rooms"
        />
      </div>

      <ul className="room-list">
        {filtered.length === 0 ? (
          <li className="empty-rooms">
            {rooms.length === 0
              ? 'No rooms yet. Start an encrypted conversation.'
              : 'No rooms match that search.'}
          </li>
        ) : (
          filtered.map((room) => (
            <li key={room.roomId}>
              <button
                type="button"
                className={`room-item ${selectedRoomId === room.roomId ? 'selected' : ''}`}
                onClick={() => onSelect(room.roomId)}
              >
                <span className="room-name">
                  {room.name}
                  {room.encrypted ? <span className="lock-dot" title="Encrypted" /> : null}
                  {room.membership === 'invite' ? <span className="invite-pill">invite</span> : null}
                  {room.unread > 0 ? <span className="unread-pill">{room.unread}</span> : null}
                </span>
                <span className="room-preview">{room.lastMessage}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </aside>
  )
}
