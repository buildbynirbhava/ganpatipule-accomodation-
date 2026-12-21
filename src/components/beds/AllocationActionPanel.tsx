'use client';

import type { RefObject } from 'react';
import { getDeskObj } from '@/features/desks/constants';
import { getSlotDisplayLabel } from '@/features/accommodation/slots';
import type { DeskId, SleepingSlotView, ZoneRecord } from '@/types/domain';

interface AllocationActionPanelProps {
  activeDeskId: DeskId;
  zone: ZoneRecord;
  zoneSlots: SleepingSlotView[];
  freeCount: number;
  isEditable: boolean;
  selectedSlotKeys: string[];
  groupSize: number;
  submitting: boolean;
  confirmedCta: boolean;
  errorMsg: string | null;
  isMobileSheetOpen: boolean;
  onCloseMobileSheet: () => void;
  groupInputRef: RefObject<HTMLInputElement | null>;
  confirmBtnRef: RefObject<HTMLButtonElement | null>;
  onGroupSizeChange: (val: number) => void;
  onAutoSelect: () => void;
  onConfirmAllocation: () => void;
}

export function AllocationActionPanel({
  activeDeskId,
  zone,
  zoneSlots,
  freeCount,
  isEditable,
  selectedSlotKeys,
  groupSize,
  submitting,
  confirmedCta,
  errorMsg,
  isMobileSheetOpen,
  onCloseMobileSheet,
  groupInputRef,
  confirmBtnRef,
  onGroupSizeChange,
  onAutoSelect,
  onConfirmAllocation,
}: AllocationActionPanelProps) {
  const activeDesk = getDeskObj(activeDeskId);
  const zoneDesk = getDeskObj(zone.deskId);

  const selectedLabels =
    selectedSlotKeys.length === 0
      ? 'None'
      : selectedSlotKeys
          .map((k) => getSlotDisplayLabel(zone, zoneSlots, k))
          .join(', ');

  const buttonText = !isEditable
    ? `Non-Editable (${zoneDesk.label})`
    : confirmedCta
      ? '✓ Bed Allocation Confirmed!'
      : submitting
        ? 'Confirming Allocation...'
        : 'Confirm Group Allocation';

  return (
    <>
      <div
        className={`mobile-sheet-backdrop${isMobileSheetOpen ? ' open' : ''}`}
        onClick={onCloseMobileSheet}
        aria-hidden={!isMobileSheetOpen}
      />
      <div
        className={`action-panel${isEditable ? '' : ' locked'}${
          isMobileSheetOpen ? ' mobile-sheet-open' : ''
        }`}
        id="volActionPanel"
      >
        <div>
          <div className="mobile-sheet-handle" />
          <div className="mobile-sheet-header">
            <span className="mobile-sheet-title">Group Walk-In Allocation</span>
            <button
              type="button"
              className="mobile-sheet-close"
              onClick={onCloseMobileSheet}
            >
              ✕ Close
            </button>
          </div>

          <h3 className="panel-section-title" id="volPanelTitle">
            {isEditable ? 'Group Walk-In Allocation' : 'Non-Editable Section'}
          </h3>
          <div
            className={`selection-info-box${isEditable ? '' : ' locked-box'}`}
            id="volSelectionBox"
          >
            <p>
              Active Desk:{' '}
              <span id="volActiveDeskSpan">{activeDesk.shortBadge}</span>
            </p>
            <p>
              Selected Beds: <span id="volSelectedBedsSpan">{selectedLabels}</span>
            </p>
            <p>
              Zone: <span id="volZoneSpan">{zone.name}</span>
            </p>
          </div>

          <div className="group-auto-box">
            <label className="group-auto-label" htmlFor="groupSizeInput">
              People in group (Enter auto-selects)
            </label>
            <div className="group-stepper-row">
              <div className="stepper-control">
                <button
                  type="button"
                  className="stepper-btn"
                  id="stepMinusBtn"
                  disabled={!isEditable}
                  onClick={() => onGroupSizeChange(Math.max(1, groupSize - 1))}
                >
                  −
                </button>
                <input
                  ref={groupInputRef}
                  type="number"
                  className="stepper-input"
                  id="groupSizeInput"
                  value={groupSize}
                  min={1}
                  max={500}
                  disabled={!isEditable}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    onGroupSizeChange(Number.isNaN(v) || v < 1 ? 1 : v);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onAutoSelect();
                      if (confirmBtnRef.current && !confirmBtnRef.current.disabled) {
                        setTimeout(() => confirmBtnRef.current?.focus(), 0);
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  className="stepper-btn"
                  id="stepPlusBtn"
                  disabled={!isEditable}
                  onClick={() => onGroupSizeChange(groupSize + 1)}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                className="auto-select-btn"
                id="autoSelectBtn"
                disabled={!isEditable}
                onClick={onAutoSelect}
              >
                {`Auto-select ${groupSize} ${groupSize === 1 ? 'bed' : 'beds'}`}
              </button>
            </div>
            <div className="group-avail-hint" id="groupAvailHint">
              {`${freeCount} free in ${zone.name}`}
            </div>
          </div>

          {errorMsg ? <div className="error-inline-box">{errorMsg}</div> : null}
        </div>

        <button
          ref={confirmBtnRef}
          type="button"
          className={`primary-btn${confirmedCta ? ' confirmed-state' : ''}`}
          id="volAllocateBtn"
          disabled={!isEditable || submitting}
          onClick={onConfirmAllocation}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onConfirmAllocation();
            }
          }}
        >
          {buttonText}
        </button>
      </div>
    </>
  );
}
