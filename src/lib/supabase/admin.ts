import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicSupabaseEnv } from './config';

let serviceClient: SupabaseClient | null = null;

export function isSupabaseServiceConfigured(): boolean {
  const pub = getPublicSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(
    pub &&
      serviceKey &&
      !serviceKey.includes('your-supabase-service-role-key')
  );
}

export function getSupabaseServiceClient(): SupabaseClient {
  const pub = getPublicSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!pub || !serviceKey || serviceKey.includes('your-supabase-service-role-key')) {
    throw new Error(
      'MISSING_SUPABASE_ENV: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY is missing.'
    );
  }

  if (!serviceClient) {
    serviceClient = createClient(pub.url, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return serviceClient;
}
