'use client';

import { forwardRef, memo, useMemo } from 'react';
import { BedCard } from './BedCard';
import type { SleepingSlotView, ZoneRecord } from '@/types/domain';

export type BedFilterMode = 'all' | 'available' | 'occupied';

interface BedGridProps {
  zone: ZoneRecord;
  slots: SleepingSlotView[];
  isEditable: boolean;
  filterMode: BedFilterMode;
  searchQuery: string;
  selectedSlotKeys: string[];
  multiReleaseMode: boolean;
  selectedReleaseKeys: string[];
  onFilterChange: (mode: BedFilterMode) => void;
  onSlotClick: (slotKey: string) => void;
  onToggleMultiReleaseMode: () => void;
  onSelectAllOccupied: () => void;
  onClearReleaseSelection: () => void;
  onOpenMultiReleaseModal: () => void;
}

function matchesFilterAndQuery(
  slot: SleepingSlotView,
  filterMode: BedFilterMode,
  query: string
): boolean {
  if (filterMode === 'available' && slot.status !== 'available') return false;
  if (filterMode === 'occupied' && slot.status !== 'occupied') return false;
  if (query) {
    const match =
      (slot.repName || '').toLowerCase().includes(query) ||
      (slot.repId || '').toLowerCase().includes(query) ||
      slot.label.toLowerCase().includes(query);
    if (!match) return false;
  }
  return true;
}

export const BedGrid = memo(
  forwardRef<HTMLDivElement, BedGridProps>(function BedGrid(
    {
      zone,
      slots,
      isEditable,
      filterMode,
      searchQuery,
      selectedSlotKeys,
      multiReleaseMode,
      selectedReleaseKeys,
      onFilterChange,
      onSlotClick,
      onToggleMultiReleaseMode,
      onSelectAllOccupied,
      onClearReleaseSelection,
      onOpenMultiReleaseModal,
    },
    ref
  ) {
    const query = searchQuery.trim().toLowerCase();

    const selectedSet = useMemo(
      () => new Set(selectedSlotKeys),
      [selectedSlotKeys]
    );
    const releaseSelectedSet = useMemo(
      () => new Set(selectedReleaseKeys),
      [selectedReleaseKeys]
    );
    const occupiedCount = useMemo(
      () => slots.filter((s) => s.status === 'occupied').length,
      [slots]
    );

  return (
    <div className="bed-matrix-panel" id="bedMatrixPanel" ref={ref}>
      <div className="filter-bar">
        <div className="filters-group">
          <button
            type="button"
            className={`filter-btn${filterMode === 'all' ? ' active' : ''}`}
            id="filterBtnAll"
            onClick={() => onFilterChange('all')}
          >
            All Beds
          </button>
          <button
            type="button"
            className={`filter-btn${filterMode === 'available' ? ' active' : ''}`}
            id="filterBtnAvail"
            onClick={() => onFilterChange('available')}
          >
            Available
          </button>
          <button
            type="button"
            className={`filter-btn${filterMode === 'occupied' ? ' active' : ''}`}
            id="filterBtnOcc"
            onClick={() => onFilterChange('occupied')}
          >
            Occupied
          </button>
          {isEditable ? (
            <button
              type="button"
              className={`filter-btn multi-release-toggle-btn${
                multiReleaseMode ? ' active' : ''
              }`}
              id="multiReleaseToggleBtn"
              onClick={onToggleMultiReleaseMode}
            >
              {multiReleaseMode ? '✓ Multi-Release On' : 'Select Multiple to Release'}
            </button>
          ) : null}
        </div>
        <div className="tag-legend">
          <span className="legend-item">
            <span className="legend-dot avail-dot"></span>Available (Green)
          </span>
          <span className="legend-item">
            <span className="legend-dot occ-dot"></span>Occupied (Red)
          </span>
          <span className="legend-item">
            <span className="legend-dot mistake"></span>Extra / Mistake
          </span>
          <span className="legend-item">
            <span className="legend-dot user-req"></span>User Requested
          </span>
        </div>
      </div>

      {isEditable && multiReleaseMode ? (
        <div className="multi-release-bar" id="multiReleaseBar">
          <div className="multi-release-info">
            <strong>
              {`Release Selection: ${selectedReleaseKeys.length} ${
                selectedReleaseKeys.length === 1 ? 'Bed' : 'Beds'
              }`}
            </strong>
            <span>
              {occupiedCount === 0
                ? ' • No occupied beds in this zone'
                : ' • Tap occupied (red) beds to mark for deallocation / mistake'}
            </span>
          </div>
          <div className="multi-release-actions">
            {occupiedCount > 0 ? (
              <button
                type="button"
                className="back-link-btn"
                onClick={onSelectAllOccupied}
              >
                {`Select All Occupied (${occupiedCount})`}
              </button>
            ) : null}
            {selectedReleaseKeys.length > 0 ? (
              <>
                <button
                  type="button"
                  className="back-link-btn"
                  onClick={onClearReleaseSelection}
                >
                  Clear
                </button>
                <button
                  type="button"
                  className="btn-release-confirm"
                  id="openMultiReleaseModalBtn"
                  onClick={onOpenMultiReleaseModal}
                >
                  {`Release / Tag ${selectedReleaseKeys.length} ${
                    selectedReleaseKeys.length === 1 ? 'Bed' : 'Beds'
                  } →`}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <div id="bedGrid" key={zone.id}>
        {slots.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>
            No sleeping slots configured in this zone.
          </div>
        ) : (
          <div className="grid-container">
            {slots
              .filter((s) => matchesFilterAndQuery(s, filterMode, query))
              .map((slot) => (
                <BedCard
                  key={slot.slotKey}
                  slot={slot}
                  isEditable={isEditable}
                  isSelected={selectedSet.has(slot.slotKey)}
                  isReleaseSelected={releaseSelectedSet.has(slot.slotKey)}
                  onSlotClick={onSlotClick}
                />
              ))}
          </div>
        )}
      </div>
    </div>
  );
  })
);
