import { create } from 'zustand';
import {
  SETTINGS_MAX_BYTES,
  SETTINGS_SCHEMA_VERSION,
  UI_SCALE_VALUES,
  type UiScale,
} from '../config/app';
import { QUALITY_TIERS, type QualitySetting, type QualityTier } from '../config/quality';
import { UI_CONFIG, type AppMode, type DensitySetting } from '../config/ui';
import { detectFirstRunLanguage } from '../i18n/guess';
import { useToastStore } from './toasts';
import type { ThemeSetting } from '../design/themes';
import type { LocaleLanguage } from '../i18n/format';
import type { SettingsStorage } from '../platform/types';

export interface SettingsV1 {
  readonly schema: 1;
  language: LocaleLanguage;
  theme: ThemeSetting;
  quality: QualitySetting;
  reducedMotion: boolean;
  uiScale: UiScale;
  persianDigits: boolean;
  colorBlindPalette: boolean;
  showPerfMeter: boolean;
  density: DensitySetting;
  mode: AppMode;
  modePerLab: Readonly<Record<string, AppMode>>;
  attractEnabled: boolean;
  attractDelaySec: number;
  photosensitivitySafe: boolean;
  onboardingDone: readonly string[];
  onboardingDismissed: boolean;
}

export const DEFAULT_SETTINGS: SettingsV1 = {
  schema: SETTINGS_SCHEMA_VERSION,
  language: 'en',
  theme: 'system',
  quality: 'auto',
  reducedMotion: false,
  uiScale: 1,
  persianDigits: true,
  colorBlindPalette: false,
  showPerfMeter: false,
  density: 'comfortable',
  mode: 'beginner',
  modePerLab: {},
  attractEnabled: true,
  attractDelaySec: UI_CONFIG.attract.defaultDelaySec,
  photosensitivitySafe: false,
  onboardingDone: [],
  onboardingDismissed: false,
};

export type SettingsNotice = 'corrupt' | 'oversized' | null;

export interface ParsedSettings {
  readonly settings: SettingsV1;
  readonly notice: SettingsNotice;
  readonly hasStored: boolean;
}

const LANGUAGES: readonly LocaleLanguage[] = ['fa', 'en'];
const THEMES: readonly ThemeSetting[] = ['light', 'dark', 'system'];
const QUALITY_SETTINGS: readonly QualitySetting[] = ['auto', ...QUALITY_TIERS];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLanguage(value: unknown): value is LocaleLanguage {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);
}

function isTheme(value: unknown): value is ThemeSetting {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

function isQualitySetting(value: unknown): value is QualitySetting {
  return typeof value === 'string' && (QUALITY_SETTINGS as readonly string[]).includes(value);
}

function isUiScale(value: unknown): value is UiScale {
  return typeof value === 'number' && (UI_SCALE_VALUES as readonly number[]).includes(value);
}

function isDensity(value: unknown): value is DensitySetting {
  return value === 'comfortable' || value === 'compact';
}

function isMode(value: unknown): value is AppMode {
  return value === 'beginner' || value === 'advanced';
}

function parseModePerLab(value: unknown): Record<string, AppMode> {
  if (!isRecord(value)) return {};
  const out: Record<string, AppMode> = {};
  for (const [key, mode] of Object.entries(value)) {
    if (isMode(mode) && key.length <= 40) out[key] = mode;
  }
  return out;
}

function parseOnboardingDone(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string').slice(0, 64);
}

function parseAttractDelay(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return UI_CONFIG.attract.defaultDelaySec;
  }
  return Math.min(
    UI_CONFIG.attract.maxDelaySec,
    Math.max(UI_CONFIG.attract.minDelaySec, Math.round(value)),
  );
}

export function modeForLab(settings: SettingsV1, lab: string): AppMode {
  return settings.modePerLab[lab] ?? settings.mode;
}

export function parseSettingsJson(raw: string | null): ParsedSettings {
  if (raw === null || raw.trim().length === 0) {
    return { settings: { ...DEFAULT_SETTINGS }, notice: null, hasStored: false };
  }
  const byteLength = new TextEncoder().encode(raw).length;
  if (byteLength > SETTINGS_MAX_BYTES) {
    return { settings: { ...DEFAULT_SETTINGS }, notice: 'oversized', hasStored: false };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, notice: 'corrupt', hasStored: false };
  }
  if (!isRecord(parsed) || parsed.schema !== SETTINGS_SCHEMA_VERSION) {
    return { settings: { ...DEFAULT_SETTINGS }, notice: 'corrupt', hasStored: false };
  }
  // Unknown fields are ignored by construction below.
  const settings: SettingsV1 = {
    schema: SETTINGS_SCHEMA_VERSION,
    language: isLanguage(parsed.language) ? parsed.language : DEFAULT_SETTINGS.language,
    theme: isTheme(parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme,
    quality: isQualitySetting(parsed.quality) ? parsed.quality : DEFAULT_SETTINGS.quality,
    reducedMotion:
      typeof parsed.reducedMotion === 'boolean'
        ? parsed.reducedMotion
        : DEFAULT_SETTINGS.reducedMotion,
    uiScale: isUiScale(parsed.uiScale) ? parsed.uiScale : DEFAULT_SETTINGS.uiScale,
    persianDigits:
      typeof parsed.persianDigits === 'boolean'
        ? parsed.persianDigits
        : DEFAULT_SETTINGS.persianDigits,
    colorBlindPalette:
      typeof parsed.colorBlindPalette === 'boolean'
        ? parsed.colorBlindPalette
        : DEFAULT_SETTINGS.colorBlindPalette,
    showPerfMeter:
      typeof parsed.showPerfMeter === 'boolean'
        ? parsed.showPerfMeter
        : DEFAULT_SETTINGS.showPerfMeter,
    density: isDensity(parsed.density) ? parsed.density : DEFAULT_SETTINGS.density,
    mode: isMode(parsed.mode) ? parsed.mode : DEFAULT_SETTINGS.mode,
    modePerLab: parseModePerLab(parsed.modePerLab),
    attractEnabled:
      typeof parsed.attractEnabled === 'boolean'
        ? parsed.attractEnabled
        : DEFAULT_SETTINGS.attractEnabled,
    attractDelaySec: parseAttractDelay(parsed.attractDelaySec),
    photosensitivitySafe:
      typeof parsed.photosensitivitySafe === 'boolean'
        ? parsed.photosensitivitySafe
        : DEFAULT_SETTINGS.photosensitivitySafe,
    onboardingDone: parseOnboardingDone(parsed.onboardingDone),
    onboardingDismissed:
      typeof parsed.onboardingDismissed === 'boolean'
        ? parsed.onboardingDismissed
        : DEFAULT_SETTINGS.onboardingDismissed,
  };
  return { settings, notice: null, hasStored: true };
}

export function serializeSettings(settings: SettingsV1): string {
  return JSON.stringify({
    schema: SETTINGS_SCHEMA_VERSION,
    language: settings.language,
    theme: settings.theme,
    quality: settings.quality,
    reducedMotion: settings.reducedMotion,
    uiScale: settings.uiScale,
    persianDigits: settings.persianDigits,
    colorBlindPalette: settings.colorBlindPalette,
    showPerfMeter: settings.showPerfMeter,
    density: settings.density,
    mode: settings.mode,
    modePerLab: { ...settings.modePerLab },
    attractEnabled: settings.attractEnabled,
    attractDelaySec: settings.attractDelaySec,
    photosensitivitySafe: settings.photosensitivitySafe,
    onboardingDone: [...settings.onboardingDone],
    onboardingDismissed: settings.onboardingDismissed,
  });
}

export type SettingsPatch = Partial<Omit<SettingsV1, 'schema'>>;

let activeStorage: SettingsStorage | null = null;

export function configureSettingsStorage(storage: SettingsStorage | null): void {
  activeStorage = storage;
}

export function getConfiguredStorage(): SettingsStorage | null {
  return activeStorage;
}

interface SettingsState {
  settings: SettingsV1;
  hydrated: boolean;
  confirmed: boolean;
  setHydrated: (hydrated: boolean) => void;
  hydrateSettings: () => Promise<SettingsNotice>;
  confirmFirstRun: (language: LocaleLanguage) => Promise<void>;
  updateSettings: (patch: SettingsPatch) => Promise<void>;
}

function sanitizePatch(patch: SettingsPatch): SettingsPatch {
  const clean: SettingsPatch = {};
  if (patch.language !== undefined && isLanguage(patch.language)) {
    clean.language = patch.language;
  }
  if (patch.theme !== undefined && isTheme(patch.theme)) {
    clean.theme = patch.theme;
  }
  if (patch.quality !== undefined && isQualitySetting(patch.quality)) {
    clean.quality = patch.quality;
  }
  if (typeof patch.reducedMotion === 'boolean') {
    clean.reducedMotion = patch.reducedMotion;
  }
  if (patch.uiScale !== undefined && isUiScale(patch.uiScale)) {
    clean.uiScale = patch.uiScale;
  }
  if (typeof patch.persianDigits === 'boolean') {
    clean.persianDigits = patch.persianDigits;
  }
  if (typeof patch.colorBlindPalette === 'boolean') {
    clean.colorBlindPalette = patch.colorBlindPalette;
  }
  if (typeof patch.showPerfMeter === 'boolean') {
    clean.showPerfMeter = patch.showPerfMeter;
  }
  if (patch.density !== undefined && isDensity(patch.density)) {
    clean.density = patch.density;
  }
  if (patch.mode !== undefined && isMode(patch.mode)) {
    clean.mode = patch.mode;
  }
  if (patch.modePerLab !== undefined && isRecord(patch.modePerLab)) {
    clean.modePerLab = parseModePerLab(patch.modePerLab);
  }
  if (typeof patch.attractEnabled === 'boolean') {
    clean.attractEnabled = patch.attractEnabled;
  }
  if (patch.attractDelaySec !== undefined) {
    clean.attractDelaySec = parseAttractDelay(patch.attractDelaySec);
  }
  if (typeof patch.photosensitivitySafe === 'boolean') {
    clean.photosensitivitySafe = patch.photosensitivitySafe;
  }
  if (patch.onboardingDone !== undefined) {
    clean.onboardingDone = parseOnboardingDone(patch.onboardingDone);
  }
  if (typeof patch.onboardingDismissed === 'boolean') {
    clean.onboardingDismissed = patch.onboardingDismissed;
  }
  return clean;
}

async function persist(settings: SettingsV1): Promise<void> {
  if (!activeStorage) {
    return;
  }
  try {
    await activeStorage.write(serializeSettings(settings));
  } catch {
    useToastStore.getState().pushToast('toast.writeFailed');
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: { ...DEFAULT_SETTINGS },
  hydrated: false,
  confirmed: false,
  setHydrated: (hydrated) => set({ hydrated }),
  hydrateSettings: async () => {
    if (!activeStorage) {
      set({ hydrated: true });
      return null;
    }
    let raw: string | null = null;
    try {
      raw = await activeStorage.read();
    } catch {
      raw = null;
    }
    const parsed = parseSettingsJson(raw);
    const settings: SettingsV1 = parsed.hasStored
      ? parsed.settings
      : { ...parsed.settings, language: detectFirstRunLanguage() };
    set({
      settings,
      hydrated: true,
      confirmed: parsed.hasStored,
    });
    return parsed.notice;
  },
  confirmFirstRun: async (language) => {
    const next: SettingsV1 = { ...get().settings, language };
    set({ settings: next, confirmed: true });
    await persist(next);
  },
  updateSettings: async (patch) => {
    const clean = sanitizePatch(patch);
    const next: SettingsV1 = { ...get().settings, ...clean };
    set({ settings: next, confirmed: true });
    await persist(next);
  },
}));

export function isQualityTier(value: string): value is QualityTier {
  return (QUALITY_TIERS as readonly string[]).includes(value);
}
