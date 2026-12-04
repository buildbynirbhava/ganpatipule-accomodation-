import 'server-only';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';

export interface VerifiedAdminSession {
  userId: string;
  email: string;
  fullName: string;
  role: 'admin' | 'super_admin';
}

export async function getVerifiedAdminSession(): Promise<VerifiedAdminSession | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const adminClient = getSupabaseServiceClient();
  const { data: profile, error: profileError } = await adminClient
    .from('admin_profiles')
    .select('user_id, email, full_name, role, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (profileError || !profile) {
    return null;
  }

  return {
    userId: profile.user_id,
    email: profile.email,
    fullName: profile.full_name ?? '',
    role: profile.role === 'super_admin' ? 'super_admin' : 'admin',
  };
}
