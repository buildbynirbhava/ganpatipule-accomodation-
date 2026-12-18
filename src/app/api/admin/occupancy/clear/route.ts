import { NextResponse } from 'next/server';
import { clearOccupancySchema } from '@/schemas/validation';
import { clearAdminOccupancyServer } from '@/services/adminZoneService';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = clearOccupancySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? 'Invalid occupancy clear payload.',
        },
        { status: 400 }
      );
    }

    const result = await clearAdminOccupancyServer(parsed.data);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
