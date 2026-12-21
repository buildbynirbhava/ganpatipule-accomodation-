'use client';

import { useMemo, useState } from 'react';
import { DESKS, isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import {
  exportAllZonesExcel,
  exportTentSummaryExcel,
} from '@/features/reporting/excel';
import { AdminClearOccupancyModal } from '@/components/modals/AdminClearOccupancyModal';
import type {
  DeskId,
  RepresentativeSummary,
  SleepingSlotView,
  ZoneOccupancyStats,
  ZoneRecord,
} from '@/types/domain';

interface AdminOverviewGridProps {
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  representativesByZone: Record<string, RepresentativeSummary[]>;
  onOpenZoneDetail: (zoneId: string) => void;
  onBackToEdit: () => void;
  onRefresh: () => Promise<void>;
}

export function AdminOverviewGrid({
  zones,
  slotsByZone,
  representativesByZone,
  onOpenZoneDetail,
  onBackToEdit,
  onRefresh,
}: AdminOverviewGridProps) {
  const [deskFilter, setDeskFilter] = useState<'all' | DeskId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedZoneIds, setSelectedZoneIds] = useState<string[]>([]);
  const [pendingClearZones, setPendingClearZones] = useState<ZoneRecord[] | null>(
    null
  );
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const visibleDesks =
    deskFilter === 'all' ? DESKS : DESKS.filter((d) => d.id === deskFilter);
  const q = searchQuery.trim().toLowerCase();

  const statsByZone = useMemo(() => {
    const map: Record<string, ZoneOccupancyStats> = {};
    for (const z of zones) {
      map[z.id] = computeZoneOccupancyStats(z, slotsByZone[z.id] ?? []);
    }
    return map;
  }, [zones, slotsByZone]);

  const occupiedZoneIds = useMemo(
    () =>
      zones
        .filter((z) => (statsByZone[z.id]?.occTotal ?? 0) > 0)
        .map((z) => z.id),
    [zones, statsByZone]
  );

  const selectedSet = useMemo(() => new Set(selectedZoneIds), [selectedZoneIds]);

  const selectedOccupiedZones = useMemo(
    () =>
      zones.filter(
        (z) => selectedSet.has(z.id) && (statsByZone[z.id]?.occTotal ?? 0) > 0
      ),
    [zones, selectedSet, statsByZone]
  );

  const selectedOccupiedBedsCount = useMemo(
    () =>
      selectedOccupiedZones.reduce(
        (acc, z) => acc + (statsByZone[z.id]?.occTotal ?? 0),
        0
      ),
    [selectedOccupiedZones, statsByZone]
  );

  function toggleZoneSelection(zoneId: string) {
    setStatusNotice(null);
    setSelectedZoneIds((prev) =>
      prev.includes(zoneId)
        ? prev.filter((id) => id !== zoneId)
        : [...prev, zoneId]
    );
  }

  function handleSelectAllOccupied() {
    setStatusNotice(null);
    setSelectedZoneIds(occupiedZoneIds);
  }

  function handleSelectSectionOccupied(sectionZoneIds: string[]) {
    setStatusNotice(null);
    const sectionOccupied = sectionZoneIds.filter(
      (id) => (statsByZone[id]?.occTotal ?? 0) > 0
    );
    const allAlreadySelected =
      sectionOccupied.length > 0 &&
      sectionOccupied.every((id) => selectedSet.has(id));

    if (allAlreadySelected) {
      const removeSet = new Set(sectionOccupied);
      setSelectedZoneIds((prev) => prev.filter((id) => !removeSet.has(id)));
      return;
    }

    setSelectedZoneIds((prev) => {
      const next = new Set(prev);
      for (const id of sectionOccupied) next.add(id);
      return Array.from(next);
    });
  }

  async function handleConfirmClearZones() {
    if (!pendingClearZones || pendingClearZones.length === 0) return;

    setClearing(true);
    setClearError(null);

    try {
      const zoneIds = pendingClearZones.map((z) => z.id);
      const res = await fetch('/api/admin/occupancy/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'zones', zoneIds }),
      });
      const data = await res.json();

      if (!res.ok) {
        setClearError(data.error ?? 'Failed to clear selected tent occupancy data.');
        setClearing(false);
        return;
      }

      const clearedCount = data.releasedCount ?? 0;
      const zoneCount = pendingClearZones.length;
      setPendingClearZones(null);
      setSelectedZoneIds((prev) => prev.filter((id) => !zoneIds.includes(id)));
      setStatusNotice(
        `Cleared ${clearedCount} occupied bed(s) across ${zoneCount} ${
          zoneCount === 1 ? 'tent/dorm' : 'tents/dorms'
        }. All selected tents are now available.`
      );
      await onRefresh();
    } catch {
      setClearError('Network error while clearing occupancy data.');
    } finally {
      setClearing(false);
    }
  }

  const modalTotalBeds = pendingClearZones
    ? pendingClearZones.reduce(
        (sum, z) => sum + (statsByZone[z.id]?.occTotal ?? 0),
        0
      )
    : 0;

  return (
    <div className="admin-subpanel active" id="adminSubpanelDataOverview">
      <div className="page-banner">
        <div>
          <h2>Tent &amp; Dorm Remaining Capacity</h2>
          <p>
            Click any tent or dormitory card to view details, or select multiple
            tents with checkboxes to delete occupancy data and make them available
            again.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cta-excel"
            id="downloadTentSummaryExcelBtn"
            onClick={() => exportTentSummaryExcel(zones, slotsByZone)}
          >
            ⬇ Tent Summary (Excel)
          </button>
          <button
            type="button"
            className="cta-excel"
            onClick={() =>
              exportAllZonesExcel(zones, slotsByZone, representativesByZone)
            }
          >
            ⬇ Download All (Excel)
          </button>
          <button
            type="button"
            className="back-link-btn"
            onClick={onBackToEdit}
          >
            ← Edit Tents &amp; Beds
          </button>
        </div>
      </div>

      <div className="filter-strip">
        <div className="desk-tabs">
          <button
            type="button"
            className={`desk-filter-btn${deskFilter === 'all' ? ' active' : ''}`}
            onClick={() => setDeskFilter('all')}
          >
            All 4 Sections
          </button>
          {DESKS.map((desk) => (
            <button
              key={desk.id}
              type="button"
              className={`desk-filter-btn${deskFilter === desk.id ? ' active' : ''}`}
              onClick={() => setDeskFilter(desk.id)}
            >
              {desk.shortBadge}
            </button>
          ))}
        </div>
        <input
          type="text"
          className="search-input"
          style={{ width: '260px', background: '#fff' }}
          id="adminTentSearch"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search tent or dorm name..."
        />
      </div>

      <div className={`admin-selection-bar${selectedZoneIds.length > 0 ? ' active' : ''}`}>
        <div className="admin-selection-info">
          {selectedZoneIds.length > 0 ? (
            <>
              <strong>
                {`${selectedZoneIds.length} ${
                  selectedZoneIds.length === 1 ? 'Tent/Dorm' : 'Tents/Dorms'
                } Selected`}
              </strong>
              <span>
                {` • ${selectedOccupiedBedsCount} Occupied ${
                  selectedOccupiedBedsCount === 1 ? 'Bed' : 'Beds'
                }`}
              </span>
            </>
          ) : (
            <span>
              Select tents/dorms to clear occupancy data in one click (
              {occupiedZoneIds.length} currently occupied)
            </span>
          )}
        </div>
        <div className="admin-selection-actions">
          {occupiedZoneIds.length > 0 ? (
            <button
              type="button"
              className="back-link-btn"
              onClick={handleSelectAllOccupied}
            >
              {`Select All Occupied (${occupiedZoneIds.length})`}
            </button>
          ) : null}
          {selectedZoneIds.length > 0 ? (
            <>
              <button
                type="button"
                className="back-link-btn"
                onClick={() => setSelectedZoneIds([])}
              >
                Clear Selection
              </button>
              <button
                type="button"
                className="btn-danger-solid"
                disabled={selectedOccupiedBedsCount === 0}
                onClick={() => {
                  setClearError(null);
                  setPendingClearZones(selectedOccupiedZones);
                }}
              >
                {selectedOccupiedBedsCount > 0
                  ? `🗑 Delete Selected Tent Data (${selectedOccupiedBedsCount} Beds)`
                  : 'Selected Tents Are Empty'}
              </button>
            </>
          ) : null}
        </div>
      </div>

      {statusNotice ? (
        <div className="admin-success-banner">{statusNotice}</div>
      ) : null}

      <div id="adminSectionsOverview">
        {visibleDesks.map((desk) => {
          const dz = zones.filter((z) => z.deskId === desk.id);
          let cap = 0;
          let free = 0;

          const matchingZones = dz.filter((z) => {
            const stats = statsByZone[z.id];
            cap += stats?.total ?? 0;
            free += stats?.freeTotal ?? 0;
            if (q && !z.name.toLowerCase().includes(q)) return false;
            return true;
          });

          if (q && matchingZones.length === 0) return null;

          const sectionOccupiedIds = matchingZones
            .filter((z) => (statsByZone[z.id]?.occTotal ?? 0) > 0)
            .map((z) => z.id);
          const allSectionSelected =
            sectionOccupiedIds.length > 0 &&
            sectionOccupiedIds.every((id) => selectedSet.has(id));

          return (
            <div key={desk.id} className={`section-block ${desk.secClass}`}>
              <div className="section-header-bar">
                <div className="section-title-text">{desk.shortBadge}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  {sectionOccupiedIds.length > 0 ? (
                    <button
                      type="button"
                      className="section-select-btn"
                      onClick={() =>
                        handleSelectSectionOccupied(matchingZones.map((z) => z.id))
                      }
                    >
                      {allSectionSelected
                        ? `Deselect Section (${sectionOccupiedIds.length})`
                        : `Select Occupied (${sectionOccupiedIds.length})`}
                    </button>
                  ) : null}
                  <div className="section-count-pill">
                    {`${free} Free / ${cap} Total Beds`}
                  </div>
                </div>
              </div>
              <div className="tents-compact-grid">
                {matchingZones.length === 0 ? (
                  <div style={{ color: '#64748b', fontSize: '0.84rem' }}>
                    No zones in this section.
                  </div>
                ) : (
                  matchingZones.map((z) => {
                    const stats = statsByZone[z.id];
                    const reps = representativesByZone[z.id] ?? [];
                    const pct = stats.total
                      ? Math.round((stats.occTotal / stats.total) * 100)
                      : 0;
                    const breakdownText = isForeignDorm(z.deskId, z.kind)
                      ? `Bunks Occ/Free: ${stats.occBunk}/${stats.freeBunk} • Floor Occ/Free: ${stats.occFloor}/${stats.freeFloor}`
                      : `Occupied: ${stats.occTotal} • Available: ${stats.freeTotal}`;
                    const isSelected = selectedSet.has(z.id);

                    return (
                      <div
                        key={z.id}
                        role="button"
                        tabIndex={0}
                        className={`tent-compact-card${isSelected ? ' selected' : ''}`}
                        onClick={() => onOpenZoneDetail(z.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenZoneDetail(z.id);
                          }
                        }}
                      >
                        <div className="tent-card-head">
                          <div className="tent-card-title-group">
                            <label
                              className="tent-select-check-wrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                className="tent-select-checkbox"
                                checked={isSelected}
                                aria-label={`Select ${z.name}`}
                                onChange={() => toggleZoneSelection(z.id)}
                              />
                            </label>
                            <span className="tent-card-name">{z.name}</span>
                          </div>
                          <span className="tent-card-remaining">
                            {`${stats.freeTotal} free / ${stats.total}`}
                          </span>
                        </div>
                        <div className="tent-card-breakdown">
                          {breakdownText}
                        </div>
                        <div className="mini-bar">
                          <div
                            className="mini-bar-fill"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="tent-card-footer">
                          <span>
                            {`${reps.length} ${
                              reps.length === 1 ? 'Representative' : 'Representatives'
                            }`}
                          </span>
                          <div className="tent-card-actions">
                            {stats.occTotal > 0 ? (
                              <button
                                type="button"
                                className="btn-clear-mini"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setClearError(null);
                                  setPendingClearZones([z]);
                                }}
                              >
                                Clear Data
                              </button>
                            ) : null}
                            <span style={{ color: '#2563eb' }}>View →</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      <AdminClearOccupancyModal
        open={Boolean(pendingClearZones)}
        title={
          pendingClearZones && pendingClearZones.length === 1
            ? `Clear Full Tent Data — ${pendingClearZones[0].name}?`
            : `Clear Data for ${pendingClearZones?.length ?? 0} Selected Tents?`
        }
        description="This releases all occupied bed allocations in the selected tent(s)/dorm(s) and makes every bed fully available again."
        summaryLines={
          pendingClearZones
            ? [
                {
                  label: 'Selected Tents / Dorms',
                  value: pendingClearZones.map((z) => z.name).join(', '),
                },
                {
                  label: 'Occupied Beds to Make Available',
                  value: `${modalTotalBeds} bed(s)`,
                },
              ]
            : []
        }
        confirmLabel={`Delete Data & Free ${modalTotalBeds} Bed(s)`}
        loading={clearing}
        errorMsg={clearError}
        onCancel={() => setPendingClearZones(null)}
        onConfirm={handleConfirmClearZones}
      />
    </div>
  );
}
