'use client';

import { useEffect, useState } from 'react';
import { DESKS } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import { exportTentSummaryExcel } from '@/features/reporting/excel';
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
  capacityInput: string;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return parseInt(trimmed, 10);
}

function allowsZeroCapacity(deskId: DeskId, kind: ZoneKind): boolean {
  return (deskId === 'foreign-female' || deskId === 'foreign-male') && kind === 'dorm';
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
      const st = computeZoneOccupancyStats(z, slotsByZone[z.id] ?? []);
      nextDrafts[z.id] = {
        name: z.name,
        deskId: z.deskId,
        kind: z.kind,
        capacityInput: String(st.total),
      };
    }
    setDrafts(nextDrafts);
  }, [zones, slotsByZone]);

  const newAllowsZero = allowsZeroCapacity(newDeskId, newKind);

  function handleNewDeskOrKindChange(nextDesk: DeskId, nextKind: ZoneKind) {
    setNewDeskId(nextDesk);
    setNewKind(nextKind);
    const parsedCap = parseNonNegativeInt(newCapInput) ?? 0;
    if (!allowsZeroCapacity(nextDesk, nextKind) && parsedCap < 1) {
      setNewCapInput('30');
    }
  }

  async function handleAddZone() {
    const trimmed = newName.trim();
    const minCap = newAllowsZero ? 0 : 1;
    const parsedCap = parseNonNegativeInt(newCapInput);

    if (!trimmed || parsedCap === null || parsedCap < minCap) {
      setErrorMsg(
        newAllowsZero
          ? 'Please enter a valid dormitory name and bed count (0 or more).'
          : 'Please enter a valid zone name and bed count (at least 1).'
      );
      return;
    }

    setErrorMsg(null);
    setAdding(true);

    try {
      const res = await fetch('/api/admin/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          deskId: newDeskId,
          kind: newKind,
          bunkCount: 0,
          capacity: parsedCap,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to add zone.');
        setAdding(false);
        return;
      }

      setNewName('');
      setNewCapInput(newAllowsZero ? '0' : '30');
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

    const minCap = allowsZeroCapacity(draft.deskId, draft.kind) ? 0 : 1;
    const parsedCap = parseNonNegativeInt(draft.capacityInput);

    if (parsedCap === null || parsedCap < minCap) {
      setErrorMsg(`Total beds must be at least ${minCap}.`);
      return;
    }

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
          bunkCount: 0,
          capacity: parsedCap,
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
          <h2>Tent &amp; Bed Configuration</h2>
          <p>
            Add or remove zones, set total beds (B-01, B-02, ...), and click Save
            on each row to sync.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cta-excel"
            onClick={() => exportTentSummaryExcel(zones, slotsByZone)}
          >
            ⬇ Tent Summary (Excel)
          </button>
          <button
            type="button"
            className="cta-blue"
            onClick={onSwitchToDataOverview}
          >
            Check Tent Data →
          </button>
        </div>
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
          <div>
            <label className="field-label" id="newZoneCapLabel">
              Total Beds
            </label>
            <input
              type="number"
              className="input-ctrl"
              id="newZoneCap"
              value={newCapInput}
              min={newAllowsZero ? 0 : 1}
              max={2000}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setNewCapInput('');
                  return;
                }
                const val = parseNonNegativeInt(raw);
                if (val !== null) {
                  const minCap = newAllowsZero ? 0 : 1;
                  setNewCapInput(String(Math.max(minCap, Math.min(2000, val))));
                }
              }}
              onBlur={() => {
                const minCap = newAllowsZero ? 0 : 1;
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
                <th>Total Beds</th>
                <th>Remaining</th>
                <th style={{ width: '130px' }}>Actions</th>
              </tr>
            </thead>
            <tbody id="adminEditorBody">
              {zones.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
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
                    capacityInput: String(stats.total),
                  };
                  const minCap = allowsZeroCapacity(draft.deskId, draft.kind)
                    ? 0
                    : 1;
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
                            const nextMin = allowsZeroCapacity(nextDesk, draft.kind)
                              ? 0
                              : 1;
                            const currentCap =
                              parseNonNegativeInt(draft.capacityInput) ?? 0;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                deskId: nextDesk,
                                capacityInput: String(Math.max(nextMin, currentCap)),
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
                            const nextMin = allowsZeroCapacity(draft.deskId, nextKind)
                              ? 0
                              : 1;
                            const currentCap =
                              parseNonNegativeInt(draft.capacityInput) ?? 0;
                            setDrafts((prev) => ({
                              ...prev,
                              [zone.id]: {
                                ...draft,
                                kind: nextKind,
                                capacityInput: String(Math.max(nextMin, currentCap)),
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
                          aria-label={`Total beds for ${draft.name}`}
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
