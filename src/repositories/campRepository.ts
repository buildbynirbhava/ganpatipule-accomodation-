import 'server-only';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import { DESKS } from '@/features/desks/constants';
import type {
  DeskId,
  DeskPresenceInfo,
  MapPositionRecord,
  ZoneRecord,
} from '@/types/domain';

export interface ActiveCampRow {
  id: string;
  slug: string;
  name: string;
}

export interface RawSlotRow {
  id: string;
  zone_id: string;
  slot_key: string;
  label: string;
  short_num: string;
  tier: 'standard' | 'lower' | 'upper' | 'floor';
  bunk_index: number | null;
  floor_number: number | null;
  sort_order: number;
}

export interface RawSlotStatusRow {
  slot_id: string;
  zone_id: string;
  slot_key: string;
  occupancy_status: 'available' | 'occupied';
  change_tag: 'mistake' | 'user-request' | null;
}

export interface RawAssignmentWithGroupRow {
  id: string;
  desk_id: DeskId;
  zone_id: string;
  slot_id: string;
  group_id: string;
  allocated_at: string;
  groups: {
    id: string;
    rep_name: string;
    rep_id_or_phone: string;
    category: string;
  } | null;
}

export interface CampSnapshotBundle {
  camp: ActiveCampRow;
  zones: ZoneRecord[];
  slots: RawSlotRow[];
  statuses: RawSlotStatusRow[];
  assignments: RawAssignmentWithGroupRow[];
  mapPositions: Record<string, MapPositionRecord>;
  deskPresence: Record<DeskId, DeskPresenceInfo>;
}

let cachedActiveCamp: { row: ActiveCampRow; expiresAt: number } | null = null;
let fastSnapshotRpcMissingUntil = 0;

function isMissingRpcFunctionError(msg: string): boolean {
  return (
    msg.includes('Could not find the function') ||
    msg.includes('PGRST202') ||
    msg.includes('42883')
  );
}

export async function getActiveCamp(): Promise<ActiveCampRow> {
  if (cachedActiveCamp && cachedActiveCamp.expiresAt > Date.now()) {
    return cachedActiveCamp.row;
  }

  const db = getSupabaseServiceClient();
  const { data, error } = await db
    .from('camps')
    .select('id, slug, name')
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error(
      'NO_ACTIVE_CAMP: No active camp record found in public.camps. Run seed migration 003_seed_camp_structure.sql.'
    );
  }

  cachedActiveCamp = { row: data, expiresAt: Date.now() + 60_000 };
  return data;
}

export async function getActiveZones(campId: string): Promise<ZoneRecord[]> {
  const db = getSupabaseServiceClient();
  const { data, error } = await db
    .from('zones')
    .select('id, camp_id, desk_id, name, kind, bunk_count, capacity, display_order')
    .eq('camp_id', campId)
    .eq('is_archived', false)
    .order('display_order', { ascending: true });

  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => ({
    id: row.id,
    campId: row.camp_id,
    deskId: row.desk_id as DeskId,
    name: row.name,
    kind: row.kind as 'tent' | 'dorm',
    bunkCount: row.bunk_count,
    capacity: row.capacity,
    displayOrder: row.display_order,
  }));
}

export async function getActiveSlots(campId: string): Promise<RawSlotRow[]> {
  const db = getSupabaseServiceClient();
  const pageSize = 1000;
  const selectCols =
    'id, zone_id, slot_key, label, short_num, tier, bunk_index, floor_number, sort_order';

  // Fetch first 2,000 slots in parallel (covers standard 1,970-slot layout in 1 round-trip)
  const [p0, p1] = await Promise.all([
    db
      .from('sleeping_slots')
      .select(selectCols)
      .eq('camp_id', campId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true })
      .range(0, pageSize - 1),
    db
      .from('sleeping_slots')
      .select(selectCols)
      .eq('camp_id', campId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true })
      .range(pageSize, pageSize * 2 - 1),
  ]);

  if (p0.error) throw new Error(p0.error.message);
  if (p1.error) throw new Error(p1.error.message);

  const b0 = (p0.data ?? []) as RawSlotRow[];
  const b1 = (p1.data ?? []) as RawSlotRow[];
  const allRows: RawSlotRow[] = [...b0, ...b1];

  let from = pageSize * 2;
  let lastLen = b1.length;
  while (lastLen >= pageSize) {
    const { data, error } = await db
      .from('sleeping_slots')
      .select(selectCols)
      .eq('camp_id', campId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(error.message);
    const batch = (data ?? []) as RawSlotRow[];
    allRows.push(...batch);
    lastLen = batch.length;
    from += pageSize;
  }

  return allRows;
}

export async function getSlotStatuses(campId: string): Promise<RawSlotStatusRow[]> {
  const db = getSupabaseServiceClient();
  const pageSize = 1000;
  const selectCols = 'slot_id, zone_id, slot_key, occupancy_status, change_tag';

  const [p0, p1] = await Promise.all([
    db
      .from('bed_slot_status')
      .select(selectCols)
      .eq('camp_id', campId)
      .order('slot_id', { ascending: true })
      .range(0, pageSize - 1),
    db
      .from('bed_slot_status')
      .select(selectCols)
      .eq('camp_id', campId)
      .order('slot_id', { ascending: true })
      .range(pageSize, pageSize * 2 - 1),
  ]);

  if (p0.error) throw new Error(p0.error.message);
  if (p1.error) throw new Error(p1.error.message);

  const b0 = (p0.data ?? []) as RawSlotStatusRow[];
  const b1 = (p1.data ?? []) as RawSlotStatusRow[];
  const allRows: RawSlotStatusRow[] = [...b0, ...b1];

  let from = pageSize * 2;
  let lastLen = b1.length;
  while (lastLen >= pageSize) {
    const { data, error } = await db
      .from('bed_slot_status')
      .select(selectCols)
      .eq('camp_id', campId)
      .order('slot_id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(error.message);
    const batch = (data ?? []) as RawSlotStatusRow[];
    allRows.push(...batch);
    lastLen = batch.length;
    from += pageSize;
  }

  return allRows;
}

export async function getOccupiedAssignmentsWithGroups(
  campId: string,
  deskIdFilter?: DeskId
): Promise<RawAssignmentWithGroupRow[]> {
  const db = getSupabaseServiceClient();
  const allRows: RawAssignmentWithGroupRow[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    let query = db
      .from('bed_assignments')
      .select(
        'id, desk_id, zone_id, slot_id, group_id, allocated_at, groups ( id, rep_name, rep_id_or_phone, category )'
      )
      .eq('camp_id', campId)
      .eq('status', 'occupied')
      .order('allocated_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (deskIdFilter) {
      query = query.eq('desk_id', deskIdFilter);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    const batch = (data ?? []) as unknown as RawAssignmentWithGroupRow[];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return allRows;
}

export async function getMapPositions(campId: string): Promise<Record<string, MapPositionRecord>> {
  const db = getSupabaseServiceClient();
  const { data, error } = await db
    .from('map_positions')
    .select('zone_id, pos_left, pos_top')
    .eq('camp_id', campId);

  if (error) throw new Error(error.message);

  const map: Record<string, MapPositionRecord> = {};
  for (const row of data ?? []) {
    map[row.zone_id] = {
      zoneId: row.zone_id,
      left: row.pos_left,
      top: row.pos_top,
    };
  }
  return map;
}

function formatDeskPresenceRows(
  rows: Array<{
    desk_id: string;
    active_workstation_id: string | null;
    active_device_name: string | null;
    started_at: string | null;
  }>,
  currentWorkstationId?: string | null
): Record<DeskId, DeskPresenceInfo> {
  const result = {} as Record<DeskId, DeskPresenceInfo>;
  for (const desk of DESKS) {
    result[desk.id] = {
      deskId: desk.id,
      activeWorkstationId: null,
      activeDeviceName: null,
      startedAt: null,
      isCurrentDevice: false,
    };
  }

  for (const row of rows) {
    const dId = row.desk_id as DeskId;
    if (result[dId]) {
      result[dId] = {
        deskId: dId,
        activeWorkstationId: row.active_workstation_id,
        activeDeviceName: row.active_device_name,
        startedAt: row.started_at,
        isCurrentDevice: Boolean(
          currentWorkstationId && row.active_workstation_id === currentWorkstationId
        ),
      };
    }
  }

  return result;
}

export async function getDeskPresenceMap(
  campId: string,
  currentWorkstationId?: string | null
): Promise<Record<DeskId, DeskPresenceInfo>> {
  const db = getSupabaseServiceClient();

  const nowIso = new Date().toISOString();
  const [{ data: expiredSessions }, { data, error }] = await Promise.all([
    db
      .from('desk_sessions')
      .select('id, desk_id, workstation_id')
      .eq('camp_id', campId)
      .eq('status', 'active')
      .lte('expires_at', nowIso),
    db
      .from('desk_presence')
      .select('desk_id, active_workstation_id, active_device_name, started_at')
      .eq('camp_id', campId),
  ]);

  if (error) throw new Error(error.message);

  if (expiredSessions && expiredSessions.length > 0) {
    const expiredIds = expiredSessions.map((s) => s.id);
    const expiredSet = new Set(expiredSessions.map((s) => s.desk_id));
    await Promise.all([
      db.from('desk_sessions').update({ status: 'expired' }).in('id', expiredIds),
      ...expiredSessions.map((s) =>
        db
          .from('desk_presence')
          .update({
            active_workstation_id: null,
            active_device_name: null,
            started_at: null,
            updated_at: nowIso,
          })
          .eq('desk_id', s.desk_id)
          .eq('active_workstation_id', s.workstation_id)
      ),
    ]);

    const cleanedRows = (data ?? []).map((row) =>
      expiredSet.has(row.desk_id)
        ? {
            ...row,
            active_workstation_id: null,
            active_device_name: null,
            started_at: null,
          }
        : row
    );
    return formatDeskPresenceRows(cleanedRows, currentWorkstationId);
  }

  return formatDeskPresenceRows(data ?? [], currentWorkstationId);
}

/**
 * Fetches the full camp snapshot in a single PostgreSQL RPC round-trip when
 * migration 005_fast_snapshot_rpc.sql is applied, with automatic fallback to
 * parallelized REST queries.
 */
export async function getCampSnapshotBundle(options: {
  piiDeskId?: DeskId | null;
  includeAllPii?: boolean;
  currentWorkstationId?: string | null;
  includeMapPositions?: boolean;
  includeSlots?: boolean;
}): Promise<CampSnapshotBundle> {
  const db = getSupabaseServiceClient();
  const shouldTryFastRpc =
    options.includeSlots !== false && Date.now() > fastSnapshotRpcMissingUntil;

  if (shouldTryFastRpc) {
    const { data: rpcData, error: rpcError } = await db.rpc(
      'get_camp_snapshot_json',
      {
        p_pii_desk_id: options.piiDeskId ?? null,
        p_include_all_pii: Boolean(options.includeAllPii),
      }
    );

    if (rpcError && isMissingRpcFunctionError(rpcError.message)) {
      fastSnapshotRpcMissingUntil = Date.now() + 5 * 60_000;
    }

    if (!rpcError && rpcData) {
    const payload = rpcData as {
      camp: ActiveCampRow;
      zones: Array<{
        id: string;
        camp_id: string;
        desk_id: DeskId;
        name: string;
        kind: 'tent' | 'dorm';
        bunk_count: number;
        capacity: number;
        display_order: number;
      }>;
      slots: RawSlotRow[];
      statuses: RawSlotStatusRow[];
      assignments: RawAssignmentWithGroupRow[];
      map_positions: Array<{ zone_id: string; pos_left: number; pos_top: number }>;
      desk_presence: Array<{
        desk_id: string;
        active_workstation_id: string | null;
        active_device_name: string | null;
        started_at: string | null;
      }>;
    };

    cachedActiveCamp = { row: payload.camp, expiresAt: Date.now() + 60_000 };

    const mapPositions: Record<string, MapPositionRecord> = {};
    for (const row of payload.map_positions ?? []) {
      mapPositions[row.zone_id] = {
        zoneId: row.zone_id,
        left: row.pos_left,
        top: row.pos_top,
      };
    }

    return {
      camp: payload.camp,
      zones: (payload.zones ?? []).map((row) => ({
        id: row.id,
        campId: row.camp_id,
        deskId: row.desk_id,
        name: row.name,
        kind: row.kind,
        bunkCount: row.bunk_count,
        capacity: row.capacity,
        displayOrder: row.display_order,
      })),
      slots: payload.slots ?? [],
      statuses: payload.statuses ?? [],
      assignments: payload.assignments ?? [],
      mapPositions,
      deskPresence: formatDeskPresenceRows(
        payload.desk_presence ?? [],
        options.currentWorkstationId
      ),
    };
    }
  }

  // Fallback to parallelized queries if 005_fast_snapshot_rpc.sql has not been applied yet
  const camp = await getActiveCamp();
  const [zones, slots, statuses, assignments, mapPositions, deskPresence] =
    await Promise.all([
      getActiveZones(camp.id),
      options.includeSlots === false ? Promise.resolve([]) : getActiveSlots(camp.id),
      getSlotStatuses(camp.id),
      options.includeAllPii
        ? getOccupiedAssignmentsWithGroups(camp.id)
        : options.piiDeskId
          ? getOccupiedAssignmentsWithGroups(camp.id, options.piiDeskId)
          : Promise.resolve([]),
      options.includeMapPositions ? getMapPositions(camp.id) : Promise.resolve({}),
      getDeskPresenceMap(camp.id, options.currentWorkstationId),
    ]);

  return {
    camp,
    zones,
    slots,
    statuses,
    assignments,
    mapPositions,
    deskPresence,
  };
}
