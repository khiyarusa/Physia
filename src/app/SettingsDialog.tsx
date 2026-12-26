import { useId, useRef, useState } from 'react';
import { UI_SCALE_VALUES, type UiScale } from '../config/app';
import { MECHANICS_CONFIG } from '../config/mechanics';
import { QUALITY_TIERS, type QualitySetting } from '../config/quality';
import { SANDBOX_CONFIG } from '../config/sandbox';
import { UI_CONFIG, type AppMode, type DensitySetting } from '../config/ui';
import {
  Button,
  Dialog,
  IconSearch,
  SegmentedControl,
  Slider,
  Tooltip,
  cx,
} from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { RECENTS_STORAGE_KEY } from '../state/recents';
import { useSettingsStore, DEFAULT_SETTINGS, type SettingsPatch } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { qualityLabelKey } from './qualityLabels';
import type { ThemeSetting } from '../design/themes';
import type { LocaleLanguage } from '../i18n/format';

interface SettingsDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

interface SettingToggleProps {
  readonly label: string;
  readonly description: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

type SectionId = 'language' | 'graphics' | 'motion' | 'learning' | 'data';

const SECTION_DEFS: readonly {
  readonly id: SectionId;
  readonly titleKey: TranslationKey;
  readonly fields: readonly (keyof SettingsPatch)[];
}[] = [
  {
    id: 'language',
    titleKey: 'settings.section.language',
    fields: ['language', 'persianDigits', 'colorBlindPalette'],
  },
  {
    id: 'graphics',
    titleKey: 'settings.section.graphics',
    fields: ['theme', 'quality', 'density', 'showPerfMeter'],
  },
  {
    id: 'motion',
    titleKey: 'settings.section.motion',
    fields: ['reducedMotion', 'photosensitivitySafe', 'attractEnabled', 'uiScale'],
  },
  {
    id: 'learning',
    titleKey: 'settings.section.learning',
    fields: ['mode', 'modePerLab', 'onboardingDone', 'onboardingDismissed'],
  },
  { id: 'data', titleKey: 'settings.section.data', fields: [] },
];

const CLEAR_ARM_MS = 4000;

const DATA_KEYS: readonly string[] = [
  RECENTS_STORAGE_KEY,
  UI_CONFIG.palette.recentStorageKey,
  SANDBOX_CONFIG.gallery.storageKey,
  MECHANICS_CONFIG.missions.progressStorageKey,
  'physia.data.v1',
];

function SettingToggle({ label, description, checked, onChange }: SettingToggleProps) {
  const labelId = useId();
  return (
    <div className="setting-row">
      <div className="setting-row__text">
        <span id={labelId} className="field-label">
          {label}
        </span>
        <p className="field-description">{description}</p>
      </div>
      <Tooltip content={description}>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={labelId}
          className={cx('switch', checked && 'switch--on')}
          onClick={() => onChange(!checked)}
        >
          <span className="switch__thumb" aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}

export function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const { t, language, percent } = useI18n();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const pushToast = useToastStore((state) => state.pushToast);
  const qualityId = useId();
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [armedClear, setArmedClear] = useState(false);
  const clearTimer = useRef<number | null>(null);

  const labs: readonly { id: string; labelKey: TranslationKey }[] = [
    { id: 'mechanics', labelKey: 'lab.mechanics' },
    { id: 'gravity', labelKey: 'lab.gravity' },
    { id: 'fluids', labelKey: 'lab.fluids' },
    { id: 'waves', labelKey: 'lab.waves' },
    { id: 'electricity', labelKey: 'lab.electricity' },
    { id: 'thermo', labelKey: 'lab.thermo' },
    { id: 'rq', labelKey: 'lab.rq' },
    { id: 'sandbox', labelKey: 'lab.sandbox' },
  ];

  const scaleIndex = Math.max(
    0,
    UI_SCALE_VALUES.findIndex((value) => value === settings.uiScale),
  );

  const onScaleChange = (index: number) => {
    const next = UI_SCALE_VALUES[Math.round(index)];
    if (next !== undefined) {
      void updateSettings({ uiScale: next as UiScale });
    }
  };

  const normalizedQuery = query.trim().toLowerCase();
  const matches = (text: string) =>
    normalizedQuery.length === 0 || text.toLowerCase().includes(normalizedQuery);

  const sectionMatch = (section: (typeof SECTION_DEFS)[number]): boolean => {
    if (normalizedQuery.length === 0) return true;
    const title = t(section.titleKey);
    if (matches(title)) return true;
    switch (section.id) {
      case 'language':
        return [
          t('settings.language'),
          t('settings.languageDesc'),
          t('settings.persianDigits'),
          t('settings.persianDigitsDesc'),
          t('settings.colorBlind'),
          t('settings.colorBlindDesc'),
        ].some(matches);
      case 'graphics':
        return [
          t('settings.theme'),
          t('settings.themeDesc'),
          t('settings.quality'),
          t('settings.qualityTooltip'),
          t('settings.density'),
          t('settings.densityDesc'),
          t('settings.perfMeter'),
          t('settings.perfMeterDesc'),
        ].some(matches);
      case 'motion':
        return [
          t('settings.reducedMotion'),
          t('settings.reducedMotionDesc'),
          t('settings.photosensitivity'),
          t('settings.photosensitivityDesc'),
          t('settings.attract'),
          t('settings.attractDesc'),
          t('settings.uiScale'),
          t('settings.uiScaleDesc'),
        ].some(matches);
      case 'learning':
        return [
          t('settings.mode'),
          t('settings.modeDesc'),
          t('mode.perLab'),
          t('settings.tour'),
          t('settings.tourDesc'),
        ].some(matches);
      case 'data':
        return [
          t('settings.dataTitle'),
          t('settings.dataDesc'),
          t('settings.resetAll'),
          t('settings.clearLocal'),
        ].some(matches);
    }
  };

  const visibleSections = SECTION_DEFS.filter(sectionMatch);

  const resetSection = (section: (typeof SECTION_DEFS)[number]) => {
    if (section.fields.length === 0) return;
    const patch: Record<string, unknown> = {};
    for (const field of section.fields) {
      patch[field] = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[field];
    }
    void updateSettings(patch as SettingsPatch);
    pushToast('settings.sectionReset', { section: t(section.titleKey) });
  };

  const clearLocalData = () => {
    if (!armedClear) {
      setArmedClear(true);
      if (clearTimer.current !== null) window.clearTimeout(clearTimer.current);
      clearTimer.current = window.setTimeout(() => setArmedClear(false), CLEAR_ARM_MS);
      return;
    }
    try {
      for (const key of DATA_KEYS) window.localStorage.removeItem(key);
    } catch {
      // storage unavailable
    }
    setArmedClear(false);
    if (clearTimer.current !== null) window.clearTimeout(clearTimer.current);
    pushToast('settings.dataCleared');
  };

  const renderSectionBody = (section: (typeof SECTION_DEFS)[number]) => {
    switch (section.id) {
      case 'language':
        return (
          <>
            <div className="setting-block">
              <span className="field-label">{t('settings.language')}</span>
              <p className="field-description">{t('settings.languageDesc')}</p>
              <SegmentedControl<LocaleLanguage>
                label={t('settings.language')}
                value={language}
                onChange={(value) => void updateSettings({ language: value })}
                options={[
                  { value: 'fa', label: t('language.fa'), tooltip: t('settings.languageDesc') },
                  { value: 'en', label: t('language.en'), tooltip: t('settings.languageDesc') },
                ]}
              />
            </div>
            <SettingToggle
              label={t('settings.persianDigits')}
              description={t('settings.persianDigitsDesc')}
              checked={settings.persianDigits}
              onChange={(checked) => void updateSettings({ persianDigits: checked })}
            />
            <SettingToggle
              label={t('settings.colorBlind')}
              description={t('settings.colorBlindDesc')}
              checked={settings.colorBlindPalette}
              onChange={(checked) => void updateSettings({ colorBlindPalette: checked })}
            />
          </>
        );
      case 'graphics':
        return (
          <>
            <div className="setting-block">
              <span className="field-label">{t('settings.theme')}</span>
              <p className="field-description">{t('settings.themeDesc')}</p>
              <SegmentedControl<ThemeSetting>
                label={t('settings.theme')}
                value={settings.theme}
                onChange={(value) => void updateSettings({ theme: value })}
                options={[
                  { value: 'system', label: t('theme.system'), tooltip: t('settings.themeDesc') },
                  { value: 'light', label: t('theme.light'), tooltip: t('settings.themeDesc') },
                  { value: 'dark', label: t('theme.dark'), tooltip: t('settings.themeDesc') },
                ]}
              />
            </div>
            <div className="setting-block">
              <label htmlFor={qualityId} className="field-label">
                {t('settings.quality')}
              </label>
              <p className="field-description">{t('settings.qualityTooltip')}</p>
              <Tooltip content={t('settings.qualityTooltip')}>
                <select
                  id={qualityId}
                  className="select"
                  value={settings.quality}
                  onChange={(event) =>
                    void updateSettings({ quality: event.target.value as QualitySetting })
                  }
                >
                  {(['auto', ...QUALITY_TIERS] as readonly QualitySetting[]).map((option) => (
                    <option key={option} value={option}>
                      {t(qualityLabelKey(option))}
                    </option>
                  ))}
                </select>
              </Tooltip>
            </div>
            <div className="setting-block" data-testid="settings-density">
              <span className="field-label">{t('settings.density')}</span>
              <p className="field-description">{t('settings.densityDesc')}</p>
              <SegmentedControl<DensitySetting>
                label={t('settings.density')}
                value={settings.density}
                onChange={(value) => void updateSettings({ density: value })}
                options={[
                  {
                    value: 'comfortable',
                    label: t('density.comfortable'),
                    tooltip: t('settings.densityDesc'),
                  },
                  {
                    value: 'compact',
                    label: t('density.compact'),
                    tooltip: t('settings.densityDesc'),
                  },
                ]}
              />
            </div>
            <SettingToggle
              label={t('settings.perfMeter')}
              description={t('settings.perfMeterDesc')}
              checked={settings.showPerfMeter}
              onChange={(checked) => void updateSettings({ showPerfMeter: checked })}
            />
          </>
        );
      case 'motion':
        return (
          <>
            <div data-testid="settings-attract">
              <SettingToggle
                label={t('settings.attract')}
                description={t('settings.attractDesc')}
                checked={settings.attractEnabled}
                onChange={(checked) => void updateSettings({ attractEnabled: checked })}
              />
            </div>
            <div data-testid="settings-photosensitivity">
              <SettingToggle
                label={t('settings.photosensitivity')}
                description={t('settings.photosensitivityDesc')}
                checked={settings.photosensitivitySafe}
                onChange={(checked) => void updateSettings({ photosensitivitySafe: checked })}
              />
            </div>
            <SettingToggle
              label={t('settings.reducedMotion')}
              description={t('settings.reducedMotionDesc')}
              checked={settings.reducedMotion}
              onChange={(checked) => void updateSettings({ reducedMotion: checked })}
            />
            <Slider
              label={t('settings.uiScale')}
              min={0}
              max={UI_SCALE_VALUES.length - 1}
              step={1}
              value={scaleIndex}
              valueText={percent(settings.uiScale)}
              description={t('settings.uiScaleDesc')}
              onChange={(index) => onScaleChange(index)}
            />
          </>
        );
      case 'learning':
        return (
          <>
            <div className="setting-block" data-testid="settings-mode">
              <span className="field-label">{t('settings.mode')}</span>
              <p className="field-description">{t('settings.modeDesc')}</p>
              <SegmentedControl<AppMode>
                label={t('settings.mode')}
                value={settings.mode}
                onChange={(value) => {
                  void updateSettings({ mode: value });
                  pushToast('mode.switched', {
                    mode: t(value === 'advanced' ? 'mode.advanced' : 'mode.beginner'),
                  });
                }}
                options={[
                  {
                    value: 'beginner',
                    label: t('mode.beginner'),
                    tooltip: t('settings.modeDesc'),
                  },
                  {
                    value: 'advanced',
                    label: t('mode.advanced'),
                    tooltip: t('settings.modeDesc'),
                  },
                ]}
              />
              <details className="settings-labs">
                <summary>{t('mode.perLab')}</summary>
                <div className="settings-labs__grid">
                  {labs.map((lab) => (
                    <label key={lab.id} className="data-field data-field--inline">
                      <span>{t(lab.labelKey)}</span>
                      <select
                        value={settings.modePerLab[lab.id] ?? ''}
                        onChange={(event) => {
                          const next = { ...settings.modePerLab };
                          const value = event.target.value;
                          if (value === 'beginner' || value === 'advanced') next[lab.id] = value;
                          else delete next[lab.id];
                          void updateSettings({ modePerLab: next });
                        }}
                        data-testid={`settings-lab-mode-${lab.id}`}
                      >
                        <option value="">
                          {t(settings.mode === 'advanced' ? 'mode.advanced' : 'mode.beginner')}
                        </option>
                        <option value="beginner">{t('mode.beginner')}</option>
                        <option value="advanced">{t('mode.advanced')}</option>
                      </select>
                    </label>
                  ))}
                </div>
              </details>
            </div>
            <div className="setting-block">
              <span className="field-label">{t('settings.tour')}</span>
              <p className="field-description">{t('settings.tourDesc')}</p>
              <Button
                variant="secondary"
                onClick={() => {
                  void updateSettings({ onboardingDone: [], onboardingDismissed: false });
                  window.dispatchEvent(new Event('physia:restart-tour'));
                  pushToast('coach.progress', { index: 1, total: 3 });
                }}
                data-testid="settings-restart-tour"
              >
                {t('settings.restartTour')}
              </Button>
            </div>
          </>
        );
      case 'data':
        return (
          <>
            <div className="setting-block">
              <span className="field-label">{t('settings.dataTitle')}</span>
              <p className="field-description">{t('settings.dataDesc')}</p>
              <div className="settings-data-actions">
                <Button
                  variant="secondary"
                  data-testid="settings-reset-all"
                  onClick={() => {
                    void updateSettings({
                      language: DEFAULT_SETTINGS.language,
                      theme: DEFAULT_SETTINGS.theme,
                      quality: DEFAULT_SETTINGS.quality,
                      reducedMotion: DEFAULT_SETTINGS.reducedMotion,
                      uiScale: DEFAULT_SETTINGS.uiScale,
                      persianDigits: DEFAULT_SETTINGS.persianDigits,
                      colorBlindPalette: DEFAULT_SETTINGS.colorBlindPalette,
                      showPerfMeter: DEFAULT_SETTINGS.showPerfMeter,
                      density: DEFAULT_SETTINGS.density,
                      mode: DEFAULT_SETTINGS.mode,
                      modePerLab: {},
                      attractEnabled: DEFAULT_SETTINGS.attractEnabled,
                      attractDelaySec: DEFAULT_SETTINGS.attractDelaySec,
                      photosensitivitySafe: DEFAULT_SETTINGS.photosensitivitySafe,
                      onboardingDone: [],
                      onboardingDismissed: false,
                    });
                    pushToast('settings.sectionReset', { section: t(section.titleKey) });
                  }}
                >
                  {t('settings.resetAll')}
                </Button>
                <Button variant="ghost" data-testid="settings-clear-local" onClick={clearLocalData}>
                  {armedClear ? t('settings.clearLocalConfirm') : t('settings.clearLocal')}
                </Button>
              </div>
            </div>
          </>
        );
    }
  };

  return (
    <Dialog
      open={open}
      title={t('settings.title')}
      onClose={onClose}
      size="md"
      closeLabel={t('common.close')}
      closeTooltip={t('common.close')}
    >
      <div className="settings-dialog">
        <label className="settings-search" htmlFor={searchId}>
          <IconSearch size={16} />
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder={t('settings.searchPlaceholder')}
            aria-label={t('settings.searchPlaceholder')}
            data-testid="settings-search"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {visibleSections.length === 0 ? (
          <p className="settings-empty" role="status" data-testid="settings-empty">
            {t('settings.searchEmpty')}
          </p>
        ) : (
          <div className="settings-sections">
            {visibleSections.map((section) => (
              <section
                key={section.id}
                className="setting-section"
                data-testid={`settings-section-${section.id}`}
                aria-labelledby={`${searchId}-${section.id}`}
              >
                <header className="setting-section__header">
                  <h3 id={`${searchId}-${section.id}`}>{t(section.titleKey)}</h3>
                  {section.fields.length > 0 ? (
                    <button
                      type="button"
                      className="setting-section__reset"
                      data-testid={`settings-reset-${section.id}`}
                      onClick={() => resetSection(section)}
                    >
                      {t('settings.resetSection')}
                    </button>
                  ) : null}
                </header>
                <div className="setting-section__body">{renderSectionBody(section)}</div>
              </section>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
