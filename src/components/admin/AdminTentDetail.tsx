'use client';

import { useState } from 'react';
import { getDeskObj, isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import { exportSingleZoneExcel } from '@/features/reporting/excel';
import type {
  RepresentativeSummary,
  SleepingSlotView,
  ZoneRecord,
} from '@/types/domain';

interface AdminTentDetailProps {
  zone: ZoneRecord;
  slots: SleepingSlotView[];
  representatives: RepresentativeSummary[];
  onBackToOverview: () => void;
}

export function AdminTentDetail({
  zone,
  slots,
  representatives,
  onBackToOverview,
}: AdminTentDetailProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const desk = getDeskObj(zone.deskId);
  const stats = computeZoneOccupancyStats(zone, slots);
  const foreignDorm = isForeignDorm(zone.deskId, zone.kind);
  const q = searchQuery.trim().toLowerCase();

  const filteredReps = q
    ? representatives.filter(
        (r) =>
          r.repName.toLowerCase().includes(q) ||
          (r.repId || '').toLowerCase().includes(q) ||
          (r.allocatedAt || '').toLowerCase().includes(q) ||
          r.beds.some((b) => b.toLowerCase().includes(q))
      )
    : representatives;

  return (
    <div className="admin-subpanel active" id="adminSubpanelTentDetail">
      <div className="page-banner">
        <div>
          <h2 id="adminDetailTitle">{`${zone.name} — Representatives`}</h2>
          <p id="adminDetailSub">
            {`${desk.label} Section • ${zone.kind === 'dorm' ? 'Dormitory' : 'Tent'}`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cta-excel"
            onClick={() => exportSingleZoneExcel(zone, representatives)}
          >
            ⬇ Download Excel Sheet
          </button>
          <button
            type="button"
            className="back-link-btn"
            onClick={onBackToOverview}
          >
            ← Back to All Tents
          </button>
        </div>
      </div>

      <div className="detail-kpi-strip">
        <div className="detail-stat-box">
          <div className="detail-stat-label">Total Beds</div>
          <div className="detail-stat-val" id="admStatCap">
            {stats.total}
          </div>
          <div className="detail-stat-sub" id="admStatBreakdown">
            {foreignDorm
              ? `${stats.bunkCount} Bunks (${stats.bunkBedsCount} L/U beds) + ${stats.floorCount} Floor Beds`
              : 'Standard tent bed capacity'}
          </div>
        </div>
        <div className="detail-stat-box">
          <div className="detail-stat-label">Remaining Free</div>
          <div
            className="detail-stat-val"
            style={{ color: '#065f46' }}
            id="admStatFree"
          >
            {stats.freeTotal}
          </div>
          <div className="detail-stat-sub" id="admStatFreeSub">
            {foreignDorm
              ? `Bunk Free: ${stats.freeBunk} • Floor Free: ${stats.freeFloor}`
              : 'Unoccupied beds'}
          </div>
        </div>
        <div className="detail-stat-box">
          <div className="detail-stat-label">Occupied</div>
          <div
            className="detail-stat-val"
            style={{ color: '#991b1b' }}
            id="admStatOcc"
          >
            {stats.occTotal}
          </div>
          <div className="detail-stat-sub" id="admStatOccSub">
            {foreignDorm
              ? `Bunk Occ: ${stats.occBunk} • Floor Occ: ${stats.occFloor}`
              : 'Occupied beds'}
          </div>
        </div>
        <div className="detail-stat-box">
          <div className="detail-stat-label">Representatives</div>
          <div
            className="detail-stat-val"
            style={{ color: '#2563eb' }}
            id="admStatReps"
          >
            {representatives.length}
          </div>
          <div className="detail-stat-sub">Allotted groups</div>
        </div>
      </div>

      <div className="card-box">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap',
            marginBottom: '12px',
          }}
        >
          <strong id="admRepTableTitle">{`Representatives (${filteredReps.length})`}</strong>
          <input
            type="text"
            className="search-input"
            style={{ width: '270px' }}
            id="admRepSearch"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search representative or bed..."
          />
        </div>
        <div className="table-wrap" style={{ marginTop: 0 }}>
          <table>
            <thead>
              <tr>
                <th style={{ width: '50px' }}>#</th>
                <th>Representative Name</th>
                <th>ID / Phone</th>
                <th>Category</th>
                <th>Beds Taken</th>
                <th>Bed Numbers</th>
                <th>Entered Timestamp</th>
              </tr>
            </thead>
            <tbody id="admRepTableBody">
              {filteredReps.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}
                  >
                    {`No representatives allotted in ${zone.name}.`}
                  </td>
                </tr>
              ) : (
                filteredReps.map((r, i) => (
                  <tr key={r.groupId}>
                    <td>
                      <strong>{i + 1}</strong>
                    </td>
                    <td>
                      <strong>{r.repName}</strong>
                    </td>
                    <td>{r.repId || '—'}</td>
                    <td>{r.tag}</td>
                    <td>
                      <strong>{r.beds.length}</strong>
                    </td>
                    <td>
                      <span className="beds-pill-list">{r.beds.join(', ')}</span>
                    </td>
                    <td>
                      <span className="ts-text">{r.allocatedAt}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
