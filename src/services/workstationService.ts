import 'server-only';
import { getActiveCamp } from '@/repositories/campRepository';
import {
  enterDeskSessionRpc,
  leaveDeskSessionRpc,
  touchDeskSession,
  validateDeskSessionByTokenHash,
  type SessionValidationResult,
  type ValidatedDeskSession,
} from '@/repositories/workstationRepository';
import {
  generateSessionToken,
  hashSessionToken,
  readDeskSessionTokenCookie,
  readWorkstationCookie,
  SESSION_TTL_HOURS,
} from '@/lib/auth/workstationCookie';
import type { DeskId } from '@/types/domain';

export async function validateCurrentWorkstationSession(): Promise<SessionValidationResult> {
  const rawToken = await readDeskSessionTokenCookie();
  if (!rawToken) {
    return { valid: false, session: null, revokedByTakeover: false };
  }
  const tokenHash = hashSessionToken(rawToken);
  return validateDeskSessionByTokenHash(tokenHash);
}

export async function requireActiveVolunteerSession(): Promise<{
  session: ValidatedDeskSession;
  tokenHash: string;
}> {
  const rawToken = await readDeskSessionTokenCookie();
  if (!rawToken) {
    throw new Error('SESSION_INVALID_OR_EXPIRED');
  }
  const tokenHash = hashSessionToken(rawToken);
  const result = await validateDeskSessionByTokenHash(tokenHash);
  if (!result.valid || !result.session) {
    if (result.revokedByTakeover) {
      throw new Error('SESSION_REVOKED_TAKEOVER');
    }
    throw new Error('SESSION_INVALID_OR_EXPIRED');
  }

  return { session: result.session, tokenHash };
}

export async function enterDeskWorkstation(params: {
  deskId: DeskId;
  deviceName: string;
  userAgentSummary: string;
  confirmTakeover: boolean;
}) {
  const camp = await getActiveCamp();
  const existingWsId = await readWorkstationCookie();

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  const rpcResult = await enterDeskSessionRpc({
    campId: camp.id,
    deskId: params.deskId,
    workstationId: existingWsId,
    deviceName: params.deviceName,
    userAgentSummary: params.userAgentSummary,
    tokenHash,
    expiresAtIso: expiresAt.toISOString(),
    confirmTakeover: params.confirmTakeover,
  });

  if (rpcResult.status === 'conflict') {
    return {
      outcome: 'conflict' as const,
      conflict: rpcResult,
    };
  }

  return {
    outcome: 'entered' as const,
    rawToken,
    expiresAt,
    workstationId: rpcResult.workstation_id,
    deskId: rpcResult.desk_id,
    deskLabel: rpcResult.desk_label,
    didTakeover: rpcResult.did_takeover,
    loggedOutDeviceName: rpcResult.logged_out_device_name,
  };
}

export async function leaveCurrentWorkstationSession(): Promise<void> {
  const rawToken = await readDeskSessionTokenCookie();
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  await leaveDeskSessionRpc(tokenHash);
}

export async function heartbeatCurrentWorkstationSession(): Promise<SessionValidationResult> {
  const validation = await validateCurrentWorkstationSession();
  if (validation.valid && validation.session) {
    await touchDeskSession(validation.session.sessionId, validation.session.workstationId);
  }
  return validation;
}
