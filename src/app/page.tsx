import { cookies } from 'next/headers';
import { RoleEntryScreen } from '@/components/homepage/RoleEntryScreen';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { ADMIN_SESSION_COOKIE } from '@/lib/auth/adminSessionCookie';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ toastTitle?: string; toastBody?: string }>;
}) {
  const [sp, cookieStore] = await Promise.all([searchParams, cookies()]);
  const hasAdminCookies =
    cookieStore.has(ADMIN_SESSION_COOKIE) ||
    cookieStore.getAll().some((c) => c.name.startsWith('sb-'));

  let isAdminLoggedIn = false;
  if (hasAdminCookies) {
    try {
      const admin = await getVerifiedAdminSession();
      isAdminLoggedIn = Boolean(admin);
    } catch {
      isAdminLoggedIn = false;
    }
  }

  return (
    <RoleEntryScreen
      isAdminLoggedIn={isAdminLoggedIn}
      toastTitle={sp.toastTitle ?? null}
      toastBody={sp.toastBody ?? null}
    />
  );
}
