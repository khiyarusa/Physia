import { useEffect } from 'react';
import { CSS_VAR_UI_SCALE } from '../config/app';
import { resolveTheme } from '../design/themes';
import { applyDocumentLanguage } from '../i18n';
import { useSettingsStore } from '../state/settings';

/**
 * Applies language/dir, theme (including system listener with cleanup), UI
 * scale, color-blind palette, and reduced-motion attributes to <html>.
 */
export function useApplySettings(): void {
  const hydrated = useSettingsStore((state) => state.hydrated);
  const settings = useSettingsStore((state) => state.settings);

  useEffect(() => {
    if (!hydrated || typeof document === 'undefined') {
      return;
    }
    const root = document.documentElement;
    applyDocumentLanguage(settings.language);
    root.dataset.colorblind = String(settings.colorBlindPalette);
    root.dataset.reducedMotion = String(settings.reducedMotion);
    root.dataset.density = settings.density;
    root.dataset.mode = settings.mode;
    root.dataset.photosensitivity = String(settings.photosensitivitySafe);
    root.style.setProperty(CSS_VAR_UI_SCALE, String(settings.uiScale));

    const media =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    const applyTheme = () => {
      root.dataset.theme = resolveTheme(settings.theme, media?.matches ?? false);
    };
    applyTheme();

    if (settings.theme !== 'system' || !media) {
      return;
    }
    const onChange = () => applyTheme();
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  }, [hydrated, settings]);
}
