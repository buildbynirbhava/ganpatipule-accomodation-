'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ForgotPasswordModal } from '@/components/modals/ForgotPasswordModal';
import { SessionToast } from '@/components/shared/SessionToast';
import { useSessionToast } from '@/hooks/useSessionToast';

interface RoleEntryScreenProps {
  defaultOpenAdminLogin?: boolean;
  initialError?: string | null;
  toastTitle?: string | null;
  toastBody?: string | null;
  nextPath?: string | null;
}

export function RoleEntryScreen({
  defaultOpenAdminLogin = false,
  initialError = null,
  toastTitle = null,
  toastBody = null,
  nextPath = null,
}: RoleEntryScreenProps) {
  const router = useRouter();
  const { toast, showToast, hideToast } = useSessionToast();

  const [showAdminLogin, setShowAdminLogin] = useState(defaultOpenAdminLogin);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(initialError);
  const [submitting, setSubmitting] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const logoutPromiseRef = useRef<Promise<unknown> | null>(null);

  useEffect(() => {
    if (toastTitle && toastBody) {
      showToast(toastTitle, toastBody, false);
    }
  }, [toastTitle, toastBody, showToast]);

  // Terminate any lingering admin auth session whenever returning to Homepage / Login
  // so browser Back + re-entry always requires entering email & password again.
  useEffect(() => {
    router.prefetch('/volunteer');
    logoutPromiseRef.current = fetch('/api/auth/logout', {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  }, [router]);

  function handleToggleAdminBox() {
    setShowAdminLogin((prev) => {
      const next = !prev;
      if (next) {
        setTimeout(() => emailInputRef.current?.focus(), 20);
      }
      return next;
    });
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setSubmitting(true);

    try {
      if (logoutPromiseRef.current) {
        await logoutPromiseRef.current;
        logoutPromiseRef.current = null;
      }

      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error ?? 'Invalid email or password.');
        setSubmitting(false);
        return;
      }

      const target =
        nextPath && nextPath.startsWith('/admin') ? nextPath : '/admin/dashboard';
      window.location.assign(target);
    } catch {
      setLoginError('Unable to reach server. Check your connection and try again.');
      setSubmitting(false);
    }
  }

  return (
    <>
      <SessionToast toast={toast} onClose={hideToast} />

      <section className="screen active" id="screenRoleEntry">
        <div className="entry-shell">
          <div className="entry-header">
            <div className="entry-pill">● Ganpatipule Seminar • Live Synced System</div>
            <h1>Ganpatipule Seminar</h1>
            <p>
              Select Volunteer to pick your desk, or sign in as Admin with email and
              password.
            </p>
          </div>

          <div className="role-grid">
            <button
              type="button"
              className="role-card volunteer"
              onClick={() => router.push('/volunteer')}
            >
              <div>
                <span className="role-chip">Direct Access • No Password</span>
                <div className="role-title">Volunteer</div>
                <div className="role-desc">
                  Choose your desk (Indian Female, Indian Male, Foreign Female,
                  Foreign Male) for walk-in allocations.
                </div>
              </div>
              <div className="role-footer">
                <span>Counter Allocation</span>
                <span className="role-action">Select Desk →</span>
              </div>
            </button>

            <button
              type="button"
              className="role-card admin"
              onClick={handleToggleAdminBox}
            >
              <div>
                <span className="role-chip">Restricted • Login Required</span>
                <div className="role-title">Admin</div>
                <div className="role-desc">
                  Sign in with email and password to configure tents/bunks/beds and
                  inspect live tent data and representative lists.
                </div>
              </div>
              <div className="role-footer">
                <span>Email &amp; Password</span>
                <span className="role-action">Admin Sign In →</span>
              </div>
            </button>
          </div>

          <form
            className={`admin-login-box${showAdminLogin ? ' visible' : ''}`}
            id="adminLoginBox"
            onSubmit={handleAdminLogin}
          >
            <div className="login-header-row">
              <strong style={{ color: '#1e3a8a', fontSize: '0.92rem' }}>
                Admin Sign In
              </strong>
              <button
                type="button"
                className="forgot-pass-btn"
                onClick={() => setForgotOpen(true)}
              >
                Forgot Password?
              </button>
            </div>
            <div className="login-fields-grid">
              <div className="field-group">
                <label htmlFor="adminEmail">Email Address</label>
                <input
                  ref={emailInputRef}
                  type="email"
                  id="adminEmail"
                  className="field-input"
                  placeholder="admin@ganpatipuleseminar.org"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="field-group">
                <label htmlFor="adminPassword">Password</label>
                <input
                  type="password"
                  id="adminPassword"
                  className="field-input"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <button
                type="submit"
                className="login-submit-btn"
                disabled={submitting}
              >
                {submitting ? 'Signing In...' : 'Sign In →'}
              </button>
            </div>
            {loginError ? <div className="error-inline-box">{loginError}</div> : null}
          </form>
        </div>
      </section>

      <ForgotPasswordModal
        open={forgotOpen}
        initialEmail={email}
        onClose={() => setForgotOpen(false)}
      />
    </>
  );
}
