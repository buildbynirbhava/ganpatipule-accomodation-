import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseServiceClient } from '@/lib/supabase/admin';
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

    const supabase = await createSupabaseServerClient();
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

    return NextResponse.json({
      ok: true,
      admin: {
        userId: profile.user_id,
        email: profile.email,
        role: profile.role,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
