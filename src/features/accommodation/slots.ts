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
  capacityInput: number
): ZoneSlotLayout {
  if (isForeignDorm(deskId, kind)) {
    const bunks = Math.max(
      0,
      Math.floor(Number.isFinite(bunkCountInput) ? bunkCountInput : 0)
    );
    const maxBunkCapacity = bunks * 2;
    const rawCap = Number.isFinite(capacityInput) ? capacityInput : maxBunkCapacity;
    const total = Math.max(0, Math.floor(rawCap));
    const activeBunkBeds = Math.min(total, maxBunkCapacity);
    const floorCount = Math.max(0, total - maxBunkCapacity);
    const slots: GeneratedSlotDescriptor[] = [];
    let sortOrder = 0;

    for (let k = 1; k <= bunks; k++) {
      if (slots.length >= activeBunkBeds) break;
      sortOrder += 1;
      slots.push({
        slotKey: `L-${k}`,
        label: `L${k}`,
        shortNum: `L${k}`,
        tier: 'lower',
        bunkIndex: k,
        floorNumber: null,
        sortOrder,
      });
      if (slots.length >= activeBunkBeds) break;
      sortOrder += 1;
      slots.push({
        slotKey: `U-${k}`,
        label: `U${k}`,
        shortNum: `U${k}`,
        tier: 'upper',
        bunkIndex: k,
        floorNumber: null,
        sortOrder,
      });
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
