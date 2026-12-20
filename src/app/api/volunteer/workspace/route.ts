import { NextResponse } from 'next/server';
import { validateCurrentWorkstationSession } from '@/services/workstationService';
import { getVolunteerWorkspaceSnapshot } from '@/services/workspaceQueryService';
import { DESK_SESSION_COOKIE } from '@/lib/auth/workstationCookie';
import { handleApiError } from '@/lib/utils/apiResponse';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const validation = await validateCurrentWorkstationSession();
    if (!validation.valid || !validation.session) {
      const res = NextResponse.json(
        {
          error: validation.notificationMessage ?? 'Desk session is no longer active.',
          revokedByTakeover: validation.revokedByTakeover,
          notificationTitle: validation.notificationTitle,
          notificationMessage: validation.notificationMessage,
        },
        { status: 401 }
      );
      res.cookies.delete(DESK_SESSION_COOKIE);
      return res;
    }

    const snapshot = await getVolunteerWorkspaceSnapshot(validation.session);
    return NextResponse.json(snapshot, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
