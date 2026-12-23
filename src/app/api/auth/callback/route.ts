import { NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv } from '@/lib/supabase/config';
import { createSignedAdminExpiryCookieValue } from '@/lib/auth/adminAuth';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  buildAdminExpiryCookieOptions,
  withAdminCookieMaxAge,
} from '@/lib/auth/adminSessionCookie';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/admin/dashboard';
  const safeNext = next.startsWith('/') ? next : '/admin/dashboard';

  const env = getPublicSupabaseEnv();
  if (code && env) {
    try {
      const cookieStore = await cookies();
      const pendingCookies: Array<{
        name: string;
        value: string;
        options: CookieOptions;
      }> = [];

      const supabase = createServerClient(env.url, env.anonKey, {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(
            cookiesToSet: Array<{
              name: string;
              value: string;
              options: CookieOptions;
            }>
          ) {
            pendingCookies.push(...cookiesToSet);
          },
        },
      });

      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const redirectRes = NextResponse.redirect(`${origin}${safeNext}`);
        for (const c of pendingCookies) {
          redirectRes.cookies.set(c.name, c.value, withAdminCookieMaxAge(c.options));
        }
        redirectRes.cookies.set(
          ADMIN_SESSION_COOKIE,
          createSignedAdminExpiryCookieValue(),
          buildAdminExpiryCookieOptions(ADMIN_SESSION_MAX_AGE_SECONDS)
        );
        return redirectRes;
      }
    } catch {
      // Fall through to login error redirect
    }
  }

  return NextResponse.redirect(`${origin}/admin/login?error=auth_callback_failed`);
}
