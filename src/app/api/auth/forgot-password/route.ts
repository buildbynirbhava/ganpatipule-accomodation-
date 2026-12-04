import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { forgotPasswordSchema } from '@/schemas/validation';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Please enter a valid admin email address.' },
        { status: 400 }
      );
    }

    const requestUrl = new URL(request.url);
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || requestUrl.origin;

    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${siteUrl}/api/auth/callback?next=/admin/reset-password`,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      message: `Password reset instructions have been sent to ${parsed.data.email}.`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
