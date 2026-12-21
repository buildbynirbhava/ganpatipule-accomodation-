import 'server-only';
import {
  getCampSnapshotBundle,
  type RawAssignmentWithGroupRow,
  type RawSlotRow,
  type RawSlotStatusRow,
} from '@/repositories/campRepository';
import { formatTimestampIST } from '@/lib/utils/format';
import type { ValidatedDeskSession } from '@/repositories/workstationRepository';
import type { VerifiedAdminSession } from '@/lib/auth/adminAuth';
import type {
  AdminDashboardSnapshot,
  DeskId,
  DeskPresenceInfo,
  RepresentativeSummary,
  SleepingSlotView,
  VolunteerWorkspaceSnapshot,
  ZoneRecord,
} from '@/types/domain';

export interface DeskGateSnapshot {
  campId: string;
  campName: string;
  zones: ZoneRecord[];
  slotsByZone: Record<string, SleepingSlotView[]>;
  deskPresence: Record<DeskId, DeskPresenceInfo>;
}

function buildSlotsByZone(
  zones: ZoneRecord[],
  rawSlots: RawSlotRow[],
  rawStatuses: RawSlotStatusRow[],
  assignments: RawAssignmentWithGroupRow[]
): Record<string, SleepingSlotView[]> {
  const statusMap = new Map(rawStatuses.map((s) => [s.slot_id, s]));
  const assignmentMap = new Map(assignments.map((a) => [a.slot_id, a]));

  const slotsByZone: Record<string, SleepingSlotView[]> = {};
  for (const z of zones) {
    slotsByZone[z.id] = [];
  }

  for (const raw of rawSlots) {
    if (!slotsByZone[raw.zone_id]) continue;
    const st = statusMap.get(raw.id);
    const assignment = assignmentMap.get(raw.id);
    const group = assignment?.groups ?? null;
    const seqNum = slotsByZone[raw.zone_id].length + 1;
    const padded = seqNum < 10 ? `0${seqNum}` : String(seqNum);
    const displayBed = raw.tier === 'standard' ? raw.label : `B-${padded}`;
    const displayShort = raw.tier === 'standard' ? raw.short_num : `B-${padded}`;

    slotsByZone[raw.zone_id].push({
      id: raw.id,
      zoneId: raw.zone_id,
      slotKey: raw.slot_key,
      label: displayBed,
      shortNum: displayShort,
      tier: 'standard',
      bunkIndex: null,
      floorNumber: raw.tier === 'standard' ? raw.floor_number : seqNum,
      sortOrder: raw.sort_order,
      status: st?.occupancy_status ?? (assignment ? 'occupied' : 'available'),
      changeTag: st?.change_tag ?? null,
      repName: group?.rep_name ?? '',
      repId: group?.rep_id_or_phone ?? '',
      tag: group?.category ?? '',
      allocatedAt: assignment ? formatTimestampIST(assignment.allocated_at) : '',
    });
  }

  return slotsByZone;
}

function normalizeZonesWithSlots(
  zones: ZoneRecord[],
  slotsByZone: Record<string, SleepingSlotView[]>
): ZoneRecord[] {
  return zones.map((z) => {
    const allowsZero =
      (z.deskId === 'foreign-female' || z.deskId === 'foreign-male') &&
      z.kind === 'dorm';
    if (allowsZero && z.capacity > 0 && (slotsByZone[z.id]?.length ?? 0) === 0) {
      return { ...z, capacity: 0 };
    }
    return z;
  });
}

export async function getDeskGateSnapshot(
  currentWorkstationId?: string | null
): Promise<DeskGateSnapshot> {
  const bundle = await getCampSnapshotBundle({
    piiDeskId: null,
    includeAllPii: false,
    currentWorkstationId,
    includeMapPositions: false,
  });

  const slotsByZone = buildSlotsByZone(
    bundle.zones,
    bundle.slots,
    bundle.statuses,
    []
  );
  const zones = normalizeZonesWithSlots(bundle.zones, slotsByZone);

  return {
    campId: bundle.camp.id,
    campName: bundle.camp.name,
    zones,
    slotsByZone,
    deskPresence: bundle.deskPresence,
  };
}

export async function getVolunteerWorkspaceSnapshot(
  session: ValidatedDeskSession
): Promise<VolunteerWorkspaceSnapshot> {
  const bundle = await getCampSnapshotBundle({
    piiDeskId: session.deskId,
    includeAllPii: false,
    currentWorkstationId: session.workstationId,
    includeMapPositions: true,
  });

  const slotsByZone = buildSlotsByZone(
    bundle.zones,
    bundle.slots,
    bundle.statuses,
    bundle.assignments
  );
  const zones = normalizeZonesWithSlots(bundle.zones, slotsByZone);

  return {
    campId: bundle.camp.id,
    campName: bundle.camp.name,
    activeDeskId: session.deskId,
    workstationId: session.workstationId,
    deviceName: session.deviceName,
    zones,
    slotsByZone,
    mapPositions: bundle.mapPositions,
    deskPresence: bundle.deskPresence,
  };
}

export async function getAdminDashboardSnapshot(
  admin: VerifiedAdminSession
): Promise<AdminDashboardSnapshot> {
  const bundle = await getCampSnapshotBundle({
    piiDeskId: null,
    includeAllPii: true,
    currentWorkstationId: null,
    includeMapPositions: false,
  });

  const slotsByZone = buildSlotsByZone(
    bundle.zones,
    bundle.slots,
    bundle.statuses,
    bundle.assignments
  );
  const zones = normalizeZonesWithSlots(bundle.zones, slotsByZone);
  const representativesByZone: Record<string, RepresentativeSummary[]> = {};

  for (const z of zones) {
    const groupMap = new Map<string, RepresentativeSummary>();
    const zoneSlots = slotsByZone[z.id] ?? [];
    const slotById = new Map(zoneSlots.map((s) => [s.id, s]));

    for (const a of bundle.assignments) {
      if (a.zone_id !== z.id || !a.groups) continue;
      const slot = slotById.get(a.slot_id);
      if (!slot) continue;

      const existing = groupMap.get(a.group_id);
      if (!existing) {
        groupMap.set(a.group_id, {
          groupId: a.group_id,
          repName: a.groups.rep_name,
          repId: a.groups.rep_id_or_phone,
          tag: a.groups.category,
          allocatedAt: formatTimestampIST(a.allocated_at),
          beds: [slot.label],
        });
      } else {
        existing.beds.push(slot.label);
      }
    }

    representativesByZone[z.id] = Array.from(groupMap.values());
  }

  return {
    campId: bundle.camp.id,
    campName: bundle.camp.name,
    adminEmail: admin.email,
    zones,
    slotsByZone,
    representativesByZone,
    deskPresence: bundle.deskPresence,
  };
}
