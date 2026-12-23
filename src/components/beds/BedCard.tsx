'use client';

import { memo } from 'react';
import type { SleepingSlotView } from '@/types/domain';

interface BedCardProps {
  slot: SleepingSlotView;
  isEditable: boolean;
  isSelected: boolean;
  isReleaseSelected?: boolean;
  onSlotClick: (slotKey: string) => void;
}

export const BedCard = memo(function BedCard({
  slot,
  isEditable,
  isSelected,
  isReleaseSelected = false,
  onSlotClick,
}: BedCardProps) {
  let cls = `bed-card ${slot.status}`;
  if (!isEditable) cls += ' readonly-card';
  if (isSelected) cls = 'bed-card selected';
  if (isReleaseSelected) cls = 'bed-card release-selected';

  const hoverText =
    slot.changeTag === 'mistake'
      ? 'Changed to unoccupied: Accidentally allocated extra / volunteer mistake'
      : slot.changeTag === 'user-request'
        ? 'Changed to unoccupied: Requested to change by the user'
        : slot.status === 'occupied'
          ? slot.repName
            ? `${slot.label} — Occupied by ${slot.repName}`
            : `${slot.label} — Occupied`
          : `${slot.label} — Available`;

  const statusText = isReleaseSelected
    ? 'Release'
    : isSelected
      ? 'Selected'
      : slot.status;

  return (
    <div className={cls} title={hoverText} onClick={() => onSlotClick(slot.slotKey)}>
      {slot.status === 'available' && slot.changeTag ? (
        <span
          className={`bed-changed-corner-tag ${slot.changeTag}`}
          title={hoverText}
        />
      ) : null}
      <div className="bed-number">{slot.shortNum}</div>
      <div className="bed-status">{statusText}</div>
    </div>
  );
});
