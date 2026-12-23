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

function isMissingReleaseBatchRpc(msg: string): boolean {
  return (
    msg.includes('Could not find the function') ||
    msg.includes('PGRST202') ||
    msg.includes('42883')
  );
}

export async function releaseBedServer(params: {
  zoneId: string;
  slotKeys: string[];
  reason: ReleaseReason;
}) {
  const { tokenHash } = await requireActiveVolunteerSession();
  const db = getSupabaseServiceClient();
  const uniqueKeys = Array.from(new Set(params.slotKeys));

  const { data, error } = await db.rpc('release_beds_atomic', {
    p_session_token_hash: tokenHash,
    p_zone_id: params.zoneId,
    p_slot_keys: uniqueKeys,
    p_reason: params.reason,
  });

  if (!error && data) {
    const res = data as {
      assignment_ids: string[];
      zone_id: string;
      slot_keys: string[];
      slot_labels: string[];
      reason: ReleaseReason;
      released_at: string;
    };
    return {
      assignmentIds: res.assignment_ids,
      zoneId: res.zone_id,
      slotKeys: res.slot_keys,
      slotLabels: res.slot_labels,
      reason: res.reason,
      releasedAt: res.released_at,
    };
  }

  if (error && !isMissingReleaseBatchRpc(error.message)) {
    throw new Error(error.message);
  }

  // Fallback to per-slot release_bed_atomic if migration 009_release_multiple_beds.sql is not yet applied
  const assignmentIds: string[] = [];
  const slotKeys: string[] = [];
  const slotLabels: string[] = [];
  let releasedAt = new Date().toISOString();

  for (const key of uniqueKeys) {
    const single = await db.rpc('release_bed_atomic', {
      p_session_token_hash: tokenHash,
      p_zone_id: params.zoneId,
      p_slot_key: key,
      p_reason: params.reason,
    });

    if (single.error) {
      throw new Error(single.error.message);
    }

    const r = single.data as {
      assignment_id: string;
      zone_id: string;
      slot_key: string;
      slot_label: string;
      reason: ReleaseReason;
      released_at: string;
    };
    assignmentIds.push(r.assignment_id);
    slotKeys.push(r.slot_key);
    slotLabels.push(r.slot_label);
    releasedAt = r.released_at;
  }

  return {
    assignmentIds,
    zoneId: params.zoneId,
    slotKeys,
    slotLabels,
    reason: params.reason,
    releasedAt,
  };
}
