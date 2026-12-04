import { redirect } from 'next/navigation';
import { AdminResetPasswordClient } from '@/components/admin/AdminResetPasswordClient';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabasePublicConfigured } from '@/lib/supabase/config';

export const dynamic = 'force-dynamic';

export default async function AdminResetPasswordPage() {
  if (isSupabasePublicConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect('/admin/login?error=auth_callback_failed');
    }
  }

  return <AdminResetPasswordClient />;
}
