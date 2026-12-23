import { create } from 'zustand';
import { TOAST_MAX_STACK } from '../config/app';
import type { TranslationKey } from '../i18n/en';

export interface ToastAction {
  readonly labelKey: TranslationKey;
  readonly onAction: () => void;
}

export interface ToastItem {
  readonly id: number;
  readonly messageKey: TranslationKey;
  readonly params?: Record<string, string | number>;
  readonly action?: ToastAction;
}

interface ToastState {
  toasts: ToastItem[];
  pushToast: (
    messageKey: TranslationKey,
    params?: Record<string, string | number>,
    action?: ToastAction,
  ) => number;
  dismissToast: (id: number) => void;
  clearToasts: () => void;
}

let nextToastId = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  pushToast: (messageKey, params, action) => {
    const id = nextToastId;
    nextToastId += 1;
    set((state) => {
      const item: ToastItem = {
        id,
        messageKey,
        ...(params ? { params } : {}),
        ...(action ? { action } : {}),
      };
      return { toasts: [...state.toasts, item].slice(-TOAST_MAX_STACK) };
    });
    return id;
  },
  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  },
  clearToasts: () => {
    set({ toasts: [] });
  },
}));
