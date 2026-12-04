import { NextResponse } from 'next/server';
import { leaveCurrentWorkstationSession } from '@/services/workstationService';
import { DESK_SESSION_COOKIE } from '@/lib/auth/workstationCookie';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST() {
  try {
    await leaveCurrentWorkstationSession();
    const res = NextResponse.json({ ok: true });
    res.cookies.delete(DESK_SESSION_COOKIE);
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
