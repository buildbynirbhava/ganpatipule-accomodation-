import { NextResponse } from 'next/server';
import { classifyDatabaseError } from '@/lib/supabase/config';

export function handleApiError(err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);

  if (msg.includes('ADMIN_UNAUTHORIZED')) {
    return NextResponse.json(
      { error: 'Admin authentication required.' },
      { status: 401 }
    );
  }

  if (msg.includes('SESSION_REVOKED_TAKEOVER')) {
    return NextResponse.json(
      {
        error: 'Another operator has entered this desk. You have been logged out.',
        code: 'SESSION_REVOKED_TAKEOVER',
      },
      { status: 401 }
    );
  }

  if (msg.includes('SESSION_INVALID_OR_EXPIRED')) {
    return NextResponse.json(
      {
        error: 'Your desk session has expired or is no longer active. Please re-select your desk.',
        code: 'SESSION_INVALID_OR_EXPIRED',
      },
      { status: 401 }
    );
  }

  if (msg.includes('DESK_PERMISSION_DENIED')) {
    return NextResponse.json(
      { error: 'Non-editable: You can only modify zones belonging to your active desk.' },
      { status: 403 }
    );
  }

  if (msg.includes('SLOTS_ALREADY_OCCUPIED')) {
    return NextResponse.json(
      { error: msg.replace(/^.*SLOTS_ALREADY_OCCUPIED:\s*/, 'Bed(s) already occupied: ') },
      { status: 409 }
    );
  }

  if (msg.includes('SLOT_NOT_OCCUPIED')) {
    return NextResponse.json(
      { error: 'This bed is already unoccupied.' },
      { status: 409 }
    );
  }

  if (
    msg.includes('CANNOT_REMOVE_OCCUPIED_BEDS') ||
    msg.includes('ZONE_HAS_ACTIVE_ASSIGNMENTS') ||
    msg.includes('CANNOT_ARCHIVE_LAST_ZONE')
  ) {
    return NextResponse.json(
      { error: msg.replace(/^[A-Z_]+:\s*/, '') },
      { status: 409 }
    );
  }

  if (
    msg.includes('ZONE_NOT_FOUND') ||
    msg.includes('SLOT_NOT_FOUND') ||
    msg.includes('DESK_NOT_FOUND')
  ) {
    return NextResponse.json({ error: msg }, { status: 404 });
  }

  const classified = classifyDatabaseError(err);
  if (classified.kind === 'missing_env' || classified.kind === 'schema_missing') {
    return NextResponse.json(
      { error: classified.message, code: classified.kind },
      { status: 503 }
    );
  }

  return NextResponse.json({ error: msg || 'Unexpected server error.' }, { status: 500 });
}
