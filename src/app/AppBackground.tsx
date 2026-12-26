import { HOME_HERO_CONFIG, type HomeHeroTier } from '../config/home';
import { useI18n } from '../i18n';
import { HomeHeroScene } from './HomeHeroScene';

interface AppBackgroundProps {
  readonly home?: boolean;
  readonly paused?: boolean;
  readonly reducedMotion?: boolean;
  readonly tier?: HomeHeroTier;
}

/** Full-viewport background: living aurora + real orbital simulation on home. */
export function AppBackground({
  home = false,
  paused = false,
  reducedMotion = false,
  tier = 'medium',
}: AppBackgroundProps) {
  const { t } = useI18n();
  const heroTier: HomeHeroTier = tier in HOME_HERO_CONFIG.bodyCount ? tier : 'medium';
  return (
    <div
      className="canvas-region"
      data-testid="canvas-region"
      role="img"
      aria-label={t('a11y.canvasDescription')}
    >
      <div className="aurora" aria-hidden="true">
        <span className="aurora__blob aurora__blob--one" />
        <span className="aurora__blob aurora__blob--two" />
        <span className="aurora__blob aurora__blob--three" />
        <span className="aurora__glow" />
      </div>
      <div className="aurora__grid" aria-hidden="true" />
      {home ? (
        <HomeHeroScene paused={paused} reducedMotion={reducedMotion} tier={heroTier} />
      ) : null}
    </div>
  );
}
