import { useMemo, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { ChatView } from './components/ChatView'
import { NewChatModal, type ModalMode } from './components/NewChatModal'
import { RecoveryBanner } from './components/RecoveryBanner'
import { RoomList } from './components/RoomList'
import { useMatrix } from './hooks/useMatrix'
import {
  createEncryptedDirectMessage,
  createEncryptedRoom,
  joinRoomById,
} from './matrix/client'

export default function App() {
  const {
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
    clearRecoveryKeyBanner,
  } = useMatrix()

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null)
  const [modal, setModal] = useState<ModalMode | null>(null)
  const [modalBusy, setModalBusy] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const selectedEncrypted = useMemo(
    () => rooms.find((room) => room.roomId === selectedRoomId)?.encrypted ?? false,
    [rooms, selectedRoomId],
  )

  if (status === 'booting') {
    return (
      <div className="boot-screen">
        <p className="brand">Seal</p>
        <p>Opening your sealed session…</p>
      </div>
    )
  }

  if (status !== 'ready' || !client) {
    return <AuthScreen busy={busy} error={error} onSubmit={signIn} />
  }

  async function handleModalSubmit(value: string) {
    if (!client || !modal) return
    setModalBusy(true)
    setModalError(null)
    try {
      let roomId = ''
      if (modal === 'dm') roomId = await createEncryptedDirectMessage(client, value)
      else if (modal === 'room') roomId = await createEncryptedRoom(client, value)
      else roomId = await joinRoomById(client, value)
      setSelectedRoomId(roomId)
      setModal(null)
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not complete that action')
    } finally {
      setModalBusy(false)
    }
  }

  return (
    <div className="app-shell">
      {recoveryKey ? (
        <RecoveryBanner recoveryKey={recoveryKey} onDismiss={clearRecoveryKeyBanner} />
      ) : null}
      <div className="app-layout">
        <RoomList
          rooms={rooms}
          selectedRoomId={selectedRoomId}
          userId={client.getUserId()}
          syncStatus={syncStatus}
          cryptoStatus={cryptoStatus}
          onSelect={setSelectedRoomId}
          onNewDm={() => {
            setModalError(null)
            setModal('dm')
          }}
          onNewRoom={() => {
            setModalError(null)
            setModal('room')
          }}
          onJoinRoom={() => {
            setModalError(null)
            setModal('join')
          }}
          onSignOut={() => void signOut()}
        />
        <ChatView
          client={client}
          roomId={selectedRoomId}
          encrypted={selectedEncrypted}
          onLeftRoom={(roomId) => {
            if (selectedRoomId === roomId) setSelectedRoomId(null)
          }}
        />
      </div>

      {modal ? (
        <NewChatModal
          mode={modal}
          busy={modalBusy}
          error={modalError}
          onClose={() => setModal(null)}
          onSubmit={handleModalSubmit}
        />
      ) : null}
    </div>
  )
}
