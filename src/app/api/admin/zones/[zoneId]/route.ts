import { NextResponse } from 'next/server';
import { upsertZoneSchema } from '@/schemas/validation';
import {
  archiveAdminZoneServer,
  updateAdminZoneServer,
} from '@/services/adminZoneService';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ zoneId: string }> }
) {
  try {
    const { zoneId } = await context.params;
    const body = await request.json();
    const parsed = upsertZoneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid zone configuration.' },
        { status: 400 }
      );
    }

    const result = await updateAdminZoneServer({
      zoneId,
      ...parsed.data,
    });

    return NextResponse.json({ ok: true, zoneId: result.zone_id });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ zoneId: string }> }
) {
  try {
    const { zoneId } = await context.params;
    const result = await archiveAdminZoneServer(zoneId);
    return NextResponse.json({ ok: true, archivedZoneId: result.archived_zone_id });
  } catch (err) {
    return handleApiError(err);
  }
}
