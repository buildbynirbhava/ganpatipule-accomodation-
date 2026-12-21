'use client';

import { useEffect, useRef } from 'react';

export interface AllocationSuccessSummary {
  zoneName: string;
  repName?: string;
  repId?: string;
  tag?: string;
  bedLabels: string[];
  timestamp: string;
}

interface AllocationSuccessModalProps {
  summary: AllocationSuccessSummary | null;
  onClose: () => void;
}

export function AllocationSuccessModal({
  summary,
  onClose,
}: AllocationSuccessModalProps) {
  const doneBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!summary) return;
    const timer = setTimeout(() => {
      doneBtnRef.current?.focus();
    }, 20);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [summary, onClose]);

  return (
    <div
      className={`modal-backdrop${summary ? ' open' : ''}`}
      id="allocationSuccessModal"
    >
      <div className="release-modal alloc-success-modal">
        <div className="alloc-success-badge">✓ Allocation Saved</div>
        <h3 style={{ color: '#065f46' }}>Bed Allocation Confirmed</h3>
        <p className="sub" style={{ marginBottom: '6px' }}>
          The selected beds have been marked occupied and synced with the live
          seminar record. Press Enter or click Done to continue allocating.
        </p>
        {summary ? (
          <div className="alloc-success-card" id="allocationSuccessDetails">
            {summary.repName ? (
              <>
                <strong>Representative:</strong> {summary.repName}
                {summary.repId ? ` (${summary.repId})` : ''}
                <br />
              </>
            ) : null}
            <strong>Zone:</strong> {summary.zoneName}
            <br />
            {summary.tag ? (
              <>
                <strong>Category:</strong> {summary.tag}
                <br />
              </>
            ) : null}
            <strong>Beds Confirmed ({summary.bedLabels.length}):</strong>{' '}
            {summary.bedLabels.join(', ')}
            <br />
            <strong>Time:</strong> {summary.timestamp}
          </div>
        ) : (
          <div className="alloc-success-card" id="allocationSuccessDetails" />
        )}
        <div className="modal-actions" style={{ marginTop: '10px' }}>
          <button
            ref={doneBtnRef}
            type="button"
            className="btn-green-done"
            id="allocDoneBtn"
            onClick={onClose}
          >
            Done (Enter)
          </button>
        </div>
      </div>
    </div>
  );
}
