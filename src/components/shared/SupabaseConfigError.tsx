import Link from 'next/link';
import type { DatabaseErrorInfo } from '@/types/domain';

interface SupabaseConfigErrorProps {
  error: DatabaseErrorInfo;
  backHref?: string;
}

export function SupabaseConfigError({ error, backHref = '/' }: SupabaseConfigErrorProps) {
  return (
    <section className="screen active" id="screenRoleEntry">
      <div className="entry-shell">
        <div className="entry-header">
          <div
            className="entry-pill"
            style={{ background: '#fef2f2', color: '#991b1b' }}
          >
            ● System Configuration Required
          </div>
          <h1>{error.title}</h1>
          <p>{error.message}</p>
        </div>

        <div
          className="occ-detail-card"
          style={{
            background: '#fef2f2',
            borderColor: '#fecaca',
            color: '#7f1d1d',
          }}
        >
          <strong>Required Setup Steps:</strong>
          <br />
          1. Configure <code>NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{' '}
          <code>SUPABASE_SERVICE_ROLE_KEY</code> in <code>.env.local</code> (or Vercel
          Environment Variables).
          <br />
          2. Run SQL migrations in <code>supabase/migrations/</code> (<code>001</code>,{' '}
          <code>002</code>, <code>003</code>) on your Supabase PostgreSQL project.
          {error.details ? (
            <>
              <br />
              <br />
              <strong>Diagnostic:</strong> <code>{error.details}</code>
            </>
          ) : null}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '12px' }}>
          <Link href={backHref} className="back-link-btn">
            ← Back to Homepage
          </Link>
        </div>
      </div>
    </section>
  );
}
