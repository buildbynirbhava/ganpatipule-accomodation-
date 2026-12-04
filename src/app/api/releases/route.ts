import { NextResponse } from 'next/server';
import { releaseBedSchema } from '@/schemas/validation';
import { releaseBedServer } from '@/services/allocationService';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = releaseBedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid release request.' },
        { status: 400 }
      );
    }

    const result = await releaseBedServer(parsed.data);
    return NextResponse.json({ ok: true, release: result });
  } catch (err) {
    return handleApiError(err);
  }
}
