import type { CookieOptions } from '@supabase/ssr';

export const ADMIN_SESSION_COOKIE = 'gp_admin_session_until';
export const ADMIN_SESSION_MAX_AGE_SECONDS = 5 * 24 * 60 * 60; // 5 days (432,000s)

export function withAdminCookieMaxAge(options: CookieOptions): CookieOptions {
  // Preserve explicit deletion (maxAge: 0) on sign-out
  if (options.maxAge === 0) {
    return options;
  }
  return {
    ...options,
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  };
}

export function parseAdminSessionExpiryMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const dotIdx = raw.indexOf('.');
  const numPart = dotIdx > 0 ? raw.slice(0, dotIdx) : raw;
  if (!/^\d+$/.test(numPart)) return null;
  const ms = Number(numPart);
  return Number.isFinite(ms) ? ms : null;
}

export function buildAdminExpiryCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  };
}
