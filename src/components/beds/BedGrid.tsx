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
  onFilterChange: (mode: BedFilterMode) => void;
  onSlotClick: (slotKey: string) => void;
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
      onFilterChange,
      onSlotClick,
    },
    ref
  ) {
    const query = searchQuery.trim().toLowerCase();

    const selectedSet = useMemo(
      () => new Set(selectedSlotKeys),
      [selectedSlotKeys]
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
