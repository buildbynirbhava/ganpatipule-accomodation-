import { NextResponse } from 'next/server';
import { getVerifiedAdminSession } from '@/lib/auth/adminAuth';
import { getAdminDashboardSnapshot } from '@/services/workspaceQueryService';
import { handleApiError } from '@/lib/utils/apiResponse';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const admin = await getVerifiedAdminSession();
    if (!admin) {
      return NextResponse.json({ error: 'Admin authentication required.' }, { status: 401 });
    }

    const snapshot = await getAdminDashboardSnapshot(admin);
    return NextResponse.json(snapshot, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
