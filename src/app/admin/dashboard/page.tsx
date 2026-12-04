import { redirect } from 'next/navigation';
import { AdminDashboardClient } from '@/components/admin/AdminDashboardClient';
import { SupabaseConfigError } from '@/components/shared/SupabaseConfigError';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { classifyDatabaseError } from '@/lib/supabase/config';
import { getAdminDashboardSnapshot } from '@/services/workspaceQueryService';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  try {
    const admin = await getVerifiedAdminSession();
    if (!admin) {
      redirect('/admin/login?next=/admin/dashboard');
    }

    const snapshot = await getAdminDashboardSnapshot(admin);
    return <AdminDashboardClient initialSnapshot={snapshot} />;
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
