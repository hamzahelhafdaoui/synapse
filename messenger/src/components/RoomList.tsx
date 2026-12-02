import type { RoomSummary } from '../matrix/client'

type Props = {
  rooms: RoomSummary[]
  selectedRoomId: string | null
  userId: string | null
  onSelect: (roomId: string) => void
  onNewDm: () => void
  onNewRoom: () => void
  onSignOut: () => void
}

export function RoomList({
  rooms,
  selectedRoomId,
  userId,
  onSelect,
  onNewDm,
  onNewRoom,
  onSignOut,
}: Props) {
  return (
    <aside className="room-rail">
      <header className="rail-header">
        <div>
          <p className="brand-mini">Seal</p>
          <p className="user-chip">{userId}</p>
        </div>
        <button type="button" className="ghost-btn" onClick={onSignOut}>
          Sign out
        </button>
      </header>

      <div className="rail-actions">
        <button type="button" className="secondary-cta" onClick={onNewDm}>
          New encrypted DM
        </button>
        <button type="button" className="secondary-cta" onClick={onNewRoom}>
          New encrypted room
        </button>
      </div>

      <ul className="room-list">
        {rooms.length === 0 ? (
          <li className="empty-rooms">No rooms yet. Start an encrypted conversation.</li>
        ) : (
          rooms.map((room) => (
            <li key={room.roomId}>
              <button
                type="button"
                className={`room-item ${selectedRoomId === room.roomId ? 'selected' : ''}`}
                onClick={() => onSelect(room.roomId)}
              >
                <span className="room-name">
                  {room.name}
                  {room.encrypted ? <span className="lock-dot" title="Encrypted" /> : null}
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
