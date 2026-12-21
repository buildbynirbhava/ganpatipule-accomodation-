import { isForeignDorm } from '@/features/desks/constants';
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
  bunkCountInput: number,
  capacityInput: number,
  floorCountInput?: number
): ZoneSlotLayout {
  if (isForeignDorm(deskId, kind)) {
    const bunks = Math.max(
      0,
      Math.floor(Number.isFinite(bunkCountInput) ? bunkCountInput : 0)
    );
    const maxBunkCapacity = bunks * 2;
    const rawCap = Number.isFinite(capacityInput) ? capacityInput : maxBunkCapacity;
    const total = Math.max(0, Math.floor(rawCap));
    const hasExplicitFloor =
      floorCountInput !== undefined && Number.isFinite(floorCountInput);
    const floorCount = hasExplicitFloor
      ? Math.max(0, Math.min(total, Math.floor(floorCountInput)))
      : Math.max(0, total - maxBunkCapacity);
    const activeBunkBeds = hasExplicitFloor
      ? Math.max(0, total - floorCount)
      : Math.min(total, maxBunkCapacity);
    const slots: GeneratedSlotDescriptor[] = [];
    let sortOrder = 0;

    let bunkIdx = 0;
    let createdBunkBeds = 0;
    while (createdBunkBeds < activeBunkBeds) {
      bunkIdx += 1;
      sortOrder += 1;
      slots.push({
        slotKey: `L-${bunkIdx}`,
        label: `L${bunkIdx}`,
        shortNum: `L${bunkIdx}`,
        tier: 'lower',
        bunkIndex: bunkIdx,
        floorNumber: null,
        sortOrder,
      });
      createdBunkBeds += 1;
      if (createdBunkBeds >= activeBunkBeds) break;

      sortOrder += 1;
      slots.push({
        slotKey: `U-${bunkIdx}`,
        label: `U${bunkIdx}`,
        shortNum: `U${bunkIdx}`,
        tier: 'upper',
        bunkIndex: bunkIdx,
        floorNumber: null,
        sortOrder,
      });
      createdBunkBeds += 1;
    }

    for (let f = 0; f < floorCount; f++) {
      const floorNum = bunks + 1 + f;
      sortOrder += 1;
      slots.push({
        slotKey: `F-${floorNum}`,
        label: `Floor ${floorNum}`,
        shortNum: String(floorNum),
        tier: 'floor',
        bunkIndex: null,
        floorNumber: floorNum,
        sortOrder,
      });
    }

    return {
      slots,
      bunkCount: bunks,
      bunkBedsCount: activeBunkBeds,
      floorCount,
      total,
    };
  }

  const total = Math.max(1, Math.floor(capacityInput || 30));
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
