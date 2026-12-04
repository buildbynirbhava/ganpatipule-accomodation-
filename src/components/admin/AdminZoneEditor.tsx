'use client';

import { useEffect, useState } from 'react';
import { DESKS, isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import type { DeskId, SleepingSlotView, ZoneKind, ZoneRecord } from '@/types/domain';

interface AdminZoneEditorProps {
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  onSwitchToDataOverview: () => void;
  onRefresh: () => Promise<void>;
}

interface RowDraft {
  name: string;
  deskId: DeskId;
  kind: ZoneKind;
  bunkCount: number;
  capacity: number;
}

export function AdminZoneEditor({
  zones,
  slotsByZone,
  onSwitchToDataOverview,
  onRefresh,
}: AdminZoneEditorProps) {
  const [newName, setNewName] = useState('');
  const [newDeskId, setNewDeskId] = useState<DeskId>('indian-female');
  const [newKind, setNewKind] = useState<ZoneKind>('tent');
  const [newBunks, setNewBunks] = useState(0);
  const [newCap, setNewCap] = useState(30);
  const [adding, setAdding] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingZoneId, setSavingZoneId] = useState<string | null>(null);
  const [savedFlashId, setSavedFlashId] = useState<string | null>(null);
  const [deletingZoneId, setDeletingZoneId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const nextDrafts: Record<string, RowDraft> = {};
    for (const z of zones) {
      nextDrafts[z.id] = {
        name: z.name,
        deskId: z.deskId,
        kind: z.kind,
        bunkCount: z.bunkCount,
        capacity: z.capacity,
      };
    }
    setDrafts(nextDrafts);
  }, [zones]);

  const newIsForeignDorm = isForeignDorm(newDeskId, newKind);

  function handleNewDeskOrKindChange(nextDesk: DeskId, nextKind: ZoneKind) {
    setNewDeskId(nextDesk);
    setNewKind(nextKind);
    const willBeFd = isForeignDorm(nextDesk, nextKind);
    if (!willBeFd) {
      setNewBunks(0);
    } else if (newBunks < 1) {
      setNewBunks(30);
    }
  }

  async function handleAddZone() {
    const trimmed = newName.trim();
    if (!trimmed || Number.isNaN(newCap) || newCap < 1) {
      setErrorMsg('Please enter a valid zone name and bed count.');
      return;
    }

    setErrorMsg(null);
    setAdding(true);

    const bunkCount = newIsForeignDorm ? Math.max(0, newBunks) : 0;
    const finalCap = newIsForeignDorm ? Math.max(newCap, bunkCount * 2) : newCap;

    try {
      const res = await fetch('/api/admin/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          deskId: newDeskId,
          kind: newKind,
          bunkCount,
          capacity: finalCap,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to add zone.');
        setAdding(false);
        return;
      }

      setNewName('');
      setNewCap(30);
      await onRefresh();
    } catch {
      setErrorMsg('Network error while adding zone.');
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveRow(zoneId: string) {
    const draft = drafts[zoneId];
    if (!draft) return;

    const trimmed = draft.name.trim();
    if (!trimmed) {
      setErrorMsg('Zone name cannot be empty.');
      return;
    }
    if (Number.isNaN(draft.capacity) || draft.capacity < 1) {
      setErrorMsg('Total beds must be at least 1.');
      return;
    }

    const willBeFd = isForeignDorm(draft.deskId, draft.kind);
    const bunkCount = willBeFd ? Math.max(0, draft.bunkCount) : 0;
    const finalCap = willBeFd ? Math.max(draft.capacity, bunkCount * 2) : draft.capacity;

    setErrorMsg(null);
    setSavingZoneId(zoneId);

    try {
      const res = await fetch(`/api/admin/zones/${encodeURIComponent(zoneId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          deskId: draft.deskId,
          kind: draft.kind,
          bunkCount,
          capacity: finalCap,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to save zone changes.');
        setSavingZoneId(null);
        return;
      }

      await onRefresh();
      setSavedFlashId(zoneId);
      setTimeout(() => {
        setSavedFlashId((prev) => (prev === zoneId ? null : prev));
      }, 1200);
    } catch {
      setErrorMsg('Network error while updating zone.');
    } finally {
      setSavingZoneId(null);
    }
  }

  async function handleDeleteRow(zoneId: string) {
    setErrorMsg(null);
    setDeletingZoneId(zoneId);

    try {
      const res = await fetch(`/api/admin/zones/${encodeURIComponent(zoneId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Cannot remove zone.');
        setDeletingZoneId(null);
        return;
      }

      await onRefresh();
    } catch {
      setErrorMsg('Network error while archiving zone.');
    } finally {
      setDeletingZoneId(null);
    }
  }

  return (
    <div className="admin-subpanel active" id="adminSubpanelEdit">
      <div className="page-banner">
        <div>
          <h2>Tent, Bunk &amp; Bed Configuration</h2>
          <p>
            Add or remove zones, set bunks (each bunk has L1 &amp; U1) plus floor
            beds starting after the last bunk, and click Save on each row to sync.
          </p>
        </div>
        <button
          type="button"
          className="cta-blue"
          onClick={onSwitchToDataOverview}
        >
          Check Tent Data →
        </button>
      </div>

      {errorMsg ? (
        <div className="error-inline-box" style={{ marginBottom: '18px' }}>
          {errorMsg}
        </div>
      ) : null}

      <div className="card-box">
        <div style={{ fontSize: '0.92rem', fontWeight: 800, marginBottom: '14px' }}>
          + Add Tent or Dormitory
        </div>
        <div className="add-zone-form">
          <div>
            <label className="field-label">Tent / Dorm Name</label>
            <input
              type="text"
              className="input-ctrl"
              id="newZoneName"
              placeholder="e.g., Tent 26 or Dormitory F3"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Section (Desk)</label>
            <select
              className="select-ctrl"
              id="newZoneDesk"
              value={newDeskId}
              onChange={(e) =>
                handleNewDeskOrKindChange(e.target.value as DeskId, newKind)
              }
            >
              {DESKS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Type</label>
            <select
              className="select-ctrl"
              id="newZoneKind"
              value={newKind}
              onChange={(e) =>
                handleNewDeskOrKindChange(newDeskId, e.target.value as ZoneKind)
              }
            >
              <option value="tent">Tent</option>
              <option value="dorm">Dormitory</option>
            </select>
          </div>
          <div
            id="newZoneBunkWrap"
            style={{ opacity: newIsForeignDorm ? 1 : 0.45 }}
          >
            <label className="field-label">Bunks (L+U)</label>
            <input
              type="number"
              className="input-ctrl"
              id="newZoneBunks"
              value={newBunks}
              min={0}
              max={500}
              disabled={!newIsForeignDorm}
              onChange={(e) =>
                setNewBunks(Math.max(0, parseInt(e.target.value, 10) || 0))
              }
            />
          </div>
          <div>
            <label className="field-label" id="newZoneCapLabel">
              Total Beds
            </label>
            <input
              type="number"
              className="input-ctrl"
              id="newZoneCap"
              value={newCap}
              min={1}
              max={2000}
              onChange={(e) =>
                setNewCap(Math.max(1, parseInt(e.target.value, 10) || 1))
              }
            />
          </div>
          <button
            type="button"
            className="btn-add"
            disabled={adding}
            onClick={handleAddZone}
          >
            {adding ? 'Adding...' : '+ Add Zone'}
          </button>
        </div>
      </div>

      <div className="card-box">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <strong id="adminZonesCountTitle">{`All Zones (${zones.length})`}</strong>
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
            Click Save on a row to apply changes to Volunteer &amp; Map views
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: '45px' }}>#</th>
                <th>Tent / Dorm Name</th>
                <th>Section</th>
                <th>Type</th>
                <th>Bunks (L+U)</th>
                <th>Total Beds</th>
                <th>Floor Beds</th>
                <th>Remaining</th>
                <th style={{ width: '130px' }}>Actions</th>
              </tr>
            </thead>
            <tbody id="adminEditorBody">
              {zones.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}
                  >
                    No zones configured yet. Add your first tent or dormitory above.
                  </td>
                </tr>
              ) : (
                zones.map((zone, i) => {
                  const stats = computeZoneOccupancyStats(
                    zone,
                    slotsByZone[zone.id] ?? []
                  );
                  const draft = drafts[zone.id] ?? {
                    name: zone.name,
                    deskId: zone.deskId,
                    kind: zone.kind,
                    bunkCount: zone.bunkCount,
                    capacity: zone.capacity,
                  };
                  const canEditBunks = isForeignDorm(draft.deskId, draft.kind);
                  const previewBunks = canEditBunks ? Math.max(0, draft.bunkCount) : 0;
                  const previewTotal = canEditBunks
                    ? Math.max(draft.capacity, previewBunks * 2)
                    : draft.capacity;
                  const previewFloorCount = canEditBunks
                    ? previewTotal - previewBunks * 2
                    : 0;
                  const isFlashed = savedFlashId === zone.id;

                  return (
                    <tr key={zone.id}>
                      <td>
                        <strong>{i + 1}</strong>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="inline-input"
                          value={draft.name}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: { ...draft, name: e.target.value },
                            }))
                          }
                        />
                      </td>
                      <td>
                        <select
                          className="inline-select"
                          value={draft.deskId}
                          onChange={(e) => {
                            const nextDesk = e.target.value as DeskId;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                deskId: nextDesk,
                                bunkCount: isForeignDorm(nextDesk, draft.kind)
                                  ? draft.bunkCount
                                  : 0,
                              },
                            }));
                          }}
                        >
                          {DESKS.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          className="inline-select"
                          value={draft.kind}
                          onChange={(e) => {
                            const nextKind = e.target.value as ZoneKind;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                kind: nextKind,
                                bunkCount: isForeignDorm(draft.deskId, nextKind)
                                  ? draft.bunkCount
                                  : 0,
                              },
                            }));
                          }}
                        >
                          <option value="tent">Tent</option>
                          <option value="dorm">Dormitory</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          className="inline-num"
                          value={canEditBunks ? draft.bunkCount : 0}
                          min={0}
                          max={500}
                          disabled={!canEditBunks}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                bunkCount: Math.max(
                                  0,
                                  parseInt(e.target.value, 10) || 0
                                ),
                              },
                            }))
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          className="inline-num"
                          value={draft.capacity}
                          min={1}
                          max={2000}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                capacity: Math.max(
                                  1,
                                  parseInt(e.target.value, 10) || 1
                                ),
                              },
                            }))
                          }
                        />
                      </td>
                      <td>
                        {canEditBunks ? (
                          <>
                            <strong>{previewFloorCount}</strong>{' '}
                            {`(${previewBunks + 1}–${previewBunks + previewFloorCount})`}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <strong>{stats.freeTotal} free</strong> / {stats.total}
                      </td>
                      <td>
                        <div className="row-actions-group">
                          <button
                            type="button"
                            className={`btn-save-row${isFlashed ? ' saved-flash' : ''}`}
                            disabled={savingZoneId === zone.id}
                            onClick={() => handleSaveRow(zone.id)}
                          >
                            {isFlashed
                              ? 'Saved ✓'
                              : savingZoneId === zone.id
                                ? '...'
                                : 'Save'}
                          </button>
                          <button
                            type="button"
                            className="btn-del"
                            disabled={deletingZoneId === zone.id}
                            onClick={() => handleDeleteRow(zone.id)}
                          >
                            {deletingZoneId === zone.id ? '...' : 'Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
