import { guessInitialTier } from '../config/quality';
import { Button, IconArrowBack } from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { toTierProbe } from '../platform/capabilities';
import { qualityLabelKey } from './qualityLabels';
import { navigateToRoute } from './routes';
import type { AppRoute } from '../config/app';
import type { Capabilities } from '../platform/capabilities';

interface RouteShellProps {
  readonly route: Exclude<AppRoute, 'home'>;
  readonly capabilities: Capabilities;
}

const TITLE_KEYS: Record<Exclude<AppRoute, 'home'>, TranslationKey> = {
  play: 'route.play.title',
  learn: 'route.learn.title',
  build: 'route.build.title',
};

const NOTE_KEYS: Record<Exclude<AppRoute, 'home'>, TranslationKey> = {
  play: 'route.play.note',
  learn: 'route.learn.note',
  build: 'route.build.note',
};

export function RouteShell({ route, capabilities }: RouteShellProps) {
  const { t, number } = useI18n();
  const tier = guessInitialTier(toTierProbe(capabilities)) ?? 'low';

  return (
    <main id="main" className="route-shell" data-testid={`route-shell-${route}`}>
      <div className="route-shell__card glass">
        <h1 className="route-shell__title">{t(TITLE_KEYS[route])}</h1>
        <p className="route-shell__note">{t(NOTE_KEYS[route])}</p>

        <section className="capability-summary" aria-labelledby="capability-summary-title">
          <h2 id="capability-summary-title" className="capability-summary__title">
            {t('route.capabilitiesTitle')}
          </h2>
          <dl className="capability-list">
            <div className="capability-list__row">
              <dt>{t('route.webgl2')}</dt>
              <dd>{capabilities.webgl2 ? t('route.yes') : t('route.no')}</dd>
            </div>
            <div className="capability-list__row">
              <dt>{t('route.webgpu')}</dt>
              <dd>{capabilities.webgpu ? t('route.yes') : t('route.no')}</dd>
            </div>
            <div className="capability-list__row">
              <dt>{t('route.maxTexture')}</dt>
              <dd className="num">
                {t('route.pixelValue', { value: number(capabilities.maxTextureSize) })}
              </dd>
            </div>
            <div className="capability-list__row">
              <dt>{t('route.cores')}</dt>
              <dd className="num">{number(capabilities.hardwareConcurrency)}</dd>
            </div>
            <div className="capability-list__row">
              <dt>{t('route.memory')}</dt>
              <dd className="num">
                {capabilities.deviceMemoryGb === null
                  ? t('route.memoryUnknown')
                  : t('route.memoryValue', { value: number(capabilities.deviceMemoryGb) })}
              </dd>
            </div>
            <div className="capability-list__row">
              <dt>{t('route.suggestedQuality')}</dt>
              <dd>{t(qualityLabelKey(tier))}</dd>
            </div>
          </dl>
        </section>

        <div className="route-shell__actions">
          <Button
            variant="primary"
            icon={<IconArrowBack size={18} />}
            tooltip={t('common.backToHome')}
            onClick={() => navigateToRoute('home')}
          >
            {t('common.backToHome')}
          </Button>
        </div>
      </div>
    </main>
  );
}
