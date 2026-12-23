import { NextResponse } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv } from '@/lib/supabase/config';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
import { createSignedAdminExpiryCookieValue } from '@/lib/auth/adminAuth';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  buildAdminExpiryCookieOptions,
  withAdminCookieMaxAge,
} from '@/lib/auth/adminSessionCookie';
import { adminLoginSchema } from '@/schemas/validation';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = adminLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' },
        { status: 400 }
      );
    }

    const env = getPublicSupabaseEnv();
    if (!env) {
      throw new Error('MISSING_SUPABASE_ENV: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.');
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

    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message ?? 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const adminDb = getSupabaseServiceClient();
    const { data: profile, error: profileError } = await adminDb
      .from('admin_profiles')
      .select('user_id, email, role, is_active')
      .eq('user_id', data.user.id)
      .eq('is_active', true)
      .maybeSingle();

    if (profileError || !profile) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: 'This account is not authorized as an active Admin.' },
        { status: 403 }
      );
    }

    const response = NextResponse.json({
      ok: true,
      admin: {
        userId: profile.user_id,
        email: profile.email,
        role: profile.role,
      },
    });

    for (const c of pendingCookies) {
      response.cookies.set(c.name, c.value, withAdminCookieMaxAge(c.options));
    }
    response.cookies.set(
      ADMIN_SESSION_COOKIE,
      createSignedAdminExpiryCookieValue(),
      buildAdminExpiryCookieOptions(ADMIN_SESSION_MAX_AGE_SECONDS)
    );

    return response;
  } catch (err) {
    return handleApiError(err);
  }
}
