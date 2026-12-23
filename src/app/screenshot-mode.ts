import { QUALITY_TIERS, type QualityTier } from '../config/quality';

export interface ScreenshotParams {
  readonly active: boolean;
  readonly scene: string | null;
  readonly tier: QualityTier | null;
  readonly locale: 'fa' | 'en' | null;
  readonly theme: 'light' | 'dark' | null;
  readonly time: number | null;
  readonly fault: string | null;
  readonly debug: boolean;
}

const INACTIVE: ScreenshotParams = {
  active: false,
  scene: null,
  tier: null,
  locale: null,
  theme: null,
  time: null,
  fault: null,
  debug: false,
};

export function readScreenshotParams(search: string): ScreenshotParams {
  if (!search) {
    return INACTIVE;
  }
  const params = new URLSearchParams(search);
  if (!params.has('screenshot')) {
    return INACTIVE;
  }
  const scene = params.get('screenshot');
  const tierParam = params.get('tier');
  const tier =
    tierParam !== null && (QUALITY_TIERS as readonly string[]).includes(tierParam)
      ? (tierParam as QualityTier)
      : null;
  const localeParam = params.get('locale');
  const locale = localeParam === 'fa' || localeParam === 'en' ? localeParam : null;
  const themeParam = params.get('theme');
  const theme = themeParam === 'light' || themeParam === 'dark' ? themeParam : null;
  const timeParam = params.get('t');
  const parsedTime = timeParam === null ? null : Number(timeParam);
  const time = parsedTime !== null && Number.isFinite(parsedTime) ? parsedTime : null;
  return {
    active: true,
    scene,
    tier,
    locale,
    theme,
    time,
    fault: params.get('fault'),
    debug: params.get('debug') === '1',
  };
}
