import { describe, expect, it } from 'vitest';
import { computeZoneSlotLayout } from '@/features/accommodation/slots';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import type { SleepingSlotView, ZoneRecord } from '@/types/domain';

describe('computeZoneSlotLayout', () => {
  it('generates standard tent slots B-01..B-30', () => {
    const layout = computeZoneSlotLayout('indian-female', 'tent', 0, 30);
    expect(layout.total).toBe(30);
    expect(layout.bunkCount).toBe(0);
    expect(layout.bunkBedsCount).toBe(0);
    expect(layout.floorCount).toBe(30);
    expect(layout.slots).toHaveLength(30);
    expect(layout.slots[0]).toMatchObject({
      slotKey: 'S-1',
      label: 'B-01',
      tier: 'standard',
    });
    expect(layout.slots[29]).toMatchObject({
      slotKey: 'S-30',
      label: 'B-30',
      tier: 'standard',
    });
  });

  it('generates sequential B-01..B-120 standard beds for dormitories too', () => {
    const layout = computeZoneSlotLayout('foreign-female', 'dorm', 0, 120);
    expect(layout.total).toBe(120);
    expect(layout.bunkCount).toBe(0);
    expect(layout.bunkBedsCount).toBe(0);
    expect(layout.floorCount).toBe(120);
    expect(layout.slots).toHaveLength(120);

    expect(layout.slots[0]).toMatchObject({
      slotKey: 'S-1',
      label: 'B-01',
      tier: 'standard',
      floorNumber: 1,
    });
    expect(layout.slots[119]).toMatchObject({
      slotKey: 'S-120',
      label: 'B-120',
      tier: 'standard',
      floorNumber: 120,
    });
  });

  it('supports 0 beds for foreign dormitories', () => {
    const layout = computeZoneSlotLayout('foreign-male', 'dorm', 0, 0);
    expect(layout.total).toBe(0);
    expect(layout.bunkCount).toBe(0);
    expect(layout.bunkBedsCount).toBe(0);
    expect(layout.floorCount).toBe(0);
    expect(layout.slots).toHaveLength(0);
  });
});

describe('computeZoneOccupancyStats', () => {
  it('computes occupied and remaining counts uniformly for dormitories and tents', () => {
    const zone: ZoneRecord = {
      id: 'z-dorm-f1',
      campId: 'camp-1',
      deskId: 'foreign-female',
      name: 'Mother Mary',
      kind: 'dorm',
      bunkCount: 0,
      capacity: 6,
      displayOrder: 1,
    };

    const layout = computeZoneSlotLayout('foreign-female', 'dorm', 0, 6);
    const slots: SleepingSlotView[] = layout.slots.map((s) => ({
      id: s.slotKey,
      zoneId: zone.id,
      slotKey: s.slotKey,
      label: s.label,
      shortNum: s.shortNum,
      tier: s.tier,
      bunkIndex: s.bunkIndex,
      floorNumber: s.floorNumber,
      sortOrder: s.sortOrder,
      status:
        s.slotKey === 'S-1' || s.slotKey === 'S-3' || s.slotKey === 'S-6'
          ? 'occupied'
          : 'available',
      changeTag: null,
      repName: '',
      repId: '',
      tag: '',
      allocatedAt: '',
    }));

    const stats = computeZoneOccupancyStats(zone, slots);
    expect(stats).toEqual({
      total: 6,
      freeTotal: 3,
      occTotal: 3,
      bunkCount: 0,
      bunkBedsCount: 0,
      occBunk: 0,
      freeBunk: 0,
      floorCount: 6,
      occFloor: 0,
      freeFloor: 3,
    });
  });

  it('computes 0 stats cleanly for 0-capacity foreign dorms', () => {
    const zeroZone: ZoneRecord = {
      id: 'z-dorm-zero',
      campId: 'camp-1',
      deskId: 'foreign-male',
      name: 'St. Thomas',
      kind: 'dorm',
      bunkCount: 0,
      capacity: 0,
      displayOrder: 24,
    };

    expect(computeZoneOccupancyStats(zeroZone, [])).toEqual({
      total: 0,
      freeTotal: 0,
      occTotal: 0,
      bunkCount: 0,
      bunkBedsCount: 0,
      occBunk: 0,
      freeBunk: 0,
      floorCount: 0,
      occFloor: 0,
      freeFloor: 0,
    });
  });
});
