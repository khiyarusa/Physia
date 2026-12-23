import { getVersion } from '@tauri-apps/api/app';
import { openUrl } from '@tauri-apps/plugin-opener';
import { load, type Store } from '@tauri-apps/plugin-store';
import { SETTINGS_STORE_FIELD, SETTINGS_STORE_FILE } from '../config/app';
import { openAllowedExternal } from './external';
import type { Platform } from './types';

let storePromise: Promise<Store> | null = null;

function settingsStore(): Promise<Store> {
  storePromise ??= load(SETTINGS_STORE_FILE, { autoSave: 100 });
  return storePromise;
}

export function createTauriPlatform(): Platform {
  return {
    kind: 'tauri',
    async readSettings() {
      const store = await settingsStore();
      const value = await store.get<unknown>(SETTINGS_STORE_FIELD);
      if (typeof value === 'string') {
        return value;
      }
      if (value === undefined || value === null) {
        return null;
      }
      try {
        return JSON.stringify(value);
      } catch {
        return null;
      }
    },
    async writeSettings(json: string) {
      const store = await settingsStore();
      await store.set(SETTINGS_STORE_FIELD, json);
      await store.save();
    },
    async appVersion() {
      return getVersion();
    },
    async openExternal(url: string) {
      await openAllowedExternal(url, async (safeUrl) => {
        await openUrl(safeUrl);
      });
    },
  };
}
