import 'server-only';
import {
  getActiveCamp,
  getActiveSlots,
  getActiveZones,
  getDeskPresenceMap,
  getMapPositions,
  getOccupiedAssignmentsWithGroups,
  getSlotStatuses,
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
  rawSlots: Awaited<ReturnType<typeof getActiveSlots>>,
  rawStatuses: Awaited<ReturnType<typeof getSlotStatuses>>,
  assignments: Awaited<ReturnType<typeof getOccupiedAssignmentsWithGroups>>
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

    slotsByZone[raw.zone_id].push({
      id: raw.id,
      zoneId: raw.zone_id,
      slotKey: raw.slot_key,
      label: raw.label,
      shortNum: raw.short_num,
      tier: raw.tier,
      bunkIndex: raw.bunk_index,
      floorNumber: raw.floor_number,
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

export async function getDeskGateSnapshot(
  currentWorkstationId?: string | null
): Promise<DeskGateSnapshot> {
  const camp = await getActiveCamp();
  const [zones, rawSlots, rawStatuses, deskPresence] = await Promise.all([
    getActiveZones(camp.id),
    getActiveSlots(camp.id),
    getSlotStatuses(camp.id),
    getDeskPresenceMap(camp.id, currentWorkstationId),
  ]);

  const slotsByZone = buildSlotsByZone(zones, rawSlots, rawStatuses, []);

  return {
    campId: camp.id,
    campName: camp.name,
    zones,
    slotsByZone,
    deskPresence,
  };
}

export async function getVolunteerWorkspaceSnapshot(
  session: ValidatedDeskSession
): Promise<VolunteerWorkspaceSnapshot> {
  const camp = await getActiveCamp();
  const [zones, rawSlots, rawStatuses, ownDeskAssignments, mapPositions, deskPresence] =
    await Promise.all([
      getActiveZones(camp.id),
      getActiveSlots(camp.id),
      getSlotStatuses(camp.id),
      // Strict desk-level authorization: ONLY load guest/group PII for the volunteer's own active desk
      getOccupiedAssignmentsWithGroups(camp.id, session.deskId),
      getMapPositions(camp.id),
      getDeskPresenceMap(camp.id, session.workstationId),
    ]);

  const slotsByZone = buildSlotsByZone(zones, rawSlots, rawStatuses, ownDeskAssignments);

  return {
    campId: camp.id,
    campName: camp.name,
    activeDeskId: session.deskId,
    workstationId: session.workstationId,
    deviceName: session.deviceName,
    zones,
    slotsByZone,
    mapPositions,
    deskPresence,
  };
}

export async function getAdminDashboardSnapshot(
  admin: VerifiedAdminSession
): Promise<AdminDashboardSnapshot> {
  const camp = await getActiveCamp();
  const [zones, rawSlots, rawStatuses, allAssignments, deskPresence] = await Promise.all([
    getActiveZones(camp.id),
    getActiveSlots(camp.id),
    getSlotStatuses(camp.id),
    getOccupiedAssignmentsWithGroups(camp.id),
    getDeskPresenceMap(camp.id, null),
  ]);

  const slotsByZone = buildSlotsByZone(zones, rawSlots, rawStatuses, allAssignments);
  const representativesByZone: Record<string, RepresentativeSummary[]> = {};

  for (const z of zones) {
    const groupMap = new Map<string, RepresentativeSummary>();
    const zoneSlots = slotsByZone[z.id] ?? [];
    const slotById = new Map(zoneSlots.map((s) => [s.id, s]));

    for (const a of allAssignments) {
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
    campId: camp.id,
    campName: camp.name,
    adminEmail: admin.email,
    zones,
    slotsByZone,
    representativesByZone,
    deskPresence,
  };
}
