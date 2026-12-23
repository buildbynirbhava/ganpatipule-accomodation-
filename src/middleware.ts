import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { getPublicSupabaseEnv } from '@/lib/supabase/config';
import {
  ADMIN_SESSION_COOKIE,
  parseAdminSessionExpiryMs,
  withAdminCookieMaxAge,
} from '@/lib/auth/adminSessionCookie';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAdminPath = pathname === '/admin' || pathname.startsWith('/admin/');

  // Skip Supabase Auth network round-trip on non-admin routes for fast volunteer & homepage loads
  if (!isAdminPath) {
    return NextResponse.next({ request });
  }

  const env = getPublicSupabaseEnv();
  if (!env) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>
      ) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, withAdminCookieMaxAge(options))
        );
      },
    },
  });

  const isProtectedAdminRoute =
    pathname === '/admin' || pathname.startsWith('/admin/dashboard');

  if (isProtectedAdminRoute) {
    const expiryRaw = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const expiryMs = parseAdminSessionExpiryMs(expiryRaw);
    const sessionExpiredBy5DayRule =
      expiryRaw !== undefined && (expiryMs === null || Date.now() > expiryMs);

    const {
      data: { user },
    } = sessionExpiredBy5DayRule
      ? { data: { user: null } }
      : await supabase.auth.getUser();

    if (!user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/admin/login';
      loginUrl.searchParams.set('next', pathname);
      const redirectRes = NextResponse.redirect(loginUrl);
      if (sessionExpiredBy5DayRule) {
        redirectRes.cookies.delete(ADMIN_SESSION_COOKIE);
      }
      redirectRes.headers.set(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, private'
      );
      redirectRes.headers.set('Pragma', 'no-cache');
      return redirectRes;
    }
  }

  // Disable bfcache / HTTP caching for all admin pages so browser Back never exposes cached dashboard
  response.headers.set(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, private'
  );
  response.headers.set('Pragma', 'no-cache');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
