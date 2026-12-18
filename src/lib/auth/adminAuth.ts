import 'server-only';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';

export interface VerifiedAdminSession {
  userId: string;
  email: string;
  fullName: string;
  role: 'admin' | 'super_admin';
}

const adminProfileCache = new Map<
  string,
  { session: VerifiedAdminSession; expiresAt: number }
>();

export async function getVerifiedAdminSession(): Promise<VerifiedAdminSession | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const cached = adminProfileCache.get(user.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.session;
  }

  const adminClient = getSupabaseServiceClient();
  const { data: profile, error: profileError } = await adminClient
    .from('admin_profiles')
    .select('user_id, email, full_name, role, is_active')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  if (profileError || !profile) {
    adminProfileCache.delete(user.id);
    return null;
  }

  const session: VerifiedAdminSession = {
    userId: profile.user_id,
    email: profile.email,
    fullName: profile.full_name ?? '',
    role: profile.role === 'super_admin' ? 'super_admin' : 'admin',
  };

  adminProfileCache.set(user.id, {
    session,
    expiresAt: Date.now() + 60_000,
  });

  return session;
}
