'use client';

import { useState } from 'react';
import { DESKS, isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import { exportAllZonesExcel } from '@/features/reporting/excel';
import type {
  DeskId,
  RepresentativeSummary,
  SleepingSlotView,
  ZoneRecord,
} from '@/types/domain';

interface AdminOverviewGridProps {
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  representativesByZone: Record<string, RepresentativeSummary[]>;
  onOpenZoneDetail: (zoneId: string) => void;
  onBackToEdit: () => void;
}

export function AdminOverviewGrid({
  zones,
  slotsByZone,
  representativesByZone,
  onOpenZoneDetail,
  onBackToEdit,
}: AdminOverviewGridProps) {
  const [deskFilter, setDeskFilter] = useState<'all' | DeskId>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const visibleDesks =
    deskFilter === 'all' ? DESKS : DESKS.filter((d) => d.id === deskFilter);
  const q = searchQuery.trim().toLowerCase();

  return (
    <div className="admin-subpanel active" id="adminSubpanelDataOverview">
      <div className="page-banner">
        <div>
          <h2>Tent &amp; Dorm Remaining Capacity</h2>
          <p>
            Click any tent or dormitory card to view bunk/floor occupancy,
            representatives, allocation timestamps, and download its Excel sheet.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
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

      <div id="adminSectionsOverview">
        {visibleDesks.map((desk) => {
          const dz = zones.filter((z) => z.deskId === desk.id);
          let cap = 0;
          let free = 0;

          const matchingZones = dz.filter((z) => {
            const stats = computeZoneOccupancyStats(z, slotsByZone[z.id] ?? []);
            cap += stats.total;
            free += stats.freeTotal;
            if (q && !z.name.toLowerCase().includes(q)) return false;
            return true;
          });

          if (q && matchingZones.length === 0) return null;

          return (
            <div key={desk.id} className={`section-block ${desk.secClass}`}>
              <div className="section-header-bar">
                <div className="section-title-text">{desk.shortBadge}</div>
                <div className="section-count-pill">
                  {`${free} Free / ${cap} Total Beds`}
                </div>
              </div>
              <div className="tents-compact-grid">
                {matchingZones.length === 0 ? (
                  <div style={{ color: '#64748b', fontSize: '0.84rem' }}>
                    No zones in this section.
                  </div>
                ) : (
                  matchingZones.map((z) => {
                    const stats = computeZoneOccupancyStats(
                      z,
                      slotsByZone[z.id] ?? []
                    );
                    const reps = representativesByZone[z.id] ?? [];
                    const pct = stats.total
                      ? Math.round((stats.occTotal / stats.total) * 100)
                      : 0;
                    const breakdownText = isForeignDorm(z.deskId, z.kind)
                      ? `Bunks Occ/Free: ${stats.occBunk}/${stats.freeBunk} • Floor Occ/Free: ${stats.occFloor}/${stats.freeFloor}`
                      : `Occupied: ${stats.occTotal} • Available: ${stats.freeTotal}`;

                    return (
                      <button
                        key={z.id}
                        type="button"
                        className="tent-compact-card"
                        onClick={() => onOpenZoneDetail(z.id)}
                      >
                        <div className="tent-card-head">
                          <span className="tent-card-name">{z.name}</span>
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
                          <span style={{ color: '#2563eb' }}>View →</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
