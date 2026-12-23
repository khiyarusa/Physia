import { CREATOR_HANDLES, CREATOR_LINKS, type AppRoute } from '../config/app';
import {
  IconArrowForward,
  IconBuild,
  IconLearn,
  IconPlay,
  IconTelegram,
  Tooltip,
} from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { navigateToRoute } from './routes';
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
              onClick={() => navigateToRoute(choice.route)}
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
