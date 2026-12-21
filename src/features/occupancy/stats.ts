import type { SleepingSlotView, ZoneOccupancyStats, ZoneRecord } from '@/types/domain';

export function computeZoneOccupancyStats(
  zone: ZoneRecord,
  slots: SleepingSlotView[]
): ZoneOccupancyStats {
  const allowsZero =
    (zone.deskId === 'foreign-female' || zone.deskId === 'foreign-male') &&
    zone.kind === 'dorm';
  const total = allowsZero ? Math.max(0, zone.capacity) : Math.max(1, zone.capacity);
  const effectiveTotal = slots.length > 0 ? slots.length : total;

  let occTotal = 0;
  for (const slot of slots) {
    if (slot.status === 'occupied') {
      occTotal += 1;
    }
  }

  const freeTotal = Math.max(0, effectiveTotal - occTotal);

  return {
    total: effectiveTotal,
    freeTotal,
    occTotal,
    bunkCount: 0,
    bunkBedsCount: 0,
    occBunk: 0,
    freeBunk: 0,
    floorCount: effectiveTotal,
    occFloor: 0,
    freeFloor: freeTotal,
  };
}
