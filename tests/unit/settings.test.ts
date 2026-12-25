import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../../src/state/persistence';
import {
  configureSettingsStorage,
  DEFAULT_SETTINGS,
  parseSettingsJson,
  serializeSettings,
  useSettingsStore,
  type SettingsV1,
} from '../../src/state/settings';
import { useToastStore } from '../../src/state/toasts';

const validSettings: SettingsV1 = {
  schema: 1,
  language: 'fa',
  theme: 'dark',
  quality: 'medium',
  reducedMotion: true,
  uiScale: 1.25,
  persianDigits: false,
  colorBlindPalette: true,
  showPerfMeter: true,
  density: 'comfortable',
  mode: 'beginner',
  modePerLab: {},
  attractEnabled: true,
  attractDelaySec: 45,
  photosensitivitySafe: false,
  onboardingDone: [],
  onboardingDismissed: false,
};

beforeEach(() => {
  useSettingsStore.setState({
    settings: { ...DEFAULT_SETTINGS },
    hydrated: false,
    confirmed: false,
  });
  useToastStore.setState({ toasts: [] });
});

describe('settings schema and parsing', () => {
  it('parses a valid settings.v1 payload', () => {
    const parsed = parseSettingsJson(JSON.stringify(validSettings));
    expect(parsed.notice).toBeNull();
    expect(parsed.hasStored).toBe(true);
    expect(parsed.settings).toEqual(validSettings);
  });

  it('ignores unknown fields when parsing', () => {
    const raw = JSON.stringify({ ...validSettings, futureField: 'ignored', telemetry: true });
    const parsed = parseSettingsJson(raw);
    expect(parsed.settings).toEqual(validSettings);
    expect('futureField' in parsed.settings).toBe(false);
    expect(serializeSettings(parsed.settings)).not.toContain('futureField');
  });

  it('returns defaults with a corrupt notice for invalid JSON', () => {
    const parsed = parseSettingsJson('{not json');
    expect(parsed.settings).toEqual(DEFAULT_SETTINGS);
    expect(parsed.notice).toBe('corrupt');
    expect(parsed.hasStored).toBe(false);
  });

  it('resets oversized payloads (>64 KB) with an oversized notice', () => {
    const huge = JSON.stringify({ ...validSettings, padding: 'x'.repeat(70_000) });
    const parsed = parseSettingsJson(huge);
    expect(parsed.settings).toEqual(DEFAULT_SETTINGS);
    expect(parsed.notice).toBe('oversized');
  });

  it('rejects an unknown schema version', () => {
    const parsed = parseSettingsJson(JSON.stringify({ ...validSettings, schema: 2 }));
    expect(parsed.notice).toBe('corrupt');
  });

  it('defaults showPerfMeter to false for older v1 payloads without it', () => {
    const { showPerfMeter: _ignored, ...older } = validSettings;
    void _ignored;
    const parsed = parseSettingsJson(JSON.stringify(older));
    expect(parsed.notice).toBeNull();
    expect(parsed.settings.showPerfMeter).toBe(false);
  });

  it('falls back per field for invalid field values', () => {
    const parsed = parseSettingsJson(
      JSON.stringify({ ...validSettings, language: 'de', uiScale: 4, quality: 'mega' }),
    );
    expect(parsed.settings.language).toBe('en');
    expect(parsed.settings.uiScale).toBe(1);
    expect(parsed.settings.quality).toBe('auto');
    expect(parsed.settings.theme).toBe('dark');
  });
});

describe('settings store persistence', () => {
  it('hydrates defaults for first run without persisting a guess', async () => {
    const storage = createMemoryStorage(null);
    configureSettingsStorage(storage);
    const notice = await useSettingsStore.getState().hydrateSettings();
    expect(notice).toBeNull();
    expect(useSettingsStore.getState().hydrated).toBe(true);
    expect(useSettingsStore.getState().confirmed).toBe(false);
    expect(storage.writes()).toBe(0);
    expect(storage.value()).toBeNull();
  });

  it('confirms first-run language and persists it', async () => {
    const storage = createMemoryStorage(null);
    configureSettingsStorage(storage);
    await useSettingsStore.getState().hydrateSettings();
    await useSettingsStore.getState().confirmFirstRun('fa');
    expect(useSettingsStore.getState().confirmed).toBe(true);
    expect(useSettingsStore.getState().settings.language).toBe('fa');
    expect(storage.writes()).toBe(1);
    expect(parseSettingsJson(storage.value()).settings.language).toBe('fa');
  });

  it('hydrates stored settings and marks them confirmed', async () => {
    const storage = createMemoryStorage(JSON.stringify(validSettings));
    configureSettingsStorage(storage);
    await useSettingsStore.getState().hydrateSettings();
    expect(useSettingsStore.getState().confirmed).toBe(true);
    expect(useSettingsStore.getState().settings).toEqual(validSettings);
  });

  it('surfaces corrupt storage as a notice and defaults', async () => {
    const storage = createMemoryStorage('corrupt!');
    configureSettingsStorage(storage);
    const notice = await useSettingsStore.getState().hydrateSettings();
    expect(notice).toBe('corrupt');
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
  });

  it('sanitizes updates and persists clean JSON', async () => {
    const storage = createMemoryStorage(null);
    configureSettingsStorage(storage);
    await useSettingsStore.getState().hydrateSettings();
    await useSettingsStore.getState().updateSettings({ language: 'fa', uiScale: 1.1 });
    expect(useSettingsStore.getState().settings.language).toBe('fa');
    expect(useSettingsStore.getState().settings.uiScale).toBe(1.1);
    await useSettingsStore.getState().updateSettings({ uiScale: 9 as never });
    expect(useSettingsStore.getState().settings.uiScale).toBe(1.1);
    expect(parseSettingsJson(storage.value()).settings.language).toBe('fa');
  });

  it('handles rapid language/theme toggling 20 times without corrupting state', async () => {
    const storage = createMemoryStorage(null);
    configureSettingsStorage(storage);
    await useSettingsStore.getState().hydrateSettings();
    const { updateSettings } = useSettingsStore.getState();
    for (let i = 0; i < 20; i += 1) {
      await updateSettings({
        language: i % 2 === 0 ? 'fa' : 'en',
        theme: i % 2 === 0 ? 'dark' : 'light',
      });
    }
    const state = useSettingsStore.getState();
    expect(state.settings.language).toBe('en');
    expect(state.settings.theme).toBe('light');
    expect(storage.writes()).toBe(20);
    expect(parseSettingsJson(storage.value()).notice).toBeNull();
  });

  it('keeps in-memory state and shows a toast when storage write fails', async () => {
    configureSettingsStorage({
      async read() {
        return null;
      },
      async write() {
        throw new Error('disk full');
      },
    });
    await useSettingsStore.getState().hydrateSettings();
    await useSettingsStore.getState().updateSettings({ language: 'fa' });
    expect(useSettingsStore.getState().settings.language).toBe('fa');
    expect(useToastStore.getState().toasts.map((toast) => toast.messageKey)).toContain(
      'toast.writeFailed',
    );
  });
});
