import { isForeignDorm } from '@/features/desks/constants';
import type { SleepingSlotView, ZoneOccupancyStats, ZoneRecord } from '@/types/domain';

export function computeZoneOccupancyStats(
  zone: ZoneRecord,
  slots: SleepingSlotView[]
): ZoneOccupancyStats {
  const foreignDorm = isForeignDorm(zone.deskId, zone.kind);
  const bunkCount = foreignDorm ? Math.max(0, zone.bunkCount) : 0;
  const maxBunkCapacity = bunkCount * 2;
  const total = foreignDorm
    ? Math.max(0, zone.capacity)
    : Math.max(1, zone.capacity);
  const effectiveTotal = slots.length > 0 ? slots.length : total;

  let slotBunkCount = 0;
  let slotFloorCount = 0;
  let occTotal = 0;
  let occBunk = 0;
  let occFloor = 0;

  for (const slot of slots) {
    if (foreignDorm) {
      if (slot.tier === 'lower' || slot.tier === 'upper') {
        slotBunkCount += 1;
      } else {
        slotFloorCount += 1;
      }
    }
    if (slot.status === 'occupied') {
      occTotal += 1;
      if (slot.tier === 'lower' || slot.tier === 'upper') {
        occBunk += 1;
      } else if (foreignDorm) {
        occFloor += 1;
      }
    }
  }

  const bunkBedsCount = foreignDorm
    ? slots.length > 0
      ? slotBunkCount
      : Math.min(effectiveTotal, maxBunkCapacity)
    : 0;
  const floorCount = foreignDorm
    ? slots.length > 0
      ? slotFloorCount
      : Math.max(0, effectiveTotal - maxBunkCapacity)
    : effectiveTotal;

  const freeTotal = Math.max(0, effectiveTotal - occTotal);
  const freeBunk = Math.max(0, bunkBedsCount - occBunk);
  const freeFloor = foreignDorm ? Math.max(0, floorCount - occFloor) : freeTotal;

  return {
    total: effectiveTotal,
    freeTotal,
    occTotal,
    bunkCount,
    bunkBedsCount,
    occBunk,
    freeBunk,
    floorCount,
    occFloor,
    freeFloor,
  };
}
