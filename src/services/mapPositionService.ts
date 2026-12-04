import 'server-only';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import { requireActiveVolunteerSession } from '@/services/workstationService';

export async function updateMapPositionServer(params: {
  zoneId: string;
  left: number;
  top: number;
}) {
  const { tokenHash } = await requireActiveVolunteerSession();
  const db = getSupabaseServiceClient();

  const { error } = await db.rpc('update_map_position_atomic', {
    p_session_token_hash: tokenHash,
    p_zone_id: params.zoneId,
    p_pos_left: params.left,
    p_pos_top: params.top,
  });

  if (error) throw new Error(error.message);
}

export async function resetMapPositionsServer() {
  const { tokenHash } = await requireActiveVolunteerSession();
  const db = getSupabaseServiceClient();

  const { error } = await db.rpc('reset_map_positions_atomic', {
    p_session_token_hash: tokenHash,
  });

  if (error) throw new Error(error.message);
}
