'use client';

import type { ToastState } from '@/hooks/useSessionToast';

interface SessionToastProps {
  toast: ToastState;
  onClose: () => void;
}

export function SessionToast({ toast, onClose }: SessionToastProps) {
  return (
    <div
      className={`session-toast${toast.isSuccess ? ' success-toast' : ''}${
        toast.visible ? ' visible' : ''
      }`}
      id="sessionToast"
      role="status"
      aria-live="polite"
    >
      <div>
        <div className="session-toast-title" id="sessionToastTitle">
          {toast.title}
        </div>
        <div className="session-toast-body" id="sessionToastBody">
          {toast.body}
        </div>
      </div>
      <button
        type="button"
        className="session-toast-close"
        onClick={onClose}
        aria-label="Close notification"
      >
        ✕
      </button>
    </div>
  );
}
