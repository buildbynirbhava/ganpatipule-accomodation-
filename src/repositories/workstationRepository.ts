import 'server-only';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import type { DeskId } from '@/types/domain';

export interface ValidatedDeskSession {
  sessionId: string;
  campId: string;
  deskId: DeskId;
  workstationId: string;
  deviceName: string;
  expiresAt: string;
}

export interface SessionValidationResult {
  valid: boolean;
  session: ValidatedDeskSession | null;
  revokedByTakeover: boolean;
  notificationTitle?: string;
  notificationMessage?: string;
}

export async function validateDeskSessionByTokenHash(
  tokenHash: string
): Promise<SessionValidationResult> {
  const db = getSupabaseServiceClient();
  const { data: sessionRow, error } = await db
    .from('desk_sessions')
    .select('id, camp_id, desk_id, workstation_id, status, revoked_reason, expires_at, workstations ( device_name )')
    .eq('session_token_hash', tokenHash)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!sessionRow) {
    return { valid: false, session: null, revokedByTakeover: false };
  }

  const now = new Date();
  const expiresAt = new Date(sessionRow.expires_at);

  if (sessionRow.status === 'active' && expiresAt > now) {
    const ws = sessionRow.workstations as unknown as { device_name: string } | null;
    return {
      valid: true,
      revokedByTakeover: false,
      session: {
        sessionId: sessionRow.id,
        campId: sessionRow.camp_id,
        deskId: sessionRow.desk_id as DeskId,
        workstationId: sessionRow.workstation_id,
        deviceName: ws?.device_name ?? 'Counter Device',
        expiresAt: sessionRow.expires_at,
      },
    };
  }

  if (sessionRow.status === 'active' && expiresAt <= now) {
    await db
      .from('desk_sessions')
      .update({ status: 'expired' })
      .eq('id', sessionRow.id);
    return { valid: false, session: null, revokedByTakeover: false };
  }

  if (sessionRow.status === 'revoked' && sessionRow.revoked_reason === 'takeover') {
    const { data: notif } = await db
      .from('notifications')
      .select('id, title, message')
      .eq('target_workstation_id', sessionRow.workstation_id)
      .eq('desk_id', sessionRow.desk_id)
      .eq('kind', 'desk_takeover')
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (notif) {
      await db.from('notifications').update({ is_read: true }).eq('id', notif.id);
    }

    return {
      valid: false,
      session: null,
      revokedByTakeover: true,
      notificationTitle: notif?.title ?? 'Desk Logged Out',
      notificationMessage:
        notif?.message ??
        'Another operator has entered this desk. You have been logged out from this desk.',
    };
  }

  return { valid: false, session: null, revokedByTakeover: false };
}

export async function enterDeskSessionRpc(params: {
  campId: string;
  deskId: DeskId;
  workstationId: string | null;
  deviceName: string;
  userAgentSummary: string;
  tokenHash: string;
  expiresAtIso: string;
  confirmTakeover: boolean;
}) {
  const db = getSupabaseServiceClient();
  const { data, error } = await db.rpc('enter_desk_session_atomic', {
    p_camp_id: params.campId,
    p_desk_id: params.deskId,
    p_workstation_id: params.workstationId,
    p_device_name: params.deviceName,
    p_user_agent_summary: params.userAgentSummary,
    p_token_hash: params.tokenHash,
    p_expires_at: params.expiresAtIso,
    p_confirm_takeover: params.confirmTakeover,
  });

  if (error) throw new Error(error.message);
  return data as
    | {
        status: 'conflict';
        desk_id: DeskId;
        desk_label: string;
        active_device_name: string;
        started_at: string;
      }
    | {
        status: 'entered';
        session_id: string;
        workstation_id: string;
        desk_id: DeskId;
        desk_label: string;
        did_takeover: boolean;
        logged_out_device_name: string | null;
      };
}

export async function leaveDeskSessionRpc(tokenHash: string): Promise<void> {
  const db = getSupabaseServiceClient();
  const { error } = await db.rpc('leave_desk_session_atomic', {
    p_session_token_hash: tokenHash,
  });
  if (error) throw new Error(error.message);
}

export async function touchDeskSession(sessionId: string, workstationId: string): Promise<void> {
  const db = getSupabaseServiceClient();
  const nowIso = new Date().toISOString();
  await Promise.all([
    db.from('desk_sessions').update({ last_seen_at: nowIso }).eq('id', sessionId).eq('status', 'active'),
    db.from('workstations').update({ last_seen_at: nowIso }).eq('id', workstationId),
  ]);
}
