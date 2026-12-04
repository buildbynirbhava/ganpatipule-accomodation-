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

  if (error) throw new Error(error.message);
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
