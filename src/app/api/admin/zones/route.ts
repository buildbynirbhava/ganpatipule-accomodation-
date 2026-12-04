import { NextResponse } from 'next/server';
import { upsertZoneSchema } from '@/schemas/validation';
import { createAdminZoneServer } from '@/services/adminZoneService';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = upsertZoneSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid zone configuration.' },
        { status: 400 }
      );
    }

    const result = await createAdminZoneServer(parsed.data);
    return NextResponse.json({ ok: true, zoneId: result.zone_id }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
