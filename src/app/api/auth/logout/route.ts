import { NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv } from '@/lib/supabase/config';
import {
  ADMIN_SESSION_COOKIE,
  buildAdminExpiryCookieOptions,
} from '@/lib/auth/adminSessionCookie';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST() {
  try {
    const env = getPublicSupabaseEnv();
    if (!env) {
      return NextResponse.json({ ok: true });
    }

    const cookieStore = await cookies();
    const pendingCookies: Array<{ name: string; value: string; options: CookieOptions }> = [];

    const supabase = createServerClient(env.url, env.anonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>
        ) {
          pendingCookies.push(...cookiesToSet);
        },
      },
    });

    await supabase.auth.signOut();

    const response = NextResponse.json({ ok: true });
    for (const c of pendingCookies) {
      response.cookies.set(c.name, c.value, c.options);
    }
    response.cookies.set(
      ADMIN_SESSION_COOKIE,
      '',
      buildAdminExpiryCookieOptions(0)
    );
    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
