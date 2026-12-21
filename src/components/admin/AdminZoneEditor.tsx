'use client';

import { useEffect, useState } from 'react';
import { DESKS, isForeignDorm } from '@/features/desks/constants';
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
  bunkCountInput: string;
  bunkBedsInput: string;
  floorCountInput: string;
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
  const [newBunkBedsInput, setNewBunkBedsInput] = useState('0');
  const [newFloorInput, setNewFloorInput] = useState('0');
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
        bunkCountInput: String(z.bunkCount),
        bunkBedsInput: String(st.bunkBedsCount),
        floorCountInput: String(st.floorCount),
        capacityInput: String(st.total),
      };
    }
    setDrafts(nextDrafts);
  }, [zones, slotsByZone]);

  const newIsForeignDorm = isForeignDorm(newDeskId, newKind);

  function handleNewDeskOrKindChange(nextDesk: DeskId, nextKind: ZoneKind) {
    setNewDeskId(nextDesk);
    setNewKind(nextKind);
    const willBeFd = isForeignDorm(nextDesk, nextKind);
    const parsedCap = parseNonNegativeInt(newCapInput) ?? 0;

    if (!willBeFd) {
      setNewBunksInput('0');
      setNewBunkBedsInput('0');
      setNewFloorInput('0');
      if (parsedCap < 1) {
        setNewCapInput('30');
      }
    } else {
      const bb = Math.max(0, parseNonNegativeInt(newBunkBedsInput) ?? 0);
      const fb = Math.max(0, parseNonNegativeInt(newFloorInput) ?? 0);
      setNewCapInput(String(bb + fb));
    }
  }

  async function handleAddZone() {
    const trimmed = newName.trim();
    const minCap = newIsForeignDorm ? 0 : 1;
    const parsedCap = parseNonNegativeInt(newCapInput);
    const parsedBunks = parseNonNegativeInt(newBunksInput) ?? 0;
    const parsedFloor = parseNonNegativeInt(newFloorInput) ?? 0;
    const parsedBunkBeds = parseNonNegativeInt(newBunkBedsInput) ?? 0;
    const computedCap = newIsForeignDorm ? parsedBunkBeds + parsedFloor : parsedCap;

    if (!trimmed || computedCap === null || computedCap < minCap) {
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

    try {
      const res = await fetch('/api/admin/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          deskId: newDeskId,
          kind: newKind,
          bunkCount,
          ...(newIsForeignDorm ? { floorCount: Math.max(0, parsedFloor) } : {}),
          capacity: computedCap,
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
      setNewBunkBedsInput('0');
      setNewFloorInput('0');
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
    const parsedBunkBeds = parseNonNegativeInt(draft.bunkBedsInput) ?? 0;
    const parsedFloor = parseNonNegativeInt(draft.floorCountInput) ?? 0;
    const finalCap = willBeFd ? parsedBunkBeds + parsedFloor : parsedCap;

    if (finalCap === null || finalCap < minCap) {
      setErrorMsg(`Total beds must be at least ${minCap}.`);
      return;
    }

    const bunkCount = willBeFd ? Math.max(0, parsedBunks) : 0;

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
          ...(willBeFd ? { floorCount: Math.max(0, parsedFloor) } : {}),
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
          <div
            id="newZoneBunkWrap"
            style={{ opacity: newIsForeignDorm ? 1 : 0.45 }}
          >
            <label className="field-label">Bunks</label>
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
                const val = Math.max(
                  0,
                  Math.min(500, parseNonNegativeInt(newBunksInput) ?? 0)
                );
                setNewBunksInput(String(val));
              }}
            />
          </div>
          {newIsForeignDorm ? (
            <div>
              <label className="field-label" htmlFor="newZoneBunkBeds">
                Bunk Beds
              </label>
              <input
                type="number"
                className="input-ctrl"
                id="newZoneBunkBeds"
                value={newBunkBedsInput}
                min={0}
                max={2000}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw === '') {
                    setNewBunkBedsInput('');
                    return;
                  }
                  const val = parseNonNegativeInt(raw);
                  if (val !== null) {
                    const clamped = Math.min(2000, val);
                    const floorVal = parseNonNegativeInt(newFloorInput) ?? 0;
                    setNewBunkBedsInput(String(clamped));
                    setNewCapInput(String(clamped + floorVal));
                  }
                }}
                onBlur={() => {
                  const val = Math.max(
                    0,
                    Math.min(2000, parseNonNegativeInt(newBunkBedsInput) ?? 0)
                  );
                  const floorVal = parseNonNegativeInt(newFloorInput) ?? 0;
                  setNewBunkBedsInput(String(val));
                  setNewCapInput(String(val + floorVal));
                }}
              />
            </div>
          ) : null}
          <div style={{ opacity: newIsForeignDorm ? 1 : 0.45 }}>
            <label className="field-label" htmlFor="newZoneFloorBeds">
              Floor Beds
            </label>
            <input
              type="number"
              className="input-ctrl"
              id="newZoneFloorBeds"
              value={newIsForeignDorm ? newFloorInput : '0'}
              min={0}
              max={2000}
              disabled={!newIsForeignDorm}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  setNewFloorInput('');
                  return;
                }
                const val = parseNonNegativeInt(raw);
                if (val !== null) {
                  const clamped = Math.min(2000, val);
                  const bunkBedsVal = parseNonNegativeInt(newBunkBedsInput) ?? 0;
                  setNewFloorInput(String(clamped));
                  setNewCapInput(String(bunkBedsVal + clamped));
                }
              }}
              onBlur={() => {
                const val = Math.max(
                  0,
                  Math.min(2000, parseNonNegativeInt(newFloorInput) ?? 0)
                );
                const bunkBedsVal = parseNonNegativeInt(newBunkBedsInput) ?? 0;
                setNewFloorInput(String(val));
                setNewCapInput(String(bunkBedsVal + val));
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
              value={
                newIsForeignDorm
                  ? String(
                      (parseNonNegativeInt(newBunkBedsInput) ?? 0) +
                        (parseNonNegativeInt(newFloorInput) ?? 0)
                    )
                  : newCapInput
              }
              min={newIsForeignDorm ? 0 : 1}
              max={2000}
              readOnly={newIsForeignDorm}
              style={newIsForeignDorm ? { background: '#f8fafc', fontWeight: 700 } : undefined}
              onChange={(e) => {
                if (newIsForeignDorm) return;
                const raw = e.target.value;
                if (raw === '') {
                  setNewCapInput('');
                  return;
                }
                const val = parseNonNegativeInt(raw);
                if (val !== null) {
                  setNewCapInput(String(Math.max(1, Math.min(2000, val))));
                }
              }}
              onBlur={() => {
                if (newIsForeignDorm) return;
                const val = parseNonNegativeInt(newCapInput);
                const normalized =
                  val === null ? 1 : Math.max(1, Math.min(2000, val));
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
                <th>Bunks</th>
                <th>Bunk Beds</th>
                <th>Floor Beds</th>
                <th>Total Beds</th>
                <th>Remaining</th>
                <th style={{ width: '130px' }}>Actions</th>
              </tr>
            </thead>
            <tbody id="adminEditorBody">
              {zones.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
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
                    bunkBedsInput: String(stats.bunkBedsCount),
                    floorCountInput: String(stats.floorCount),
                    capacityInput: String(stats.total),
                  };
                  const canEditBunks = isForeignDorm(draft.deskId, draft.kind);
                  const parsedBunks = parseNonNegativeInt(draft.bunkCountInput) ?? 0;
                  const parsedBunkBeds = parseNonNegativeInt(draft.bunkBedsInput) ?? 0;
                  const parsedFloor = parseNonNegativeInt(draft.floorCountInput) ?? 0;
                  const parsedCap = parseNonNegativeInt(draft.capacityInput) ?? 1;
                  const previewBunks = canEditBunks ? Math.max(0, parsedBunks) : 0;
                  const previewFloorCount = canEditBunks ? Math.max(0, parsedFloor) : 0;
                  const previewTotal = canEditBunks
                    ? Math.max(0, parsedBunkBeds) + previewFloorCount
                    : Math.max(1, parsedCap);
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
                                bunkBedsInput: nextIsFd ? draft.bunkBedsInput : '0',
                                floorCountInput: nextIsFd ? draft.floorCountInput : '0',
                                capacityInput: nextIsFd
                                  ? String(parsedBunkBeds + parsedFloor)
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
                                bunkBedsInput: nextIsFd ? draft.bunkBedsInput : '0',
                                floorCountInput: nextIsFd ? draft.floorCountInput : '0',
                                capacityInput: nextIsFd
                                  ? String(parsedBunkBeds + parsedFloor)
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
                        {canEditBunks ? (
                          <input
                            type="number"
                            className="inline-num"
                            aria-label={`Bunk beds for ${draft.name}`}
                            value={draft.bunkBedsInput}
                            min={0}
                            max={2000}
                            onChange={(e) => {
                              const raw = e.target.value;
                              if (raw === '') {
                                setDrafts((prev) => ({
                                  ...prev,
                                  [zone.id]: { ...draft, bunkBedsInput: '' },
                                }));
                                return;
                              }
                              const val = parseNonNegativeInt(raw);
                              if (val !== null) {
                                const clamped = Math.min(2000, val);
                                setDrafts((prev) => ({
                                  ...prev,
                                  [zone.id]: {
                                    ...draft,
                                    bunkBedsInput: String(clamped),
                                    capacityInput: String(clamped + previewFloorCount),
                                  },
                                }));
                              }
                            }}
                            onBlur={() => {
                              const val = Math.max(
                                0,
                                Math.min(2000, parseNonNegativeInt(draft.bunkBedsInput) ?? 0)
                              );
                              setDrafts((prev) => ({
                                ...prev,
                                [zone.id]: {
                                  ...draft,
                                  bunkBedsInput: String(val),
                                  capacityInput: String(val + previewFloorCount),
                                },
                              }));
                            }}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {canEditBunks ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <input
                              type="number"
                              className="inline-num"
                              aria-label={`Floor beds for ${draft.name}`}
                              value={draft.floorCountInput}
                              min={0}
                              max={2000}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === '') {
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [zone.id]: { ...draft, floorCountInput: '' },
                                  }));
                                  return;
                                }
                                const val = parseNonNegativeInt(raw);
                                if (val !== null) {
                                  const clamped = Math.min(2000, val);
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [zone.id]: {
                                      ...draft,
                                      floorCountInput: String(clamped),
                                      capacityInput: String(
                                        Math.max(0, parsedBunkBeds) + clamped
                                      ),
                                    },
                                  }));
                                }
                              }}
                              onBlur={() => {
                                const val = Math.max(
                                  0,
                                  Math.min(2000, parseNonNegativeInt(draft.floorCountInput) ?? 0)
                                );
                                setDrafts((prev) => ({
                                  ...prev,
                                  [zone.id]: {
                                    ...draft,
                                    floorCountInput: String(val),
                                    capacityInput: String(
                                      Math.max(0, parsedBunkBeds) + val
                                    ),
                                  },
                                }));
                              }}
                            />
                            {previewFloorCount > 0 ? (
                              <span style={{ fontSize: '0.75rem', color: '#475569', whiteSpace: 'nowrap' }}>
                                {`(${previewBunks + 1}–${previewBunks + previewFloorCount})`}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {canEditBunks ? (
                          <input
                            type="number"
                            className="inline-num"
                            aria-label={`Total beds for ${draft.name}`}
                            value={previewTotal}
                            readOnly
                            style={{ background: '#f8fafc', fontWeight: 700 }}
                          />
                        ) : (
                          <input
                            type="number"
                            className="inline-num"
                            value={draft.capacityInput}
                            min={1}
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
                                      Math.max(1, Math.min(2000, val))
                                    ),
                                  },
                                }));
                              }
                            }}
                            onBlur={() => {
                              const val = parseNonNegativeInt(draft.capacityInput);
                              const normalized =
                                val === null ? 1 : Math.max(1, Math.min(2000, val));
                              setDrafts((prev) => ({
                                ...prev,
                                [zone.id]: {
                                  ...draft,
                                  capacityInput: String(normalized),
                                },
                              }));
                            }}
                          />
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
