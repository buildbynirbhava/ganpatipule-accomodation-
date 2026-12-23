import { describe, expect, it } from 'vitest';
import {
  allocateBedsSchema,
  clearOccupancySchema,
  releaseBedSchema,
  updateMapPositionSchema,
  upsertZoneSchema,
} from '@/schemas/validation';
import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  parseAdminSessionExpiryMs,
} from '@/lib/auth/adminSessionCookie';
import {
  buildSpreadsheetXml,
  exportTentSummaryExcel,
} from '@/features/reporting/excel';

describe('validation schemas', () => {
  it('validates group bed allocation payloads', () => {
    const ok = allocateBedsSchema.safeParse({
      zoneId: 'z-tent-1',
      slotKeys: ['S-1', 'S-2'],
      repName: 'Sunita Deshmukh',
      repId: '9822011223',
      category: 'Standard Group',
    });
    expect(ok.success).toBe(true);

    const okMinimal = allocateBedsSchema.safeParse({
      zoneId: 'z-tent-1',
      slotKeys: ['S-1', 'S-2'],
    });
    expect(okMinimal.success).toBe(true);
    if (okMinimal.success) {
      expect(okMinimal.data.repName).toBe('Walk-In Group');
      expect(okMinimal.data.repId).toBe('—');
      expect(okMinimal.data.category).toBe('Standard Group');
    }

    const emptySlots = allocateBedsSchema.safeParse({
      zoneId: 'z-tent-1',
      slotKeys: [],
      repName: 'Sunita Deshmukh',
      repId: '9822011223',
      category: 'Standard Group',
    });
    expect(emptySlots.success).toBe(false);
  });

  it('validates single and multiple bed release reasons and payloads', () => {
    const bad = releaseBedSchema.safeParse({
      zoneId: 'z-tent-1',
      slotKey: 'S-1',
      reason: 'other',
    });
    expect(bad.success).toBe(false);

    expect(
      releaseBedSchema.safeParse({
        zoneId: 'z-tent-1',
        slotKeys: ['S-1', 'S-2', 'S-3'],
        reason: 'mistake',
      }).success
    ).toBe(true);

    expect(
      releaseBedSchema.safeParse({
        zoneId: 'z-tent-1',
        slotKeys: [],
        reason: 'user-request',
      }).success
    ).toBe(false);
  });

  it('enforces 5-day admin session lifetime constant', () => {
    expect(ADMIN_SESSION_MAX_AGE_SECONDS).toBe(5 * 24 * 60 * 60);
    expect(parseAdminSessionExpiryMs('1798000000000.sig')).toBe(1798000000000);
    expect(parseAdminSessionExpiryMs('invalid.sig')).toBeNull();
  });

  it('enforces map coordinate boundaries [10..1040, 10..700]', () => {
    expect(
      updateMapPositionSchema.safeParse({ zoneId: 'z-tent-1', left: 500, top: 300 })
        .success
    ).toBe(true);
    expect(
      updateMapPositionSchema.safeParse({ zoneId: 'z-tent-1', left: 2000, top: 300 })
        .success
    ).toBe(false);
  });

  it('validates zone configuration limits', () => {
    expect(
      upsertZoneSchema.safeParse({
        name: 'Tent 26',
        deskId: 'indian-female',
        kind: 'tent',
        bunkCount: 0,
        capacity: 30,
      }).success
    ).toBe(true);

    expect(
      upsertZoneSchema.safeParse({
        name: '',
        deskId: 'indian-female',
        kind: 'tent',
        bunkCount: 0,
        capacity: 0,
      }).success
    ).toBe(false);

    expect(
      upsertZoneSchema.safeParse({
        name: 'St. Thomas',
        deskId: 'foreign-male',
        kind: 'dorm',
        bunkCount: 0,
        capacity: 0,
      }).success
    ).toBe(true);

    expect(
      upsertZoneSchema.safeParse({
        name: 'Mother Mary',
        deskId: 'foreign-female',
        kind: 'dorm',
        bunkCount: 0,
        capacity: 0,
      }).success
    ).toBe(true);

    expect(
      upsertZoneSchema.safeParse({
        name: 'Tent 21',
        deskId: 'foreign-male',
        kind: 'tent',
        bunkCount: 0,
        capacity: 0,
      }).success
    ).toBe(false);

    expect(
      upsertZoneSchema.safeParse({
        name: 'Indian Dorm',
        deskId: 'indian-male',
        kind: 'dorm',
        bunkCount: 0,
        capacity: 0,
      }).success
    ).toBe(false);
  });

  it('validates admin bulk and particular occupancy clear payloads', () => {
    expect(
      clearOccupancySchema.safeParse({
        mode: 'zones',
        zoneIds: ['z-tent-1', 'z-tent-2'],
      }).success
    ).toBe(true);

    expect(
      clearOccupancySchema.safeParse({
        mode: 'zones',
        zoneIds: [],
      }).success
    ).toBe(false);

    expect(
      clearOccupancySchema.safeParse({
        mode: 'groups',
        zoneId: 'z-tent-1',
        groupIds: ['11111111-1111-4111-8111-111111111111'],
      }).success
    ).toBe(true);

    expect(
      clearOccupancySchema.safeParse({
        mode: 'slots',
        zoneId: 'z-tent-1',
        slotIds: ['22222222-2222-4222-8222-222222222222'],
      }).success
    ).toBe(true);
  });
});

describe('Excel XML export', () => {
  it('escapes XML characters and builds valid SpreadsheetML markup', () => {
    const xml = buildSpreadsheetXml(
      'Tent & 01',
      ['Zone', 'Rep'],
      [['Tent <1>', 'A & B']]
    );
    expect(xml).toContain('ss:Name="Tent &amp; 01"');
    expect(xml).toContain('<Data ss:Type="String">Tent &lt;1&gt;</Data>');
    expect(xml).toContain('<Data ss:Type="String">A &amp; B</Data>');
  });

  it('builds 5-column Tent Summary headers and numeric cells cleanly', () => {
    expect(typeof exportTentSummaryExcel).toBe('function');
    const xml = buildSpreadsheetXml(
      'Tent Summary',
      ['Section', 'Zone', 'Total Beds', 'Allocated', 'Remaining'],
      [
        ['Indian Female', 'Tent 01', 30, 10, 20],
        ['Foreign Male', 'Dormitory M1', 100, 25, 75],
      ]
    );
    expect(xml).toContain('ss:Name="Tent Summary"');
    expect(xml).toContain('<Data ss:Type="String">Section</Data>');
    expect(xml).toContain('<Data ss:Type="String">Zone</Data>');
    expect(xml).toContain('<Data ss:Type="String">Total Beds</Data>');
    expect(xml).toContain('<Data ss:Type="String">Allocated</Data>');
    expect(xml).toContain('<Data ss:Type="String">Remaining</Data>');
    expect(xml).toContain('<Data ss:Type="Number">100</Data>');
    expect(xml).toContain('<Data ss:Type="Number">25</Data>');
    expect(xml).toContain('<Data ss:Type="Number">75</Data>');
  });
});
