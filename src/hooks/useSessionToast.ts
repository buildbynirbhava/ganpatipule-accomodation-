'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface ToastState {
  visible: boolean;
  title: string;
  body: string;
  isSuccess: boolean;
}

export function useSessionToast() {
  const [toast, setToast] = useState<ToastState>({
    visible: false,
    title: '',
    body: '',
    isSuccess: false,
  });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast((prev) => ({ ...prev, visible: false }));
  }, []);

  const showToast = useCallback((title: string, body: string, isSuccess = false) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setToast({ visible: true, title, body, isSuccess });
    timerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
      timerRef.current = null;
    }, 6500);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { toast, showToast, hideToast };
}
