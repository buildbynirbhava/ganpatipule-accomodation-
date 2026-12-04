import type { DatabaseErrorInfo } from '@/types/domain';

export function isSupabasePublicConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anon &&
      url.startsWith('https://') &&
      !url.includes('your-project-ref') &&
      !anon.includes('your-supabase-anon-key')
  );
}

export function getPublicSupabaseEnv(): { url: string; anonKey: string } | null {
  if (!isSupabasePublicConfigured()) return null;
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim(),
  };
}

export function classifyDatabaseError(err: unknown): DatabaseErrorInfo {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message)
        : String(err);

  if (
    message.includes('MISSING_SUPABASE_ENV') ||
    message.includes('NEXT_PUBLIC_SUPABASE_URL') ||
    message.includes('SUPABASE_SERVICE_ROLE_KEY')
  ) {
    return {
      kind: 'missing_env',
      title: 'Supabase Configuration Required',
      message:
        'Supabase environment variables are not configured. Add your project credentials in .env.local (or Vercel Environment Variables).',
      details: message,
    };
  }

  if (
    message.includes('relation') &&
    message.includes('does not exist')
  ) {
    return {
      kind: 'schema_missing',
      title: 'Database Schema Not Initialized',
      message:
        'Connected to Supabase, but required database tables are missing. Run the SQL migrations in supabase/migrations/ in order.',
      details: message,
    };
  }

  if (
    message.includes('Could not find the table') ||
    message.includes('schema cache')
  ) {
    return {
      kind: 'schema_missing',
      title: 'Database Tables Missing',
      message:
        'Required Supabase tables were not found. Apply supabase/migrations/001_initial_schema.sql, 002_rls_and_realtime.sql, and 003_seed_camp_structure.sql.',
      details: message,
    };
  }

  return {
    kind: 'connection_error',
    title: 'Database Connection Error',
    message:
      'Unable to load live data from Supabase. Verify your network, Supabase URL, keys, and database migrations.',
    details: message,
  };
}
