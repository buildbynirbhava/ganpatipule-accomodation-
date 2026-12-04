import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const WORKSTATION_ID_COOKIE = 'gp_workstation_id';
export const DESK_SESSION_COOKIE = 'gp_desk_session';
export const SESSION_TTL_HOURS = 12;

function getCookieSecret(): string {
  const explicit = process.env.WORKSTATION_COOKIE_SECRET?.trim();
  if (explicit && explicit.length >= 16 && !explicit.includes('replace-with')) {
    return explicit;
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return crypto
      .createHmac('sha256', serviceKey)
      .update('gp-workstation-cookie-key-v1')
      .digest('hex');
  }
  throw new Error('MISSING_SUPABASE_ENV: WORKSTATION_COOKIE_SECRET or SUPABASE_SERVICE_ROLE_KEY is required.');
}

function signPayload(payload: string): string {
  const sig = crypto
    .createHmac('sha256', getCookieSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedPayload(signed: string | undefined): string | null {
  if (!signed) return null;
  const lastDot = signed.lastIndexOf('.');
  if (lastDot <= 0) return null;

  const payload = signed.slice(0, lastDot);
  const sig = signed.slice(lastDot + 1);
  const expectedSig = crypto
    .createHmac('sha256', getCookieSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  return payload;
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function readWorkstationCookie(): Promise<string | null> {
  const store = await cookies();
  const raw = store.get(WORKSTATION_ID_COOKIE)?.value;
  return verifySignedPayload(raw);
}

export async function readDeskSessionTokenCookie(): Promise<string | null> {
  const store = await cookies();
  return store.get(DESK_SESSION_COOKIE)?.value ?? null;
}

export function buildWorkstationCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  };
}

export function signWorkstationId(workstationId: string): string {
  return signPayload(workstationId);
}
