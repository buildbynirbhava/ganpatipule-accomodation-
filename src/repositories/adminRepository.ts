import 'server-only';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import type { DeskId, ZoneKind } from '@/types/domain';

export async function upsertZoneRpc(params: {
  adminUserId: string;
  campId: string;
  zoneId: string | null;
  name: string;
  deskId: DeskId;
  kind: ZoneKind;
  bunkCount: number;
  capacity: number;
}): Promise<{ zone_id: string; is_new: boolean }> {
  const db = getSupabaseServiceClient();
  const { data, error } = await db.rpc('upsert_zone_atomic', {
    p_admin_user_id: params.adminUserId,
    p_camp_id: params.campId,
    p_zone_id: params.zoneId,
    p_name: params.name,
    p_desk_id: params.deskId,
    p_kind: params.kind,
    p_bunk_count: params.bunkCount,
    p_capacity: params.capacity,
  });

  if (error) {
    if (
      params.capacity === 0 &&
      (error.message.includes('zones_capacity_check') ||
        error.message.includes('violates check constraint'))
    ) {
      throw new Error(
        'Database migration 007_allow_zero_foreign_dorm_capacity.sql must be applied in Supabase SQL Editor to save 0 beds on Foreign Dormitories.'
      );
    }
    throw new Error(error.message);
  }
  return data as { zone_id: string; is_new: boolean };
}

export async function archiveZoneRpc(params: {
  adminUserId: string;
  campId: string;
  zoneId: string;
}): Promise<{ archived_zone_id: string; name: string }> {
  const db = getSupabaseServiceClient();
  const { data, error } = await db.rpc('archive_zone_atomic', {
    p_admin_user_id: params.adminUserId,
    p_camp_id: params.campId,
    p_zone_id: params.zoneId,
  });

  if (error) throw new Error(error.message);
  return data as { archived_zone_id: string; name: string };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function isMissingFunctionError(msg: string): boolean {
  return (
    msg.includes('Could not find the function') ||
    msg.includes('PGRST202') ||
    msg.includes('42883')
  );
}

export type AdminClearOccupancyParams =
  | {
      adminUserId: string;
      campId: string;
      mode: 'zones';
      zoneIds: string[];
    }
  | {
      adminUserId: string;
      campId: string;
      mode: 'groups';
      zoneId: string;
      groupIds: string[];
    }
  | {
      adminUserId: string;
      campId: string;
      mode: 'slots';
      zoneId: string;
      slotIds: string[];
    };

export async function clearAdminOccupancyRpc(
  params: AdminClearOccupancyParams
): Promise<{ releasedCount: number; clearedAt: string }> {
  const db = getSupabaseServiceClient();
  const rpcZoneIds = params.mode === 'zones' ? params.zoneIds : [params.zoneId];

  const { data, error } = await db.rpc('admin_clear_occupancy_atomic', {
    p_admin_user_id: params.adminUserId,
    p_camp_id: params.campId,
    p_mode: params.mode,
    p_zone_ids: rpcZoneIds,
    p_group_ids: params.mode === 'groups' ? params.groupIds : null,
    p_slot_ids: params.mode === 'slots' ? params.slotIds : null,
  });

  if (!error && data) {
    const res = data as { released_count: number; cleared_at: string };
    return {
      releasedCount: res.released_count ?? 0,
      clearedAt: res.cleared_at,
    };
  }

  if (error && !isMissingFunctionError(error.message)) {
    throw new Error(error.message);
  }

  // Fallback via service_role if migration 006_admin_clear_occupancy.sql is not yet applied
  const nowIso = new Date().toISOString();
  let releasedCount = 0;

  if (params.mode === 'zones') {
    const { data: releasedRows, error: assignErr } = await db
      .from('bed_assignments')
      .update({
        status: 'released',
        release_reason: null,
        released_at: nowIso,
      })
      .eq('camp_id', params.campId)
      .in('zone_id', params.zoneIds)
      .eq('status', 'occupied')
      .select('slot_id');

    if (assignErr) throw new Error(assignErr.message);
    releasedCount = releasedRows?.length ?? 0;

    const { error: statusErr } = await db
      .from('bed_slot_status')
      .update({
        occupancy_status: 'available',
        change_tag: null,
        updated_at: nowIso,
      })
      .eq('camp_id', params.campId)
      .in('zone_id', params.zoneIds);

    if (statusErr) throw new Error(statusErr.message);
  } else if (params.mode === 'groups') {
    const releasedSlotIds: string[] = [];
    for (const groupChunk of chunkArray(params.groupIds, 200)) {
      const { data: releasedRows, error: assignErr } = await db
        .from('bed_assignments')
        .update({
          status: 'released',
          release_reason: null,
          released_at: nowIso,
        })
        .eq('camp_id', params.campId)
        .eq('zone_id', params.zoneId)
        .in('group_id', groupChunk)
        .eq('status', 'occupied')
        .select('slot_id');

      if (assignErr) throw new Error(assignErr.message);
      for (const row of releasedRows ?? []) {
        releasedSlotIds.push(row.slot_id);
      }
    }

    releasedCount = releasedSlotIds.length;
    for (const slotChunk of chunkArray(releasedSlotIds, 200)) {
      const { error: statusErr } = await db
        .from('bed_slot_status')
        .update({
          occupancy_status: 'available',
          change_tag: null,
          updated_at: nowIso,
        })
        .eq('camp_id', params.campId)
        .in('slot_id', slotChunk);

      if (statusErr) throw new Error(statusErr.message);
    }
  } else {
    const releasedSlotIds: string[] = [];
    for (const slotChunk of chunkArray(params.slotIds, 200)) {
      const { data: releasedRows, error: assignErr } = await db
        .from('bed_assignments')
        .update({
          status: 'released',
          release_reason: null,
          released_at: nowIso,
        })
        .eq('camp_id', params.campId)
        .eq('zone_id', params.zoneId)
        .in('slot_id', slotChunk)
        .eq('status', 'occupied')
        .select('slot_id');

      if (assignErr) throw new Error(assignErr.message);
      for (const row of releasedRows ?? []) {
        releasedSlotIds.push(row.slot_id);
      }

      const { error: statusErr } = await db
        .from('bed_slot_status')
        .update({
          occupancy_status: 'available',
          change_tag: null,
          updated_at: nowIso,
        })
        .eq('camp_id', params.campId)
        .eq('zone_id', params.zoneId)
        .in('slot_id', slotChunk);

      if (statusErr) throw new Error(statusErr.message);
    }
    releasedCount = releasedSlotIds.length;
  }

  await db.from('audit_logs').insert({
    camp_id: params.campId,
    actor_type: 'admin',
    actor_id: params.adminUserId,
    zone_id: rpcZoneIds.length === 1 ? rpcZoneIds[0] : null,
    action: 'clear_occupancy',
    details: {
      mode: params.mode,
      zone_ids: rpcZoneIds,
      group_ids: params.mode === 'groups' ? params.groupIds : null,
      slot_ids: params.mode === 'slots' ? params.slotIds : null,
      released_count: releasedCount,
    },
  });

  return {
    releasedCount,
    clearedAt: nowIso,
  };
}
