'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export function AdminResetPasswordClient() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Unable to reset password.');
        setSubmitting(false);
        return;
      }

      setSuccess(true);
      setTimeout(() => {
        router.push('/admin/dashboard');
      }, 1200);
    } catch {
      setError('Network error while updating password.');
      setSubmitting(false);
    }
  }

  return (
    <section className="screen active" id="screenRoleEntry">
      <div className="entry-shell" style={{ maxWidth: '520px' }}>
        <div className="entry-header" style={{ marginBottom: '20px' }}>
          <div className="entry-pill">● Admin Account Security</div>
          <h1>Set New Admin Password</h1>
          <p>Enter a new password for your Ganpatipule Seminar Admin account.</p>
        </div>

        <form
          className="admin-login-box visible"
          style={{ marginTop: 0 }}
          onSubmit={handleSubmit}
        >
          <div className="form-group">
            <label className="form-label" htmlFor="newAdminPassword">
              New Password (min 8 characters)
            </label>
            <input
              type="password"
              id="newAdminPassword"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="confirmAdminPassword">
              Confirm Password
            </label>
            <input
              type="password"
              id="confirmAdminPassword"
              className="field-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>

          {error ? <div className="error-inline-box">{error}</div> : null}

          {success ? (
            <div
              style={{
                marginTop: '12px',
                background: '#ecfdf5',
                border: '1px solid #10b981',
                color: '#065f46',
                padding: '10px 12px',
                borderRadius: '8px',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              Password updated. Redirecting to Admin Dashboard...
            </div>
          ) : null}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '16px',
              gap: '10px',
            }}
          >
            <Link href="/admin/login" className="back-link-btn">
              ← Back to Sign In
            </Link>
            <button
              type="submit"
              className="login-submit-btn"
              disabled={submitting}
            >
              {submitting ? 'Updating...' : 'Update Password →'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
