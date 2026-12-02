type Props = {
  recoveryKey: string
  onDismiss: () => void
}

export function RecoveryBanner({ recoveryKey, onDismiss }: Props) {
  return (
    <div className="recovery-banner" role="status">
      <div>
        <strong>Save your recovery key</strong>
        <p>
          Seal created a secret-storage recovery key for this device. Store it somewhere safe — you
          need it to restore encrypted history on a new device.
        </p>
        <code className="recovery-key">{recoveryKey}</code>
      </div>
      <button type="button" className="ghost-btn" onClick={onDismiss}>
        I saved it
      </button>
    </div>
  )
}
