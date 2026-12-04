'use client';

interface DeskTakeoverModalProps {
  open: boolean;
  deskLabel: string;
  activeDeviceName: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeskTakeoverModal({
  open,
  deskLabel,
  activeDeviceName,
  loading = false,
  onCancel,
  onConfirm,
}: DeskTakeoverModalProps) {
  return (
    <div
      className={`modal-backdrop${open ? ' open' : ''}`}
      id="deskTakeoverModal"
    >
      <div className="release-modal">
        <h3>Desk Already Active on Another Device</h3>
        <p className="sub" id="deskTakeoverWarningText">
          {`The "${deskLabel}" desk is already active on another device (${activeDeviceName}). Are you sure you want to enter this desk? If you enter this desk, it will log out from the other device.`}
        </p>
        <div className="occ-detail-card" id="deskTakeoverDetails">
          <strong>Target Desk:</strong> {deskLabel}
          <br />
          <strong>Currently Active On:</strong> {activeDeviceName}
          <br />
          <strong>Effect:</strong> Entering here logs out {activeDeviceName} and
          notifies the operator on that screen.
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn-cancel"
            disabled={loading}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-release-confirm"
            style={{ background: '#2563eb' }}
            disabled={loading}
            onClick={onConfirm}
          >
            {loading ? 'Entering...' : 'Enter Desk & Log Out Other Device'}
          </button>
        </div>
      </div>
    </div>
  );
}
