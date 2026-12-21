import type { DeskId, SleepingSlotView, ZoneKind, ZoneRecord } from '@/types/domain';

export interface GeneratedSlotDescriptor {
  slotKey: string;
  label: string;
  shortNum: string;
  tier: 'standard' | 'lower' | 'upper' | 'floor';
  bunkIndex: number | null;
  floorNumber: number | null;
  sortOrder: number;
}

export interface ZoneSlotLayout {
  slots: GeneratedSlotDescriptor[];
  bunkCount: number;
  bunkBedsCount: number;
  floorCount: number;
  total: number;
}

export function computeZoneSlotLayout(
  deskId: DeskId,
  kind: ZoneKind,
  _bunkCountInput: number,
  capacityInput: number
): ZoneSlotLayout {
  const allowsZero =
    (deskId === 'foreign-female' || deskId === 'foreign-male') && kind === 'dorm';
  const minCap = allowsZero ? 0 : 1;
  const rawCap = Number.isFinite(capacityInput) ? capacityInput : minCap;
  const total = Math.max(minCap, Math.floor(rawCap));
  const slots: GeneratedSlotDescriptor[] = [];

  for (let b = 1; b <= total; b++) {
    const pad = b < 10 ? `0${b}` : String(b);
    slots.push({
      slotKey: `S-${b}`,
      label: `B-${pad}`,
      shortNum: `B-${pad}`,
      tier: 'standard',
      bunkIndex: null,
      floorNumber: b,
      sortOrder: b,
    });
  }

  return {
    slots,
    bunkCount: 0,
    bunkBedsCount: 0,
    floorCount: total,
    total,
  };
}

export function getSlotDisplayLabel(
  zone: ZoneRecord,
  slots: SleepingSlotView[],
  slotKey: string
): string {
  const found = slots.find((s) => s.slotKey === slotKey);
  if (found) return found.label;
  const fallback = computeZoneSlotLayout(zone.deskId, zone.kind, zone.bunkCount, zone.capacity);
  return fallback.slots.find((s) => s.slotKey === slotKey)?.label ?? slotKey;
}
