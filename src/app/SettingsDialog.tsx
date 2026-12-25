import { useId } from 'react';
import { UI_SCALE_VALUES, type UiScale } from '../config/app';
import { QUALITY_TIERS, type QualitySetting } from '../config/quality';
import { Button, Dialog, SegmentedControl, Slider, Tooltip, cx } from '../design/components';
import { useI18n } from '../i18n';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { qualityLabelKey } from './qualityLabels';
import type { AppMode, DensitySetting } from '../config/ui';
import type { ThemeSetting } from '../design/themes';
import type { TranslationKey } from '../i18n';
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

  return (
    <Dialog
      open={open}
      title={t('settings.title')}
      onClose={onClose}
      size="md"
      closeLabel={t('common.close')}
      closeTooltip={t('common.close')}
    >
      <div className="settings-grid">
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

        <SettingToggle
          label={t('settings.perfMeter')}
          description={t('settings.perfMeterDesc')}
          checked={settings.showPerfMeter}
          onChange={(checked) => void updateSettings({ showPerfMeter: checked })}
        />
      </div>
    </Dialog>
  );
}
