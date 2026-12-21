import { getDeskObj, isForeignDorm } from '@/features/desks/constants';
import { computeZoneOccupancyStats } from '@/features/occupancy/stats';
import type { RepresentativeSummary, SleepingSlotView, ZoneRecord } from '@/types/domain';

function escapeXml(v: string | number | null | undefined): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildSpreadsheetXml(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const hXml =
    '<Row>' +
    headers
      .map((h) => `<Cell ss:StyleID="H"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
      .join('') +
    '</Row>';

  const bXml = rows
    .map(
      (r) =>
        '<Row>' +
        r
          .map(
            (c) =>
              `<Cell><Data ss:Type="${typeof c === 'number' ? 'Number' : 'String'}">${escapeXml(c)}</Data></Cell>`
          )
          .join('') +
        '</Row>'
    )
    .join('');

  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Styles><Style ss:ID="H"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#07132A" ss:Pattern="Solid"/></Style></Styles>
<Worksheet ss:Name="${escapeXml(sheetName)}"><Table>${hXml}${bXml}</Table></Worksheet></Workbook>`;
}

export function downloadSpreadsheetWorkbook(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const xml = buildSpreadsheetXml(sheetName, headers, rows);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportSingleZoneExcel(
  zone: ZoneRecord,
  reps: RepresentativeSummary[]
): void {
  const desk = getDeskObj(zone.deskId);
  const headers = [
    'Sr No',
    'Section',
    'Zone',
    'Representative Name',
    'ID / Phone',
    'Category',
    'Beds Count',
    'Bed Numbers',
    'Entered Timestamp',
  ];
  const rows: Array<Array<string | number>> = reps.length
    ? reps.map((r, i) => [
        i + 1,
        desk.label,
        zone.name,
        r.repName,
        r.repId,
        r.tag,
        r.beds.length,
        r.beds.join(', '),
        r.allocatedAt,
      ])
    : [[1, desk.label, zone.name, 'No representatives allotted', '', '', 0, '', '']];

  const filename = `${zone.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-representatives.xls`;
  downloadSpreadsheetWorkbook(filename, zone.name.slice(0, 30), headers, rows);
}

export function exportAllZonesExcel(
  zones: ZoneRecord[],
  slotsByZone: Record<string, SleepingSlotView[]>,
  repsByZone: Record<string, RepresentativeSummary[]>
): void {
  const headers = [
    'Section',
    'Zone',
    'Total Beds',
    'Remaining Beds',
    'Bunk Beds Free/Occ',
    'Floor Beds Free/Occ',
    'Representative Name',
    'ID / Phone',
    'Category',
    'Beds Count',
    'Bed Numbers',
    'Entered Timestamp',
  ];
  const rows: Array<Array<string | number>> = [];

  for (const z of zones) {
    const desk = getDeskObj(z.deskId);
    const stats = computeZoneOccupancyStats(z, slotsByZone[z.id] ?? []);
    const foreignDorm = isForeignDorm(z.deskId, z.kind);
    const bunkInfo = foreignDorm ? `${stats.freeBunk} / ${stats.occBunk}` : '—';
    const floorInfo = foreignDorm
      ? `${stats.freeFloor} / ${stats.occFloor}`
      : `${stats.freeTotal} / ${stats.occTotal}`;
    const reps = repsByZone[z.id] ?? [];

    if (reps.length === 0) {
      rows.push([
        desk.label,
        z.name,
        stats.total,
        stats.freeTotal,
        bunkInfo,
        floorInfo,
        '—',
        '—',
        '—',
        0,
        '—',
        '—',
      ]);
    } else {
      for (const r of reps) {
        rows.push([
          desk.label,
          z.name,
          stats.total,
          stats.freeTotal,
          bunkInfo,
          floorInfo,
          r.repName,
          r.repId,
          r.tag,
          r.beds.length,
          r.beds.join(', '),
          r.allocatedAt,
        ]);
      }
    }
  }

  downloadSpreadsheetWorkbook(
    'ganpatipule-seminar-all-tents.xls',
    'All Tents',
    headers,
    rows
  );
}

export function exportTentSummaryExcel(
  zones: ZoneRecord[],
  slotsByZone: Record<string, SleepingSlotView[]>
): void {
  const headers = [
    'Section',
    'Zone',
    'Total Beds',
    'Allocated',
    'Remaining',
  ];

  const rows: Array<Array<string | number>> = zones.map((z) => {
    const desk = getDeskObj(z.deskId);
    const stats = computeZoneOccupancyStats(z, slotsByZone[z.id] ?? []);
    return [
      desk.label,
      z.name,
      stats.total,
      stats.occTotal,
      stats.freeTotal,
    ];
  });

  downloadSpreadsheetWorkbook(
    'ganpatipule-seminar-tent-summary.xls',
    'Tent Summary',
    headers,
    rows
  );
}
