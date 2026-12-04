import { isForeignDorm } from '@/features/desks/constants';
import type { SleepingSlotView, ZoneOccupancyStats, ZoneRecord } from '@/types/domain';

export function computeZoneOccupancyStats(
  zone: ZoneRecord,
  slots: SleepingSlotView[]
): ZoneOccupancyStats {
  const foreignDorm = isForeignDorm(zone.deskId, zone.kind);
  const bunkCount = foreignDorm ? Math.max(0, zone.bunkCount) : 0;
  const bunkBedsCount = bunkCount * 2;
  const total = foreignDorm
    ? Math.max(bunkBedsCount, zone.capacity)
    : Math.max(1, zone.capacity);
  const floorCount = foreignDorm ? total - bunkBedsCount : total;

  let occTotal = 0;
  let occBunk = 0;
  let occFloor = 0;

  for (const slot of slots) {
    if (slot.status === 'occupied') {
      occTotal += 1;
      if (slot.tier === 'lower' || slot.tier === 'upper') {
        occBunk += 1;
      } else if (foreignDorm) {
        occFloor += 1;
      }
    }
  }

  const effectiveTotal = slots.length > 0 ? slots.length : total;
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
