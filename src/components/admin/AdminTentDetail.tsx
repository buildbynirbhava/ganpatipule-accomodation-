'use client';

import { useMemo, useState } from 'react';
import { getDeskObj, isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import { exportSingleZoneExcel } from '@/features/reporting/excel';
import { AdminClearOccupancyModal } from '@/components/modals/AdminClearOccupancyModal';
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
  onRefresh: () => Promise<void>;
}

type PendingClearRequest =
  | { kind: 'full_zone'; bedCount: number }
  | { kind: 'groups'; reps: RepresentativeSummary[]; bedCount: number }
  | { kind: 'slots'; slotViews: SleepingSlotView[] };

export function AdminTentDetail({
  zone,
  slots,
  representatives,
  onBackToOverview,
  onRefresh,
}: AdminTentDetailProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [detailMode, setDetailMode] = useState<'reps' | 'beds'>('reps');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [pendingClear, setPendingClear] = useState<PendingClearRequest | null>(null);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const desk = getDeskObj(zone.deskId);
  const stats = useMemo(() => computeZoneOccupancyStats(zone, slots), [zone, slots]);
  const foreignDorm = isForeignDorm(zone.deskId, zone.kind);
  const q = searchQuery.trim().toLowerCase();

  const occupiedSlots = useMemo(
    () => slots.filter((s) => s.status === 'occupied'),
    [slots]
  );

  const filteredReps = useMemo(
    () =>
      q
        ? representatives.filter(
            (r) =>
              r.repName.toLowerCase().includes(q) ||
              (r.repId || '').toLowerCase().includes(q) ||
              (r.allocatedAt || '').toLowerCase().includes(q) ||
              r.beds.some((b) => b.toLowerCase().includes(q))
          )
        : representatives,
    [representatives, q]
  );

  const filteredOccupiedSlots = useMemo(
    () =>
      q
        ? occupiedSlots.filter(
            (s) =>
              s.label.toLowerCase().includes(q) ||
              (s.repName || '').toLowerCase().includes(q) ||
              (s.repId || '').toLowerCase().includes(q)
          )
        : occupiedSlots,
    [occupiedSlots, q]
  );

  const selectedGroupSet = useMemo(
    () => new Set(selectedGroupIds),
    [selectedGroupIds]
  );
  const selectedSlotSet = useMemo(
    () => new Set(selectedSlotIds),
    [selectedSlotIds]
  );

  const selectedRepsList = useMemo(
    () => representatives.filter((r) => selectedGroupSet.has(r.groupId)),
    [representatives, selectedGroupSet]
  );

  const selectedGroupBedCount = useMemo(
    () => selectedRepsList.reduce((sum, r) => sum + r.beds.length, 0),
    [selectedRepsList]
  );

  const selectedSlotViews = useMemo(
    () => occupiedSlots.filter((s) => selectedSlotSet.has(s.id)),
    [occupiedSlots, selectedSlotSet]
  );

  const allFilteredRepsSelected =
    filteredReps.length > 0 &&
    filteredReps.every((r) => selectedGroupSet.has(r.groupId));

  function toggleGroup(groupId: string) {
    setStatusNotice(null);
    setSelectedGroupIds((prev) =>
      prev.includes(groupId)
        ? prev.filter((id) => id !== groupId)
        : [...prev, groupId]
    );
  }

  function toggleAllFilteredReps() {
    setStatusNotice(null);
    if (allFilteredRepsSelected) {
      const removeSet = new Set(filteredReps.map((r) => r.groupId));
      setSelectedGroupIds((prev) => prev.filter((id) => !removeSet.has(id)));
      return;
    }
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      for (const r of filteredReps) next.add(r.groupId);
      return Array.from(next);
    });
  }

  function toggleSlot(slotId: string) {
    setStatusNotice(null);
    setSelectedSlotIds((prev) =>
      prev.includes(slotId)
        ? prev.filter((id) => id !== slotId)
        : [...prev, slotId]
    );
  }

  async function handleConfirmClear() {
    if (!pendingClear) return;

    setClearing(true);
    setClearError(null);

    try {
      const payload =
        pendingClear.kind === 'full_zone'
          ? { mode: 'zones', zoneIds: [zone.id] }
          : pendingClear.kind === 'groups'
            ? {
                mode: 'groups',
                zoneId: zone.id,
                groupIds: pendingClear.reps.map((r) => r.groupId),
              }
            : {
                mode: 'slots',
                zoneId: zone.id,
                slotIds: pendingClear.slotViews.map((s) => s.id),
              };

      const res = await fetch('/api/admin/occupancy/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        setClearError(data.error ?? 'Failed to delete occupancy data.');
        setClearing(false);
        return;
      }

      const releasedCount = data.releasedCount ?? 0;
      setPendingClear(null);
      setSelectedGroupIds([]);
      setSelectedSlotIds([]);
      setStatusNotice(
        `Cleared ${releasedCount} occupied bed(s) in ${zone.name}. Those beds are now available.`
      );
      await onRefresh();
    } catch {
      setClearError('Network error while deleting occupancy data.');
    } finally {
      setClearing(false);
    }
  }

  const modalConfig = useMemo(() => {
    if (!pendingClear) return null;
    if (pendingClear.kind === 'full_zone') {
      return {
        title: `Clear Full Tent Data — ${zone.name}?`,
        description: `All current occupancy records in ${zone.name} will be released and every bed will become available again.`,
        summaryLines: [
          { label: 'Tent / Dorm', value: zone.name },
          {
            label: 'Occupied Beds to Clear',
            value: `${pendingClear.bedCount} bed(s)`,
          },
        ],
        confirmLabel: `Clear Full Tent (${pendingClear.bedCount} Beds)`,
      };
    }
    if (pendingClear.kind === 'groups') {
      return {
        title:
          pendingClear.reps.length === 1
            ? `Delete Occupancy — ${pendingClear.reps[0].repName}?`
            : `Delete ${pendingClear.reps.length} Selected Allocations?`,
        description: `Selected representative allocation(s) in ${zone.name} will be cleared and their beds will become available again.`,
        summaryLines: [
          { label: 'Tent / Dorm', value: zone.name },
          {
            label: 'Representative(s)',
            value: pendingClear.reps.map((r) => r.repName).join(', '),
          },
          {
            label: 'Beds to Free',
            value: `${pendingClear.bedCount} bed(s)`,
          },
        ],
        confirmLabel: `Delete & Free ${pendingClear.bedCount} Bed(s)`,
      };
    }
    return {
      title: `Delete ${pendingClear.slotViews.length} Selected Bed(s)?`,
      description: `Selected beds in ${zone.name} will be freed and made available again.`,
      summaryLines: [
        { label: 'Tent / Dorm', value: zone.name },
        {
          label: 'Selected Beds',
          value: pendingClear.slotViews.map((s) => s.label).join(', '),
        },
      ],
      confirmLabel: `Free ${pendingClear.slotViews.length} Selected Bed(s)`,
    };
  }, [pendingClear, zone.name]);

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
          {stats.occTotal > 0 ? (
            <button
              type="button"
              className="btn-danger-solid"
              onClick={() => {
                setClearError(null);
                setPendingClear({ kind: 'full_zone', bedCount: stats.occTotal });
              }}
            >
              {`🗑 Clear Full Tent Data (${stats.occTotal})`}
            </button>
          ) : null}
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

      {statusNotice ? (
        <div className="admin-success-banner">{statusNotice}</div>
      ) : null}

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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`desk-filter-btn${detailMode === 'reps' ? ' active' : ''}`}
              onClick={() => setDetailMode('reps')}
            >
              {`By Representative (${filteredReps.length})`}
            </button>
            <button
              type="button"
              className={`desk-filter-btn${detailMode === 'beds' ? ' active' : ''}`}
              onClick={() => setDetailMode('beds')}
            >
              {`Select Particular Beds (${filteredOccupiedSlots.length})`}
            </button>
          </div>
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

        {detailMode === 'reps' ? (
          <>
            {selectedRepsList.length > 0 ? (
              <div className="admin-selection-bar active" style={{ marginBottom: '12px' }}>
                <div className="admin-selection-info">
                  <strong>
                    {`${selectedRepsList.length} Group(s) Selected`}
                  </strong>
                  <span>{` • ${selectedGroupBedCount} Occupied Bed(s)`}</span>
                </div>
                <div className="admin-selection-actions">
                  <button
                    type="button"
                    className="back-link-btn"
                    onClick={() => setSelectedGroupIds([])}
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    className="btn-danger-solid"
                    onClick={() => {
                      setClearError(null);
                      setPendingClear({
                        kind: 'groups',
                        reps: selectedRepsList,
                        bedCount: selectedGroupBedCount,
                      });
                    }}
                  >
                    {`🗑 Delete Selected (${selectedGroupBedCount} Beds)`}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="table-wrap" style={{ marginTop: 0 }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ width: '40px' }}>
                      <input
                        type="checkbox"
                        className="tent-select-checkbox"
                        checked={allFilteredRepsSelected}
                        disabled={filteredReps.length === 0}
                        aria-label="Select all representatives"
                        onChange={toggleAllFilteredReps}
                      />
                    </th>
                    <th style={{ width: '46px' }}>#</th>
                    <th>Representative Name</th>
                    <th>ID / Phone</th>
                    <th>Category</th>
                    <th>Beds Taken</th>
                    <th>Bed Numbers</th>
                    <th>Entered Timestamp</th>
                    <th style={{ width: '90px' }}>Action</th>
                  </tr>
                </thead>
                <tbody id="admRepTableBody">
                  {filteredReps.length === 0 ? (
                    <tr>
                      <td
                        colSpan={9}
                        style={{
                          textAlign: 'center',
                          padding: '24px',
                          color: '#64748b',
                        }}
                      >
                        {`No representatives allotted in ${zone.name}.`}
                      </td>
                    </tr>
                  ) : (
                    filteredReps.map((r, i) => (
                      <tr key={r.groupId}>
                        <td>
                          <input
                            type="checkbox"
                            className="tent-select-checkbox"
                            checked={selectedGroupSet.has(r.groupId)}
                            aria-label={`Select ${r.repName}`}
                            onChange={() => toggleGroup(r.groupId)}
                          />
                        </td>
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
                          <span className="beds-pill-list">
                            {r.beds.join(', ')}
                          </span>
                        </td>
                        <td>
                          <span className="ts-text">{r.allocatedAt}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn-del"
                            onClick={() => {
                              setClearError(null);
                              setPendingClear({
                                kind: 'groups',
                                reps: [r],
                                bedCount: r.beds.length,
                              });
                            }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <>
            <div
              className={`admin-selection-bar${selectedSlotViews.length > 0 ? ' active' : ''}`}
              style={{ marginBottom: '12px' }}
            >
              <div className="admin-selection-info">
                <strong>
                  {`${selectedSlotViews.length} Occupied Bed(s) Selected`}
                </strong>
              </div>
              <div className="admin-selection-actions">
                {filteredOccupiedSlots.length > 0 ? (
                  <button
                    type="button"
                    className="back-link-btn"
                    onClick={() =>
                      setSelectedSlotIds(filteredOccupiedSlots.map((s) => s.id))
                    }
                  >
                    {`Select All (${filteredOccupiedSlots.length})`}
                  </button>
                ) : null}
                {selectedSlotViews.length > 0 ? (
                  <>
                    <button
                      type="button"
                      className="back-link-btn"
                      onClick={() => setSelectedSlotIds([])}
                    >
                      Clear Selection
                    </button>
                    <button
                      type="button"
                      className="btn-danger-solid"
                      onClick={() => {
                        setClearError(null);
                        setPendingClear({
                          kind: 'slots',
                          slotViews: selectedSlotViews,
                        });
                      }}
                    >
                      {`🗑 Delete Selected Beds (${selectedSlotViews.length})`}
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            {filteredOccupiedSlots.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '24px',
                  color: '#64748b',
                }}
              >
                {`No occupied beds in ${zone.name}.`}
              </div>
            ) : (
              <div className="admin-bed-pick-grid">
                {filteredOccupiedSlots.map((slot) => {
                  const isPicked = selectedSlotSet.has(slot.id);
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      className={`admin-bed-pick-card${isPicked ? ' selected' : ''}`}
                      onClick={() => toggleSlot(slot.id)}
                    >
                      <div className="admin-bed-pick-top">
                        <strong>{slot.label}</strong>
                        <input
                          type="checkbox"
                          className="tent-select-checkbox"
                          checked={isPicked}
                          readOnly
                          tabIndex={-1}
                        />
                      </div>
                      <div className="admin-bed-pick-rep">
                        {slot.repName || 'Occupied'}
                      </div>
                      <div className="admin-bed-pick-meta">
                        {slot.repId || slot.tag || '—'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {modalConfig ? (
        <AdminClearOccupancyModal
          open={true}
          title={modalConfig.title}
          description={modalConfig.description}
          summaryLines={modalConfig.summaryLines}
          confirmLabel={modalConfig.confirmLabel}
          loading={clearing}
          errorMsg={clearError}
          onCancel={() => setPendingClear(null)}
          onConfirm={handleConfirmClear}
        />
      ) : null}
    </div>
  );
}
