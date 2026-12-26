import { useEffect, useMemo, useState } from 'react';
import { UI_CONFIG } from '../config/ui';
import { Button } from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { useSettingsStore } from '../state/settings';
import { useSpring } from '../ui/motion';
import { readScreenshotParams } from './screenshot-mode';

interface CoachStep {
  readonly id: string;
  readonly titleKey: TranslationKey;
  readonly bodyKey: TranslationKey;
}

const STEPS: readonly CoachStep[] = [
  { id: 'welcome', titleKey: 'coach.welcome.title', bodyKey: 'coach.welcome.body' },
  { id: 'probe', titleKey: 'coach.probe.title', bodyKey: 'coach.probe.body' },
  { id: 'record', titleKey: 'coach.record.title', bodyKey: 'coach.record.body' },
];

/** Non-blocking first-success coach marks on lab routes (persisted, skippable, resumable). */
export function CoachMarks() {
  const { t, number } = useI18n();
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const screenshot = useMemo(
    () => readScreenshotParams(typeof window === 'undefined' ? '' : window.location.search),
    [],
  );
  const showForScreenshot = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('onboarding') === '1';
  }, []);
  const [skipped, setSkipped] = useState(false);
  const [localDone, setLocalDone] = useState<readonly string[]>(settings.onboardingDone);
  const [restartTick, setRestartTick] = useState(0);

  useEffect(() => {
    setLocalDone(settings.onboardingDone);
  }, [settings.onboardingDone]);

  useEffect(() => {
    const onRestart = () => {
      setSkipped(false);
      setLocalDone([]);
      setRestartTick((v) => v + 1);
    };
    window.addEventListener('physia:restart-tour', onRestart);
    return () => window.removeEventListener('physia:restart-tour', onRestart);
  }, []);

  const reduced =
    settings.reducedMotion ||
    settings.photosensitivitySafe ||
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const current = STEPS.find((step) => !localDone.includes(step.id)) ?? null;
  const offset = useSpring(current ? 0 : 16, { preset: 'gentle', reducedMotion: reduced });
  const visible =
    Boolean(current) &&
    !settings.onboardingDismissed &&
    !skipped &&
    (!screenshot.active || showForScreenshot);

  if (!visible || !current) return null;

  const stepIndex = STEPS.findIndex((step) => step.id === current.id);
  const isLast = stepIndex === STEPS.length - 1;

  const advance = () => {
    const next = [...localDone, current.id];
    setLocalDone(next);
    void updateSettings({ onboardingDone: next });
  };

  return (
    <aside
      className={`coach-mark glass${reduced ? '' : ' coach-mark--pulse'}`}
      style={{
        transform: `translateY(${offset}px)`,
        opacity: Math.max(0, 1 - offset / 16),
      }}
      role="status"
      aria-live="polite"
      data-testid="coach-mark"
      data-step={current.id}
      data-iteration={restartTick}
    >
      <span className="coach-mark__pulse" aria-hidden="true" />
      <div className="coach-mark__body">
        <span className="coach-mark__progress num">
          {t('coach.progress', {
            index: number(stepIndex + 1),
            total: number(STEPS.length),
          })}
        </span>
        <strong className="coach-mark__title">{t(current.titleKey)}</strong>
        <p className="coach-mark__text">{t(current.bodyKey)}</p>
        <div className="coach-mark__actions">
          <Button
            variant="primary"
            className="btn--small"
            onClick={advance}
            aria-label={isLast ? t('coach.doneA11y') : t('coach.nextA11y')}
            data-testid="coach-next"
          >
            {isLast ? t('coach.done') : t('coach.next')}
          </Button>
          <Button
            variant="ghost"
            className="btn--small"
            onClick={() => setSkipped(true)}
            data-testid="coach-skip"
          >
            {t('coach.skip')}
          </Button>
          <Button
            variant="ghost"
            className="btn--small"
            onClick={() => {
              void updateSettings({ onboardingDismissed: true });
            }}
            data-testid="coach-dismiss"
          >
            {t('coach.dismiss')}
          </Button>
        </div>
      </div>
      <span className="sr-only">{UI_CONFIG.onboarding.steps.join(', ')}</span>
    </aside>
  );
}
