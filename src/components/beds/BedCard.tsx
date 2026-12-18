'use client';

import { memo } from 'react';
import type { SleepingSlotView } from '@/types/domain';

interface BedCardProps {
  slot: SleepingSlotView;
  isEditable: boolean;
  isSelected: boolean;
  onSlotClick: (slotKey: string) => void;
}

export const BedCard = memo(function BedCard({
  slot,
  isEditable,
  isSelected,
  onSlotClick,
}: BedCardProps) {
  let cls = `bed-card ${slot.status}`;
  if (!isEditable) cls += ' readonly-card';
  if (isSelected) cls = 'bed-card selected';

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

  const tierLabel =
    slot.tier === 'lower'
      ? `L${slot.bunkIndex}`
      : slot.tier === 'upper'
        ? `U${slot.bunkIndex}`
        : slot.tier === 'floor'
          ? 'Floor'
          : '';

  const numDisplay =
    slot.tier === 'lower' || slot.tier === 'upper'
      ? String(slot.bunkIndex ?? '')
      : slot.shortNum;

  const statusText = isSelected ? 'Selected' : slot.status;

  return (
    <div className={cls} title={hoverText} onClick={() => onSlotClick(slot.slotKey)}>
      {slot.status === 'available' && slot.changeTag ? (
        <span
          className={`bed-changed-corner-tag ${slot.changeTag}`}
          title={hoverText}
        />
      ) : null}
      {tierLabel ? <div className="bunk-tier-tag">{tierLabel}</div> : null}
      <div className="bed-number">{numDisplay}</div>
      <div className="bed-status">{statusText}</div>
    </div>
  );
});
