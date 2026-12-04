import { NextResponse } from 'next/server';
import { heartbeatCurrentWorkstationSession } from '@/services/workstationService';
import { DESK_SESSION_COOKIE } from '@/lib/auth/workstationCookie';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST() {
  try {
    const result = await heartbeatCurrentWorkstationSession();
    const res = NextResponse.json(result);
    if (!result.valid) {
      res.cookies.delete(DESK_SESSION_COOKIE);
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
