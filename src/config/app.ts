/**
 * Product-level numeric constants. No other src/config file may import runtime
 * values from src/ (types only), and UI code must not bury numeric product
 * constants of its own.
 */
export const APP_NAME = 'Physia';
/** Single source of truth: package.json version, injected by Vite define. */
export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0-dev';

export const SETTINGS_STORAGE_KEY = 'physia.settings.v1';
export const SETTINGS_STORE_FILE = 'settings.json';
export const SETTINGS_STORE_FIELD = 'settings';
export const SETTINGS_MAX_BYTES = 65_536;

export const SETTINGS_SCHEMA_VERSION = 1;

/** UI scale slider values from stage 00 §7.6 (80–150% step 10%). */
export const UI_SCALE_VALUES = [0.8, 0.9, 1, 1.1, 1.25, 1.5] as const;
export type UiScale = (typeof UI_SCALE_VALUES)[number];
export const UI_SCALE_MIN = 0.8;
export const UI_SCALE_MAX = 1.5;
export const UI_SCALE_STEP = 0.1;

export const TOAST_MAX_STACK = 3;
export const TOAST_LIFE_MS = 4_000;
export const TOOLTIP_LONG_PRESS_MS = 500;
export const DEFAULT_FRACTION_DIGITS = 3;

/** Only these hosts may ever be opened in the system browser. */
export const EXTERNAL_LINK_HOSTS = ['t.me', 'rubika.ir', 'github.com'] as const;

export const CREATOR_HANDLES = {
  telegram: '@mozrd',
  rubika: '@angosht0',
} as const;

export const RELEASES_URL = 'https://github.com/khiyarusa/Physia/releases/latest';

export const CREATOR_LINKS = {
  telegram: 'https://t.me/mozrd',
  rubika: 'https://rubika.ir/angosht0',
} as const;

export const STORAGE_BACKUP_SUFFIX = '.backup';

/** CSS custom property names that the shell writes at runtime. */
export const CSS_VAR_UI_SCALE = '--ui-scale';

/** Capability probe limits (deep/13, stage 00 §9) */
export const TIER_GUESS = {
  lowMemoryGb: 2,
  lowCpuCores: 2,
  integratedGpuPattern: '(intel.*(uhd|iris)|mali|adreno\\s*6)',
} as const;

export const FIRST_RUN_GUESS_PREFIX = 'fa';

export const APP_ROUTES = ['home', 'play', 'learn', 'build'] as const;
export type AppRoute = (typeof APP_ROUTES)[number];

export const COMMAND_PALETTE_SHORTCUT = 'k';
