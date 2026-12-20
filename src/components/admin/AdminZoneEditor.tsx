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
  bunkCountInput: string;
  capacityInput: string;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return parseInt(trimmed, 10);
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
  const [newBunksInput, setNewBunksInput] = useState('0');
  const [newCapInput, setNewCapInput] = useState('30');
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
        bunkCountInput: String(z.bunkCount),
        capacityInput: String(z.capacity),
      };
    }
    setDrafts(nextDrafts);
  }, [zones]);

  const newIsForeignDorm = isForeignDorm(newDeskId, newKind);

  function handleNewDeskOrKindChange(nextDesk: DeskId, nextKind: ZoneKind) {
    setNewDeskId(nextDesk);
    setNewKind(nextKind);
    const willBeFd = isForeignDorm(nextDesk, nextKind);
    const parsedBunks = parseNonNegativeInt(newBunksInput) ?? 0;
    const parsedCap = parseNonNegativeInt(newCapInput) ?? 0;

    if (!willBeFd) {
      setNewBunksInput('0');
      if (parsedCap < 1) {
        setNewCapInput('30');
      }
    } else if (parsedBunks < 0) {
      setNewBunksInput('0');
    }
  }

  async function handleAddZone() {
    const trimmed = newName.trim();
    const minCap = newIsForeignDorm ? 0 : 1;
    const parsedCap = parseNonNegativeInt(newCapInput);
    const parsedBunks = parseNonNegativeInt(newBunksInput) ?? 0;

    if (!trimmed || parsedCap === null || parsedCap < minCap) {
      setErrorMsg(
        newIsForeignDorm
          ? 'Please enter a valid dormitory name and bed count (0 or more).'
          : 'Please enter a valid zone name and bed count (at least 1).'
      );
      return;
    }

    setErrorMsg(null);
    setAdding(true);

    const bunkCount = newIsForeignDorm ? Math.max(0, parsedBunks) : 0;
    const finalCap = parsedCap;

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
      setNewBunksInput('0');
      setNewCapInput(newIsForeignDorm ? '0' : '30');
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

    const willBeFd = isForeignDorm(draft.deskId, draft.kind);
    const minCap = willBeFd ? 0 : 1;
    const parsedCap = parseNonNegativeInt(draft.capacityInput);
    const parsedBunks = parseNonNegativeInt(draft.bunkCountInput) ?? 0;

    if (parsedCap === null || parsedCap < minCap) {
      setErrorMsg(`Total beds must be at least ${minCap}.`);
      return;
    }

    const bunkCount = willBeFd ? Math.max(0, parsedBunks) : 0;
    const finalCap = parsedCap;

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
              value={newIsForeignDorm ? newBunksInput : '0'}
              min={0}
              max={500}
              disabled={!newIsForeignDorm}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setNewBunksInput('');
                  return;
                }
                const val = parseNonNegativeInt(raw);
                if (val !== null) {
                  setNewBunksInput(String(Math.min(500, val)));
                }
              }}
              onBlur={() => {
                const val = parseNonNegativeInt(newBunksInput) ?? 0;
                setNewBunksInput(String(Math.max(0, Math.min(500, val))));
              }}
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
              value={newCapInput}
              min={newIsForeignDorm ? 0 : 1}
              max={2000}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setNewCapInput('');
                  return;
                }
                const val = parseNonNegativeInt(raw);
                if (val !== null) {
                  const minCap = newIsForeignDorm ? 0 : 1;
                  setNewCapInput(String(Math.max(minCap, Math.min(2000, val))));
                }
              }}
              onBlur={() => {
                const minCap = newIsForeignDorm ? 0 : 1;
                const val = parseNonNegativeInt(newCapInput);
                const normalized =
                  val === null ? minCap : Math.max(minCap, Math.min(2000, val));
                setNewCapInput(String(normalized));
              }}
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
        {errorMsg ? (
          <div className="error-inline-box" style={{ marginTop: '12px' }}>
            {errorMsg}
          </div>
        ) : null}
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
                    bunkCountInput: String(zone.bunkCount),
                    capacityInput: String(zone.capacity),
                  };
                  const canEditBunks = isForeignDorm(draft.deskId, draft.kind);
                  const minCap = canEditBunks ? 0 : 1;
                  const parsedBunks = parseNonNegativeInt(draft.bunkCountInput) ?? 0;
                  const parsedCap = parseNonNegativeInt(draft.capacityInput) ?? minCap;
                  const previewBunks = canEditBunks ? Math.max(0, parsedBunks) : 0;
                  const previewTotal = canEditBunks
                    ? Math.max(0, parsedCap)
                    : Math.max(1, parsedCap);
                  const previewFloorCount = canEditBunks
                    ? Math.max(0, previewTotal - previewBunks * 2)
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
                            const nextIsFd = isForeignDorm(nextDesk, draft.kind);
                            const currentCap = parseNonNegativeInt(draft.capacityInput) ?? 0;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                deskId: nextDesk,
                                bunkCountInput: nextIsFd ? draft.bunkCountInput : '0',
                                capacityInput: nextIsFd
                                  ? draft.capacityInput
                                  : String(Math.max(1, currentCap)),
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
                            const nextIsFd = isForeignDorm(draft.deskId, nextKind);
                            const currentCap = parseNonNegativeInt(draft.capacityInput) ?? 0;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                kind: nextKind,
                                bunkCountInput: nextIsFd ? draft.bunkCountInput : '0',
                                capacityInput: nextIsFd
                                  ? draft.capacityInput
                                  : String(Math.max(1, currentCap)),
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
                          value={canEditBunks ? draft.bunkCountInput : '0'}
                          min={0}
                          max={500}
                          disabled={!canEditBunks}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              setDrafts((prev) => ({
                                ...prev,
                                [zone.id]: { ...draft, bunkCountInput: '' },
                              }));
                              return;
                            }
                            const val = parseNonNegativeInt(raw);
                            if (val !== null) {
                              setDrafts((prev) => ({
                                ...prev,
                                [zone.id]: {
                                  ...draft,
                                  bunkCountInput: String(Math.min(500, val)),
                                },
                              }));
                            }
                          }}
                          onBlur={() => {
                            const val = parseNonNegativeInt(draft.bunkCountInput) ?? 0;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                bunkCountInput: String(Math.max(0, Math.min(500, val))),
                              },
                            }));
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          className="inline-num"
                          value={draft.capacityInput}
                          min={minCap}
                          max={2000}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              setDrafts((prev) => ({
                                ...prev,
                                [zone.id]: { ...draft, capacityInput: '' },
                              }));
                              return;
                            }
                            const val = parseNonNegativeInt(raw);
                            if (val !== null) {
                              setDrafts((prev) => ({
                                ...prev,
                                [zone.id]: {
                                  ...draft,
                                  capacityInput: String(
                                    Math.max(minCap, Math.min(2000, val))
                                  ),
                                },
                              }));
                            }
                          }}
                          onBlur={() => {
                            const val = parseNonNegativeInt(draft.capacityInput);
                            const normalized =
                              val === null
                                ? minCap
                                : Math.max(minCap, Math.min(2000, val));
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                capacityInput: String(normalized),
                              },
                            }));
                          }}
                        />
                      </td>
                      <td>
                        {canEditBunks ? (
                          previewFloorCount > 0 ? (
                            <>
                              <strong>{previewFloorCount}</strong>{' '}
                              {`(${previewBunks + 1}–${previewBunks + previewFloorCount})`}
                            </>
                          ) : (
                            <strong>0</strong>
                          )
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
