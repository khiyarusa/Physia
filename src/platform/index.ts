import { createWebPlatform } from './web';
import type { Platform, SettingsStorage } from './types';

export { probeCapabilities, toTierProbe, type Capabilities } from './capabilities';
export { isAllowedExternalUrl } from './external';
export type { Platform, SettingsStorage } from './types';

export function isTauriEnvironment(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Resolve the active platform. Tauri modules are imported lazily so the web
 * build never loads desktop-only code, and only src/platform/ imports
 * @tauri-apps/* (enforced by ESLint no-restricted-imports).
 */
export async function getPlatform(): Promise<Platform> {
  if (isTauriEnvironment()) {
    const { createTauriPlatform } = await import('./tauri');
    return createTauriPlatform();
  }
  return createWebPlatform();
}

export function createSettingsStorage(platform: Platform): SettingsStorage {
  return {
    read: () => platform.readSettings(),
    write: (json) => platform.writeSettings(json),
  };
}
