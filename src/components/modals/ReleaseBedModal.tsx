'use client';

import { useEffect, useState } from 'react';
import type { ReleaseReason, SleepingSlotView } from '@/types/domain';

interface ReleaseBedModalProps {
  zoneName: string;
  slots: SleepingSlotView[];
  loading?: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onConfirm: (reason: ReleaseReason) => void;
}

export function ReleaseBedModal({
  zoneName,
  slots,
  loading = false,
  errorMsg = null,
  onCancel,
  onConfirm,
}: ReleaseBedModalProps) {
  const [reason, setReason] = useState<ReleaseReason>('mistake');
  const isOpen = slots.length > 0;
  const singleSlot = slots.length === 1 ? slots[0] : null;

  useEffect(() => {
    if (slots.length > 0) setReason('mistake');
  }, [slots]);

  return (
    <div
      className={`modal-backdrop${isOpen ? ' open' : ''}`}
      id="releaseBedModal"
    >
      <div className="release-modal">
        <h3 id="releaseModalTitle">
          {singleSlot
            ? `Change ${singleSlot.label} (${zoneName}) to Unoccupied`
            : slots.length > 1
              ? `Change ${slots.length} Beds (${zoneName}) to Unoccupied`
              : 'Change Occupancy to Unoccupied'}
        </h3>
        <p className="sub">
          Select why {slots.length > 1 ? 'these beds are' : 'this bed is'} being
          released so a color-coded corner tag is added.
        </p>

        {singleSlot ? (
          <div className="occ-detail-card" id="releaseBedDetails">
            <strong>Bed:</strong> {singleSlot.label}
            <br />
            <strong>Allocated At:</strong> {singleSlot.allocatedAt || '—'}
          </div>
        ) : slots.length > 1 ? (
          <div className="occ-detail-card" id="releaseBedDetails">
            <strong>Selected Beds ({slots.length}):</strong>{' '}
            {slots.map((s) => s.label).join(', ')}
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
            {loading
              ? 'Releasing...'
              : slots.length > 1
                ? `Mark ${slots.length} Unoccupied & Tag`
                : 'Mark Unoccupied & Tag'}
          </button>
        </div>
      </div>
    </div>
  );
}
