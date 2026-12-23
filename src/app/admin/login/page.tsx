import { redirect } from 'next/navigation';
import { AdminLoginClient } from '@/components/admin/AdminLoginClient';
import { SupabaseConfigError } from '@/components/shared/SupabaseConfigError';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { getPublicSupabaseEnv } from '@/lib/supabase/config';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const sp = await searchParams;

  if (!getPublicSupabaseEnv()) {
    return (
      <SupabaseConfigError
        error={{
          kind: 'missing_env',
          title: 'Supabase Configuration Required',
          message:
            'Supabase environment variables are not configured. Add your project credentials in .env.local (or Vercel Environment Variables).',
        }}
        backHref="/"
      />
    );
  }

  const admin = await getVerifiedAdminSession().catch(() => null);
  if (admin) {
    const target =
      sp.next && sp.next.startsWith('/admin') ? sp.next : '/admin/dashboard';
    redirect(target);
  }

  const initialError =
    sp.error === 'auth_callback_failed'
      ? 'Password recovery link is invalid or expired. Please request a new reset link.'
      : null;

  return <AdminLoginClient initialError={initialError} nextPath={sp.next ?? null} />;
}
