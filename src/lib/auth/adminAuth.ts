import 'server-only';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  parseAdminSessionExpiryMs,
} from '@/lib/auth/adminSessionCookie';

export interface VerifiedAdminSession {
  userId: string;
  email: string;
  fullName: string;
  role: 'admin' | 'super_admin';
}

function getAdminCookieSecret(): string {
  const explicit = process.env.WORKSTATION_COOKIE_SECRET?.trim();
  if (explicit && explicit.length >= 16 && !explicit.includes('replace-with')) {
    return explicit;
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return crypto
      .createHmac('sha256', serviceKey)
      .update('gp-admin-session-key-v1')
      .digest('hex');
  }
  return 'gp-admin-fallback-secret';
}

export function createSignedAdminExpiryCookieValue(): string {
  const expiresAtMs = Date.now() + ADMIN_SESSION_MAX_AGE_SECONDS * 1000;
  const payload = String(expiresAtMs);
  const sig = crypto
    .createHmac('sha256', getAdminCookieSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySignedAdminExpiryCookie(raw: string | undefined): boolean {
  if (!raw) return false;
  const lastDot = raw.lastIndexOf('.');
  if (lastDot <= 0) return false;
  const payload = raw.slice(0, lastDot);
  const sig = raw.slice(lastDot + 1);

  const expectedSig = crypto
    .createHmac('sha256', getAdminCookieSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  const expiresAtMs = parseAdminSessionExpiryMs(payload);
  return expiresAtMs !== null && Date.now() <= expiresAtMs;
}

const adminProfileCache = new Map<
  string,
  { session: VerifiedAdminSession; expiresAt: number }
>();

export async function getVerifiedAdminSession(): Promise<VerifiedAdminSession | null> {
  const cookieStore = await cookies();
  const expiryCookie = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (expiryCookie && !verifySignedAdminExpiryCookie(expiryCookie)) {
    return null;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const cached = adminProfileCache.get(user.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.session;
  }

  const adminClient = getSupabaseServiceClient();
  const { data: profile, error: profileError } = await adminClient
    .from('admin_profiles')
    .select('user_id, email, full_name, role, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (profileError || !profile) {
    adminProfileCache.delete(user.id);
    return null;
  }

  const session: VerifiedAdminSession = {
    userId: profile.user_id,
    email: profile.email,
    fullName: profile.full_name ?? '',
    role: profile.role === 'super_admin' ? 'super_admin' : 'admin',
  };

  adminProfileCache.set(user.id, {
    session,
    expiresAt: Date.now() + 60_000,
  });

  return session;
}
