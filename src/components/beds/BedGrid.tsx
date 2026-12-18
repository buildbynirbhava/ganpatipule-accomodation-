'use client';

import { forwardRef, memo, useMemo } from 'react';
import { isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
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
  onToggleWholeBunk: (bunkIndex: number) => void;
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
      onToggleWholeBunk,
    },
    ref
  ) {
    const stats = useMemo(
      () => computeZoneOccupancyStats(zone, slots),
      [zone, slots]
    );
    const foreignDorm = isForeignDorm(zone.deskId, zone.kind);
    const query = searchQuery.trim().toLowerCase();

    const selectedSet = useMemo(
      () => new Set(selectedSlotKeys),
      [selectedSlotKeys]
    );

    const slotByKey = useMemo(() => {
      const map = new Map<string, SleepingSlotView>();
      for (const s of slots) {
        map.set(s.slotKey, s);
      }
      return map;
    }, [slots]);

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
        ) : foreignDorm ? (
          <>
            <div className="dorm-section-block">
              <div className="dorm-section-heading">
                <span className="dorm-section-title">
                  {`Bunk Beds (Bunk 1–${stats.bunkCount} • L1/U1 per bunk)`}
                </span>
                <span className="dorm-section-meta">
                  {`Bunk Beds Free: ${stats.freeBunk} / ${stats.bunkBedsCount} • Occupied: ${stats.occBunk}`}
                </span>
              </div>
              <div className="bunk-units-grid">
                {Array.from({ length: stats.bunkCount }, (_, idx) => {
                  const k = idx + 1;
                  const lSlot = slotByKey.get(`L-${k}`);
                  const uSlot = slotByKey.get(`U-${k}`);
                  const showL =
                    lSlot && matchesFilterAndQuery(lSlot, filterMode, query);
                  const showU =
                    uSlot && matchesFilterAndQuery(uSlot, filterMode, query);
                  if (!showL && !showU) return null;

                  return (
                    <div key={`bunk-${k}`} className="bunk-unit-card">
                      <div className="bunk-unit-header">
                        <span>Bunk {k}</span>
                        {isEditable ? (
                          <button
                            type="button"
                            className="bunk-pair-select-btn"
                            onClick={() => onToggleWholeBunk(k)}
                          >
                            Both L+U
                          </button>
                        ) : null}
                      </div>
                      <div className="bunk-slots-row">
                        {showL && lSlot ? (
                          <BedCard
                            slot={lSlot}
                            isEditable={isEditable}
                            isSelected={selectedSet.has(lSlot.slotKey)}
                            onSlotClick={onSlotClick}
                          />
                        ) : null}
                        {showU && uSlot ? (
                          <BedCard
                            slot={uSlot}
                            isEditable={isEditable}
                            isSelected={selectedSet.has(uSlot.slotKey)}
                            onSlotClick={onSlotClick}
                          />
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="dorm-section-block">
              <div className="dorm-section-heading">
                <span className="dorm-section-title">
                  {stats.floorCount > 0
                    ? `Floor Beds (${stats.bunkCount + 1}–${stats.bunkCount + stats.floorCount})`
                    : 'Floor Beds (None)'}
                </span>
                <span className="dorm-section-meta">
                  {`Floor Beds Free: ${stats.freeFloor} / ${stats.floorCount} • Occupied: ${stats.occFloor}`}
                </span>
              </div>
              <div className="grid-container">
                {slots
                  .filter(
                    (s) =>
                      s.tier === 'floor' &&
                      matchesFilterAndQuery(s, filterMode, query)
                  )
                  .map((fSlot) => (
                    <BedCard
                      key={fSlot.slotKey}
                      slot={fSlot}
                      isEditable={isEditable}
                      isSelected={selectedSet.has(fSlot.slotKey)}
                      onSlotClick={onSlotClick}
                    />
                  ))}
              </div>
            </div>
          </>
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
