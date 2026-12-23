import { APP_VERSION, SETTINGS_STORAGE_KEY } from '../config/app';
import { openAllowedExternal } from './external';
import type { Platform } from './types';

export function createWebPlatform(): Platform {
  return {
    kind: 'web',
    async readSettings() {
      try {
        return window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      } catch {
        return null;
      }
    },
    async writeSettings(json: string) {
      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, json);
      } catch {
        throw new Error('Browser storage is unavailable.');
      }
    },
    async appVersion() {
      return APP_VERSION;
    },
    async openExternal(url: string) {
      await openAllowedExternal(url, async (safeUrl) => {
        window.open(safeUrl, '_blank', 'noopener,noreferrer');
      });
    },
  };
}
