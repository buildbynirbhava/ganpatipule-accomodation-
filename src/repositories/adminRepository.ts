import 'server-only';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import { computeZoneSlotLayout } from '@/features/accommodation/slots';
import { isForeignDorm } from '@/features/desks/constants';
import type { DeskId, ZoneKind } from '@/types/domain';

export async function upsertZoneRpc(params: {
  adminUserId: string;
  campId: string;
  zoneId: string | null;
  name: string;
  deskId: DeskId;
  kind: ZoneKind;
  bunkCount: number;
  floorCount?: number;
  capacity: number;
}): Promise<{ zone_id: string; is_new: boolean }> {
  const db = getSupabaseServiceClient();
  const isFd = isForeignDorm(params.deskId, params.kind);

  let { data, error } = await db.rpc('upsert_zone_atomic', {
    p_admin_user_id: params.adminUserId,
    p_camp_id: params.campId,
    p_zone_id: params.zoneId,
    p_name: params.name,
    p_desk_id: params.deskId,
    p_kind: params.kind,
    p_bunk_count: params.bunkCount,
    p_capacity: params.capacity,
  });

  let usedZeroFallback = false;

  // If DB still has old CHECK (capacity >= 1), create/update with capacity=1 first
  // and deactivate all slots below so active slots = 0 (representing 0 total beds).
  if (
    error &&
    isFd &&
    params.capacity === 0 &&
    (error.message.includes('zones_capacity_check') ||
      error.message.includes('violates check constraint'))
  ) {
    const retry = await db.rpc('upsert_zone_atomic', {
      p_admin_user_id: params.adminUserId,
      p_camp_id: params.campId,
      p_zone_id: params.zoneId,
      p_name: params.name,
      p_desk_id: params.deskId,
      p_kind: params.kind,
      p_bunk_count: params.bunkCount,
      p_capacity: 1,
    });
    data = retry.data;
    error = retry.error;
    usedZeroFallback = !error;
  }

  if (error) {
    throw new Error(error.message);
  }

  const res = data as { zone_id: string; is_new: boolean };

  // Synchronize exact Foreign Dormitory bed count & active slots (0, partial e.g. 4 with 53 bunks, or > bunks*2)
  // even if migration 007_allow_zero_foreign_dorm_capacity.sql has not been applied in Supabase yet.
  if (isFd) {
    const { data: savedZone } = await db
      .from('zones')
      .select('capacity, bunk_count')
      .eq('id', res.zone_id)
      .maybeSingle();

    const needsSync =
      usedZeroFallback ||
      params.floorCount !== undefined ||
      (savedZone &&
        (savedZone.capacity !== params.capacity ||
          savedZone.bunk_count !== params.bunkCount));

    if (needsSync) {
      const layout = computeZoneSlotLayout(
        params.deskId,
        params.kind,
        params.bunkCount,
        params.capacity,
        params.floorCount
      );
      const expectedKeys = new Set(layout.slots.map((s) => s.slotKey));

      const { data: occupiedRows, error: occErr } = await db
        .from('bed_assignments')
        .select('slot_id, sleeping_slots!inner(slot_key)')
        .eq('zone_id', res.zone_id)
        .eq('status', 'occupied');

      if (occErr) throw new Error(occErr.message);

      const orphaned = (occupiedRows ?? []).filter((r) => {
        const ss = r.sleeping_slots as unknown as { slot_key: string } | null;
        return ss && !expectedKeys.has(ss.slot_key);
      });

      if (orphaned.length > 0) {
        throw new Error(
          `CANNOT_REMOVE_OCCUPIED_BEDS: ${orphaned.length} occupied bed(s) would be removed by this bed count.`
        );
      }

      const { error: capUpdateErr } = await db
        .from('zones')
        .update({
          bunk_count: layout.bunkCount,
          capacity: layout.total,
          updated_at: new Date().toISOString(),
        })
        .eq('id', res.zone_id);

      if (capUpdateErr) {
        if (
          params.capacity === 0 &&
          (capUpdateErr.message.includes('zones_capacity_check') ||
            capUpdateErr.message.includes('violates check constraint'))
        ) {
          // Persist minimum DB constraint capacity=1 while setting 0 active sleeping slots
          const { error: fallbackCapErr } = await db
            .from('zones')
            .update({
              bunk_count: layout.bunkCount,
              capacity: 1,
              updated_at: new Date().toISOString(),
            })
            .eq('id', res.zone_id);
          if (fallbackCapErr) throw new Error(fallbackCapErr.message);
        } else {
          throw new Error(capUpdateErr.message);
        }
      }

      const { data: existingSlots, error: slotsFetchErr } = await db
        .from('sleeping_slots')
        .select('id, slot_key, is_active')
        .eq('zone_id', res.zone_id);

      if (slotsFetchErr) throw new Error(slotsFetchErr.message);

      const slotsToDeactivate = (existingSlots ?? [])
        .filter((s) => s.is_active && !expectedKeys.has(s.slot_key))
        .map((s) => s.id);

      if (slotsToDeactivate.length > 0) {
        const { error: deactivateErr } = await db
          .from('sleeping_slots')
          .update({ is_active: false })
          .in('id', slotsToDeactivate);

        if (deactivateErr) throw new Error(deactivateErr.message);

        const { error: statusDeleteErr } = await db
          .from('bed_slot_status')
          .delete()
          .in('slot_id', slotsToDeactivate);

        if (statusDeleteErr) throw new Error(statusDeleteErr.message);
      }

      if (layout.slots.length > 0) {
        const upsertedRows = layout.slots.map((s) => ({
          camp_id: params.campId,
          zone_id: res.zone_id,
          slot_key: s.slotKey,
          label: s.label,
          short_num: s.shortNum,
          tier: s.tier,
          bunk_index: s.bunkIndex,
          floor_number: s.floorNumber,
          sort_order: s.sortOrder,
          is_active: true,
        }));

        const { data: syncedSlots, error: upsertSlotsErr } = await db
          .from('sleeping_slots')
          .upsert(upsertedRows, { onConflict: 'zone_id,slot_key' })
          .select('id, slot_key');

        if (upsertSlotsErr) throw new Error(upsertSlotsErr.message);

        const syncedIds = (syncedSlots ?? []).map((s) => s.id);
        const { data: existingStatusRows } = await db
          .from('bed_slot_status')
          .select('slot_id')
          .in('slot_id', syncedIds);

        const existingStatusSet = new Set(
          (existingStatusRows ?? []).map((r) => r.slot_id)
        );
        const missingStatusRows = (syncedSlots ?? [])
          .filter((s) => !existingStatusSet.has(s.id))
          .map((s) => ({
            slot_id: s.id,
            camp_id: params.campId,
            desk_id: params.deskId,
            zone_id: res.zone_id,
            slot_key: s.slot_key,
            occupancy_status: 'available' as const,
            change_tag: null,
          }));

        if (missingStatusRows.length > 0) {
          const { error: insertStatusErr } = await db
            .from('bed_slot_status')
            .insert(missingStatusRows);
          if (insertStatusErr) throw new Error(insertStatusErr.message);
        }
      }
    }
  }

  return res;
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
