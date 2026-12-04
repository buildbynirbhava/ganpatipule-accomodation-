import { redirect } from 'next/navigation';
import { AdminLoginClient } from '@/components/admin/AdminLoginClient';
import { SupabaseConfigError } from '@/components/shared/SupabaseConfigError';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { classifyDatabaseError, isSupabasePublicConfigured } from '@/lib/supabase/config';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const sp = await searchParams;

  if (isSupabasePublicConfigured()) {
    try {
      const admin = await getVerifiedAdminSession();
      if (admin) {
        redirect('/admin/dashboard');
      }
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'digest' in err &&
        String((err as { digest: unknown }).digest).startsWith('NEXT_REDIRECT')
      ) {
        throw err;
      }
      return <SupabaseConfigError error={classifyDatabaseError(err)} backHref="/" />;
    }
  }

  const initialError =
    sp.error === 'auth_callback_failed'
      ? 'Password recovery link is invalid or expired. Please request a new reset link.'
      : null;

  return <AdminLoginClient initialError={initialError} nextPath={sp.next ?? null} />;
}
