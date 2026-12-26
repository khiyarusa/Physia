import { useEffect, useState } from 'react';
import { CREATOR_HANDLES, CREATOR_LINKS, type AppRoute } from '../config/app';
import { HOME_UI_CONFIG } from '../config/home';
import {
  IconArrowForward,
  IconBuild,
  IconLearn,
  IconPlay,
  IconTelegram,
  Tooltip,
} from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { loadRecents, recentHref, recentLabelKey, type RecentEntry } from '../state/recents';
import { useSettingsStore } from '../state/settings';
import { navigateToRoute } from './routes';
import type { PointerEvent } from 'react';
import type { ReactElement } from 'react';

interface HomeScreenProps {
  readonly onOpenExternal: (url: string) => void;
}

interface HomeChoice {
  readonly route: Exclude<AppRoute, 'home'>;
  readonly titleKey: TranslationKey;
  readonly descKey: TranslationKey;
  readonly tooltipKey: TranslationKey;
  readonly icon: ReactElement;
}

const PARALLAX_PRECISION = 3;

const HOME_CHOICES: readonly HomeChoice[] = [
  {
    route: 'play',
    titleKey: 'home.choice.play.title',
    descKey: 'home.choice.play.desc',
    tooltipKey: 'home.choice.play.tooltip',
    icon: <IconPlay size={28} />,
  },
  {
    route: 'learn',
    titleKey: 'home.choice.learn.title',
    descKey: 'home.choice.learn.desc',
    tooltipKey: 'home.choice.learn.tooltip',
    icon: <IconLearn size={28} />,
  },
  {
    route: 'build',
    titleKey: 'home.choice.build.title',
    descKey: 'home.choice.build.desc',
    tooltipKey: 'home.choice.build.tooltip',
    icon: <IconBuild size={28} />,
  },
];

export function HomeScreen({ onOpenExternal }: HomeScreenProps) {
  const { t } = useI18n();
  const reducedMotion = useSettingsStore((state) => state.settings.reducedMotion);
  const [recents, setRecents] = useState<readonly RecentEntry[]>([]);
  useEffect(() => {
    setRecents(loadRecents());
  }, []);
  const openRecent = (entry: RecentEntry) => {
    window.location.href = `${window.location.pathname}${recentHref(entry)}`;
  };
  const onCardPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (reducedMotion || event.pointerType === 'touch') return;
    const card = event.currentTarget;
    const rect = card.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
    const y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
    card.style.setProperty('--parallax-x', x.toFixed(PARALLAX_PRECISION));
    card.style.setProperty('--parallax-y', y.toFixed(PARALLAX_PRECISION));
  };
  const resetParallax = (card: HTMLElement) => {
    card.style.removeProperty('--parallax-x');
    card.style.removeProperty('--parallax-y');
  };
  return (
    <main id="main" className="home" data-testid="home">
      <section className="home__hero">
        <p className="home__eyebrow">{t('home.eyebrow')}</p>
        <h1 className="home__title">{t('home.title')}</h1>
        <p className="home__subtitle">{t('home.subtitle')}</p>
      </section>

      <section className="choice-grid" aria-label={t('nav.label')}>
        {HOME_CHOICES.map((choice) => (
          <Tooltip key={choice.route} content={t(choice.tooltipKey)} side="top">
            <button
              type="button"
              className="choice-card glass"
              data-choice={choice.route}
              data-testid={`home-choice-${choice.route}`}
              onPointerMove={onCardPointerMove}
              onPointerLeave={(event) => resetParallax(event.currentTarget)}
              onBlur={(event) => resetParallax(event.currentTarget)}
              onClick={() => navigateToRoute(choice.route, { transition: true })}
            >
              <span className="choice-card__glow" aria-hidden="true" />
              <span className="choice-card__icon" aria-hidden="true">
                {choice.icon}
              </span>
              <span className="choice-card__title">{t(choice.titleKey)}</span>
              <span className="choice-card__desc">{t(choice.descKey)}</span>
              <span className="choice-card__arrow" aria-hidden="true">
                <IconArrowForward size={20} />
              </span>
            </button>
          </Tooltip>
        ))}
      </section>

      {recents.length > 0 ? (
        <section className="home-recents" aria-label={t('home.recent')} data-testid="home-recents">
          <span className="home-recents__label">{t('home.continue')}</span>
          <div className="home-recents__list">
            {recents.slice(0, HOME_UI_CONFIG.recentShown).map((entry, index) => (
              <button
                key={`${entry.route}:${entry.lab ?? ''}`}
                type="button"
                className={`home-recents__item${index === 0 ? ' home-recents__item--primary' : ''}`}
                data-testid={`home-recent-${index}`}
                onClick={() => openRecent(entry)}
              >
                <span>{t(recentLabelKey(entry) as TranslationKey)}</span>
                {index === 0 ? <IconArrowForward size={16} /> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <footer className="home-footer">
        <div className="home-footer__creator">
          <span className="home-footer__label">{t('home.creatorLabel')}</span>
          <span className="home-footer__name">{t('creator.name')}</span>
          <span className="home-footer__dot" aria-hidden="true" />
          <div className="home-footer__links" aria-label={t('a11y.creatorLinks')} role="group">
            <Tooltip content={t('about.openExternalTooltip')}>
              <button
                type="button"
                className="footer-link"
                onClick={() => onOpenExternal(CREATOR_LINKS.telegram)}
              >
                <IconTelegram size={16} />
                <span>{t('creator.telegram')}</span>
                <bdi dir="ltr">{CREATOR_HANDLES.telegram}</bdi>
              </button>
            </Tooltip>
            <Tooltip content={t('about.openExternalTooltip')}>
              <button
                type="button"
                className="footer-link"
                onClick={() => onOpenExternal(CREATOR_LINKS.rubika)}
              >
                <span>{t('creator.rubika')}</span>
                <bdi dir="ltr">{CREATOR_HANDLES.rubika}</bdi>
              </button>
            </Tooltip>
          </div>
        </div>
        <p className="home-footer__offline">{t('home.footerOffline')}</p>
      </footer>
    </main>
  );
}
