import { NextResponse } from 'next/server';
import { enterDeskSchema } from '@/schemas/validation';
import { enterDeskWorkstation } from '@/services/workstationService';
import {
  buildWorkstationCookieOptions,
  DESK_SESSION_COOKIE,
  SESSION_TTL_HOURS,
  signWorkstationId,
  WORKSTATION_ID_COOKIE,
} from '@/lib/auth/workstationCookie';
import { deriveDeviceNameFromUserAgent } from '@/lib/utils/format';
import { handleApiError } from '@/lib/utils/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = enterDeskSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid desk selection.' },
        { status: 400 }
      );
    }

    const ua = request.headers.get('user-agent');
    const deviceName = parsed.data.deviceName?.trim() || deriveDeviceNameFromUserAgent(ua);
    const uaSummary = (ua ?? '').slice(0, 200);

    const result = await enterDeskWorkstation({
      deskId: parsed.data.deskId,
      deviceName,
      userAgentSummary: uaSummary,
      confirmTakeover: parsed.data.confirmTakeover,
    });

    if (result.outcome === 'conflict') {
      return NextResponse.json(
        {
          code: 'DESK_ALREADY_ACTIVE',
          conflict: result.conflict,
        },
        { status: 409 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      deskId: result.deskId,
      deskLabel: result.deskLabel,
      workstationId: result.workstationId,
      didTakeover: result.didTakeover,
      loggedOutDeviceName: result.loggedOutDeviceName,
    });

    res.cookies.set(
      WORKSTATION_ID_COOKIE,
      signWorkstationId(result.workstationId),
      buildWorkstationCookieOptions(30 * 24 * 60 * 60)
    );
    res.cookies.set(
      DESK_SESSION_COOKIE,
      result.rawToken,
      buildWorkstationCookieOptions(SESSION_TTL_HOURS * 60 * 60)
    );

    return res;
  } catch (err) {
    return handleApiError(err);
  }
}
