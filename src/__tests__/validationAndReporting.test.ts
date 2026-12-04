import { describe, expect, it } from 'vitest';
import {
  allocateBedsSchema,
  releaseBedSchema,
  updateMapPositionSchema,
  upsertZoneSchema,
} from '@/schemas/validation';
import { buildSpreadsheetXml } from '@/features/reporting/excel';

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

    const emptySlots = allocateBedsSchema.safeParse({
      zoneId: 'z-tent-1',
      slotKeys: [],
      repName: 'Sunita Deshmukh',
      repId: '9822011223',
      category: 'Standard Group',
    });
    expect(emptySlots.success).toBe(false);
  });

  it('rejects invalid release reasons', () => {
    const bad = releaseBedSchema.safeParse({
      zoneId: 'z-tent-1',
      slotKey: 'S-1',
      reason: 'other',
    });
    expect(bad.success).toBe(false);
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
});
