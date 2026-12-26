import { useEffect, useRef, useState } from 'react';
import { TOAST_LIFE_MS } from '../../config/app';
import { useI18n } from '../../i18n';
import { useToastStore, type ToastItem } from '../../state/toasts';
import { IconClose } from './Icons';

function ToastCard({ toast }: { readonly toast: ToastItem }) {
  const { t } = useI18n();
  const dismissToast = useToastStore((state) => state.dismissToast);
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(TOAST_LIFE_MS);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (paused) {
      return;
    }
    startedAtRef.current = Date.now();
    const timer = setTimeout(
      () => {
        dismissToast(toast.id);
      },
      Math.max(0, remainingRef.current),
    );
    return () => {
      clearTimeout(timer);
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      }
    };
  }, [paused, dismissToast, toast.id]);

  const message = t(toast.messageKey, toast.params);

  return (
    <div
      className="toast"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className="toast__progress" aria-hidden="true" />
      <span className="toast__message">{message}</span>
      {toast.action ? (
        <button
          type="button"
          className="toast__action"
          onClick={() => {
            toast.action?.onAction();
            dismissToast(toast.id);
          }}
        >
          {t(toast.action.labelKey)}
        </button>
      ) : null}
      <button
        type="button"
        className="toast__dismiss"
        aria-label={t('common.close')}
        onClick={() => dismissToast(toast.id)}
      >
        <IconClose size={14} />
      </button>
    </div>
  );
}

export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts);
  return (
    <div className="toast-viewport" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => (
        <ToastCard key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
