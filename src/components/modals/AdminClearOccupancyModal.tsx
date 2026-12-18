'use client';

interface AdminClearOccupancyModalProps {
  open: boolean;
  title: string;
  description: string;
  summaryLines: Array<{ label: string; value: string }>;
  confirmLabel: string;
  loading?: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function AdminClearOccupancyModal({
  open,
  title,
  description,
  summaryLines,
  confirmLabel,
  loading = false,
  errorMsg = null,
  onCancel,
  onConfirm,
}: AdminClearOccupancyModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop open" id="adminClearOccupancyModal">
      <div className="release-modal">
        <h3>{title}</h3>
        <p className="sub">{description}</p>

        <div className="occ-detail-card">
          {summaryLines.map((line, idx) => (
            <div key={`${line.label}-${idx}`}>
              <strong>{line.label}:</strong> {line.value}
            </div>
          ))}
        </div>

        <div className="admin-clear-note">
          All affected beds will immediately become <strong>Available (Green)</strong>{' '}
          across all Volunteer Desks and the 2D Map.
        </div>

        {errorMsg ? <div className="error-inline-box">{errorMsg}</div> : null}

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
            disabled={loading}
            onClick={onConfirm}
          >
            {loading ? 'Deleting...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
