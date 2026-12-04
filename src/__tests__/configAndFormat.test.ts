import { describe, expect, it } from 'vitest';
import { classifyDatabaseError } from '@/lib/supabase/config';
import { formatTimestampIST, deriveDeviceNameFromUserAgent } from '@/lib/utils/format';

describe('classifyDatabaseError', () => {
  it('classifies missing env errors cleanly', () => {
    const info = classifyDatabaseError(
      new Error('MISSING_SUPABASE_ENV: NEXT_PUBLIC_SUPABASE_URL is missing.')
    );
    expect(info.kind).toBe('missing_env');
    expect(info.title).toContain('Supabase Configuration');
  });

  it('classifies missing tables as schema_missing', () => {
    const info = classifyDatabaseError(
      new Error('relation "public.zones" does not exist')
    );
    expect(info.kind).toBe('schema_missing');
  });

  it('classifies unknown errors as connection_error', () => {
    const info = classifyDatabaseError(new Error('ETIMEDOUT'));
    expect(info.kind).toBe('connection_error');
  });
});

describe('format helpers', () => {
  it('formats timestamps and handles empty input', () => {
    expect(formatTimestampIST(null)).toBe('—');
    expect(formatTimestampIST('2026-11-29T15:10:10.000Z')).toContain('2026');
  });

  it('derives readable device names from user agent strings', () => {
    expect(deriveDeviceNameFromUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0)')).toBe(
      'Counter iPad'
    );
    expect(deriveDeviceNameFromUserAgent('Mozilla/5.0 (Windows NT 10.0)')).toBe(
      'Counter Windows PC'
    );
    expect(deriveDeviceNameFromUserAgent(null)).toBe('Volunteer Workstation');
  });
});
