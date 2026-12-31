import { useCallback, useEffect, useRef, useState } from 'react';
import { type ToastState } from '../types/studio';

export function useStudioNotifications() {
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const clearToastTimer = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearToastTimer();
    setToast(null);
  }, [clearToastTimer]);

  const notify = useCallback(
    (message: string, kind: 'info' | 'success' = 'info', opts?: { showUndo?: boolean }) => {
      clearToastTimer();
      const showUndo = Boolean(opts?.showUndo);
      setToast({ message, kind, persistent: false, showRetry: false, showUndo });
      toastTimerRef.current = window.setTimeout(
        () => {
          setToast(null);
        },
        showUndo ? 6000 : 3000,
      );
    },
    [clearToastTimer],
  );

  const notifyError = useCallback(
    (message: string, opts?: { persistent?: boolean; showRetry?: boolean }) => {
      clearToastTimer();
      const persistent = Boolean(opts?.persistent);
      setToast({
        message,
        kind: 'error',
        persistent,
        showRetry: Boolean(opts?.showRetry),
      });
      if (!persistent) {
        toastTimerRef.current = window.setTimeout(() => {
          setToast(null);
        }, 3600);
      }
    },
    [clearToastTimer],
  );

  useEffect(() => clearToastTimer, [clearToastTimer]);

  return { toast, setToast, dismissToast, notify, notifyError };
}
