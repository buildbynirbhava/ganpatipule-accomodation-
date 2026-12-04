import { NextResponse } from 'next/server';
import { validateCurrentWorkstationSession } from '@/services/workstationService';
import { DESK_SESSION_COOKIE } from '@/lib/auth/workstationCookie';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function GET() {
  try {
    const result = await validateCurrentWorkstationSession();
    const res = NextResponse.json(result);

    if (!result.valid) {
      res.cookies.delete(DESK_SESSION_COOKIE);
    }
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
