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

  it('generates foreign dorm slots with L/U bunks and floor beds starting after last bunk', () => {
    const layout = computeZoneSlotLayout('foreign-female', 'dorm', 30, 100);
    expect(layout.total).toBe(100);
    expect(layout.bunkCount).toBe(30);
    expect(layout.bunkBedsCount).toBe(60);
    expect(layout.floorCount).toBe(40);
    expect(layout.slots).toHaveLength(100);

    expect(layout.slots[0]).toMatchObject({
      slotKey: 'L-1',
      label: 'L1',
      tier: 'lower',
      bunkIndex: 1,
    });
    expect(layout.slots[1]).toMatchObject({
      slotKey: 'U-1',
      label: 'U1',
      tier: 'upper',
      bunkIndex: 1,
    });
    expect(layout.slots[60]).toMatchObject({
      slotKey: 'F-31',
      label: 'Floor 31',
      shortNum: '31',
      tier: 'floor',
      floorNumber: 31,
    });
    expect(layout.slots[99]).toMatchObject({
      slotKey: 'F-70',
      label: 'Floor 70',
      shortNum: '70',
      tier: 'floor',
      floorNumber: 70,
    });
  });

  it('supports partial active beds without forcing bunks * 2 (e.g. 53 bunks with 4 beds)', () => {
    const layout = computeZoneSlotLayout('foreign-male', 'dorm', 53, 4);
    expect(layout.total).toBe(4);
    expect(layout.bunkCount).toBe(53);
    expect(layout.bunkBedsCount).toBe(4);
    expect(layout.floorCount).toBe(0);
    expect(layout.slots).toHaveLength(4);
    expect(layout.slots.map((s) => s.slotKey)).toEqual(['L-1', 'U-1', 'L-2', 'U-2']);
  });

  it('supports 0 beds even when bunks exist (e.g. 53 bunks with 0 beds)', () => {
    const layout = computeZoneSlotLayout('foreign-male', 'dorm', 53, 0);
    expect(layout.total).toBe(0);
    expect(layout.bunkCount).toBe(53);
    expect(layout.bunkBedsCount).toBe(0);
    expect(layout.floorCount).toBe(0);
    expect(layout.slots).toHaveLength(0);
  });

  it('supports explicit bunk beds + floor beds without multiplying bunks by 2', () => {
    const layout = computeZoneSlotLayout('foreign-male', 'dorm', 53, 14, 10);
    expect(layout.total).toBe(14);
    expect(layout.bunkCount).toBe(53);
    expect(layout.bunkBedsCount).toBe(4);
    expect(layout.floorCount).toBe(10);
    expect(layout.slots).toHaveLength(14);
    expect(layout.slots.slice(0, 4).map((s) => s.slotKey)).toEqual([
      'L-1',
      'U-1',
      'L-2',
      'U-2',
    ]);
    expect(layout.slots[4]).toMatchObject({
      slotKey: 'F-54',
      label: 'Floor 54',
      tier: 'floor',
    });
    expect(layout.slots[13]).toMatchObject({
      slotKey: 'F-63',
      label: 'Floor 63',
      tier: 'floor',
    });
  });
});

describe('computeZoneOccupancyStats', () => {
  it('computes bunk and floor occupancy counts accurately for foreign dorms', () => {
    const zone: ZoneRecord = {
      id: 'z-dorm-f1',
      campId: 'camp-1',
      deskId: 'foreign-female',
      name: 'Dormitory F1',
      kind: 'dorm',
      bunkCount: 2,
      capacity: 6,
      displayOrder: 1,
    };

    const layout = computeZoneSlotLayout('foreign-female', 'dorm', 2, 6);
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
        s.slotKey === 'L-1' || s.slotKey === 'U-1' || s.slotKey === 'F-3'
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
      bunkCount: 2,
      bunkBedsCount: 4,
      occBunk: 2,
      freeBunk: 2,
      floorCount: 2,
      occFloor: 1,
      freeFloor: 1,
    });
  });

  it('computes 0 and partial stats accurately when bunks = 53 and capacity = 0 or 4', () => {
    const zeroZone: ZoneRecord = {
      id: 'z-dorm-zero',
      campId: 'camp-1',
      deskId: 'foreign-male',
      name: 'St. Thomas',
      kind: 'dorm',
      bunkCount: 53,
      capacity: 0,
      displayOrder: 24,
    };

    expect(computeZoneOccupancyStats(zeroZone, [])).toEqual({
      total: 0,
      freeTotal: 0,
      occTotal: 0,
      bunkCount: 53,
      bunkBedsCount: 0,
      occBunk: 0,
      freeBunk: 0,
      floorCount: 0,
      occFloor: 0,
      freeFloor: 0,
    });

    const partialZone: ZoneRecord = {
      ...zeroZone,
      capacity: 4,
    };

    expect(computeZoneOccupancyStats(partialZone, [])).toEqual({
      total: 4,
      freeTotal: 4,
      occTotal: 0,
      bunkCount: 53,
      bunkBedsCount: 4,
      occBunk: 0,
      freeBunk: 4,
      floorCount: 0,
      occFloor: 0,
      freeFloor: 0,
    });
  });
});
