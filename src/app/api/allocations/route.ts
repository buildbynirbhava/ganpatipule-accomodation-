import { NextResponse } from 'next/server';
import { allocateBedsSchema } from '@/schemas/validation';
import { allocateBedsServer } from '@/services/allocationService';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = allocateBedsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid allocation request.' },
        { status: 400 }
      );
    }

    const result = await allocateBedsServer(parsed.data);
    return NextResponse.json({ ok: true, allocation: result }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
