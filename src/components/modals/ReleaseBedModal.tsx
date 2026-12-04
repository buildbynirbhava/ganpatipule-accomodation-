'use client';

import { useEffect, useState } from 'react';
import type { ReleaseReason, SleepingSlotView } from '@/types/domain';

interface ReleaseBedModalProps {
  zoneName: string;
  slot: SleepingSlotView | null;
  loading?: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onConfirm: (reason: ReleaseReason) => void;
}

export function ReleaseBedModal({
  zoneName,
  slot,
  loading = false,
  errorMsg = null,
  onCancel,
  onConfirm,
}: ReleaseBedModalProps) {
  const [reason, setReason] = useState<ReleaseReason>('mistake');

  useEffect(() => {
    if (slot) setReason('mistake');
  }, [slot]);

  return (
    <div
      className={`modal-backdrop${slot ? ' open' : ''}`}
      id="releaseBedModal"
    >
      <div className="release-modal">
        <h3 id="releaseModalTitle">
          {slot
            ? `Change ${slot.label} (${zoneName}) to Unoccupied`
            : 'Change Occupancy to Unoccupied'}
        </h3>
        <p className="sub">
          Select why this bed is being released so a color-coded corner tag is
          added.
        </p>

        {slot ? (
          <div className="occ-detail-card" id="releaseBedDetails">
            <strong>Bed:</strong> {slot.label}
            <br />
            <strong>Representative:</strong> {slot.repName} ({slot.repId})
            <br />
            <strong>Category:</strong> {slot.tag}
            <br />
            <strong>Allocated At:</strong> {slot.allocatedAt || '—'}
          </div>
        ) : (
          <div className="occ-detail-card" id="releaseBedDetails" />
        )}

        <label className="reason-option">
          <input
            type="radio"
            name="releaseReason"
            value="mistake"
            checked={reason === 'mistake'}
            onChange={() => setReason('mistake')}
          />
          <span className="reason-swatch mistake"></span>
          <div>
            <div className="reason-title">
              Accidentally allocated extra / volunteer mistake
            </div>
            <div className="reason-desc">
              Amber corner tag — e.g., allocated extra beds by mistake.
            </div>
          </div>
        </label>

        <label className="reason-option">
          <input
            type="radio"
            name="releaseReason"
            value="user-request"
            checked={reason === 'user-request'}
            onChange={() => setReason('user-request')}
          />
          <span className="reason-swatch user-request"></span>
          <div>
            <div className="reason-title">Requested to change by the user</div>
            <div className="reason-desc">
              Purple corner tag — e.g., guest requested bed reduction or change.
            </div>
          </div>
        </label>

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
            onClick={() => onConfirm(reason)}
          >
            {loading ? 'Releasing...' : 'Mark Unoccupied & Tag'}
          </button>
        </div>
      </div>
    </div>
  );
}
