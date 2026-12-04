import { NextResponse } from 'next/server';
import { updateMapPositionSchema } from '@/schemas/validation';
import {
  resetMapPositionsServer,
  updateMapPositionServer,
} from '@/services/mapPositionService';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const parsed = updateMapPositionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid map coordinates.' },
        { status: 400 }
      );
    }

    await updateMapPositionServer(parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    await resetMapPositionsServer();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
