import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import {
  configureSettingsStorage,
  DEFAULT_SETTINGS,
  useSettingsStore,
} from '../../src/state/settings';
import { useToastStore } from '../../src/state/toasts';

function createMatchMedia(query: string): MediaQueryList {
  return {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  };
}

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => createMatchMedia(query),
  });
}

afterEach(() => {
  cleanup();
  configureSettingsStorage(null);
  useSettingsStore.setState({
    settings: { ...DEFAULT_SETTINGS },
    hydrated: false,
    confirmed: false,
  });
  useToastStore.setState({ toasts: [] });
  document.documentElement.lang = 'en';
  document.documentElement.dir = 'ltr';
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-colorblind');
  document.documentElement.removeAttribute('data-reduced-motion');
  document.documentElement.style.removeProperty('--ui-scale');
  window.location.hash = '';
});
