import type { ThemeName } from './tokens';

export type ThemeSetting = ThemeName | 'system';

export function resolveTheme(setting: ThemeSetting, systemPrefersDark: boolean): ThemeName {
  if (setting === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return setting;
}

export function isDarkSystemPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
