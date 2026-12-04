'use client';

import { useState } from 'react';

interface ForgotPasswordModalProps {
  open: boolean;
  initialEmail?: string;
  onClose: () => void;
}

export function ForgotPasswordModal({
  open,
  initialEmail = '',
  onClose,
}: ForgotPasswordModalProps) {
  const [email, setEmail] = useState(initialEmail);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleSubmit() {
    const trimmed = email.trim();
    if (!trimmed) {
      setErrorMsg('Please enter your admin email address.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Failed to send reset link.');
      } else {
        setStatusMsg(
          data.message ?? `Password reset instructions have been sent to ${trimmed}.`
        );
      }
    } catch {
      setErrorMsg('Network error while requesting password reset.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop open" id="forgotPasswordModal">
      <div className="release-modal">
        <h3>Reset Admin Password</h3>
        <p className="sub">
          Enter your registered admin email address to receive a password reset link.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor="resetEmailInput">
            Admin Email
          </label>
          <input
            type="email"
            id="resetEmailInput"
            className="form-control"
            placeholder="admin@ganpatipuleseminar.org"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        {statusMsg ? (
          <div
            id="resetConfirmationMsg"
            style={{
              fontSize: '0.82rem',
              fontWeight: 700,
              color: '#065f46',
              background: '#ecfdf5',
              padding: '10px 12px',
              borderRadius: '8px',
              marginBottom: '10px',
            }}
          >
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div className="error-inline-box" style={{ marginBottom: '10px' }}>
            {errorMsg}
          </div>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="btn-cancel" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn-save-row"
            style={{ padding: '8px 14px', fontSize: '0.84rem' }}
            disabled={submitting}
            onClick={handleSubmit}
          >
            {submitting ? 'Sending...' : 'Send Reset Link'}
          </button>
        </div>
      </div>
    </div>
  );
}
