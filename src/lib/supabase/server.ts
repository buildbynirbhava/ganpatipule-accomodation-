import 'server-only';
import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv } from './config';
import { withAdminCookieMaxAge } from '@/lib/auth/adminSessionCookie';

export async function createSupabaseServerClient() {
  const env = getPublicSupabaseEnv();
  if (!env) {
    throw new Error('MISSING_SUPABASE_ENV: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.');
  }

  const cookieStore = await cookies();

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>
      ) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, withAdminCookieMaxAge(options))
          );
        } catch {
          // Called inside a Server Component where mutating cookies is not allowed.
        }
      },
    },
  });
}
