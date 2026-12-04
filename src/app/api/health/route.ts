import { NextResponse } from 'next/server';
import { getActiveCamp } from '@/repositories/campRepository';
import { classifyDatabaseError } from '@/lib/supabase/config';

export async function GET() {
  try {
    const camp = await getActiveCamp();
    return NextResponse.json({ ok: true, camp });
  } catch (err) {
    const info = classifyDatabaseError(err);
    return NextResponse.json({ ok: false, error: info }, { status: 503 });
  }
}
