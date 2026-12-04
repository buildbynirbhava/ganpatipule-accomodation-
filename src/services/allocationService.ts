import 'server-only';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import { requireActiveVolunteerSession } from '@/services/workstationService';
import { formatTimestampIST } from '@/lib/utils/format';
import type { ReleaseReason } from '@/types/domain';

export async function allocateBedsServer(params: {
  zoneId: string;
  slotKeys: string[];
  repName: string;
  repId: string;
  category: string;
}) {
  const { tokenHash } = await requireActiveVolunteerSession();
  const db = getSupabaseServiceClient();

  const { data, error } = await db.rpc('allocate_beds_atomic', {
    p_session_token_hash: tokenHash,
    p_zone_id: params.zoneId,
    p_slot_keys: params.slotKeys,
    p_rep_name: params.repName,
    p_rep_id: params.repId,
    p_category: params.category,
  });

  if (error) {
    throw new Error(error.message);
  }

  const res = data as {
    group_id: string;
    zone_id: string;
    zone_name: string;
    slot_labels: string[];
    allocated_at: string;
  };

  return {
    groupId: res.group_id,
    zoneId: res.zone_id,
    zoneName: res.zone_name,
    slotLabels: res.slot_labels,
    allocatedAt: formatTimestampIST(res.allocated_at),
  };
}

export async function releaseBedServer(params: {
  zoneId: string;
  slotKey: string;
  reason: ReleaseReason;
}) {
  const { tokenHash } = await requireActiveVolunteerSession();
  const db = getSupabaseServiceClient();

  const { data, error } = await db.rpc('release_bed_atomic', {
    p_session_token_hash: tokenHash,
    p_zone_id: params.zoneId,
    p_slot_key: params.slotKey,
    p_reason: params.reason,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data as {
    assignment_id: string;
    zone_id: string;
    slot_key: string;
    slot_label: string;
    reason: ReleaseReason;
    released_at: string;
  };
}
