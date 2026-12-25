import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { COMMAND_PALETTE_SHORTCUT, type AppRoute } from '../config/app';
import { guessInitialTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import {
  IconAbout,
  IconLanguage,
  IconSearch,
  IconSettings,
  LogoMark,
  Tooltip,
} from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { toTierProbe, type Capabilities } from '../platform/capabilities';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { AboutDialog } from './AboutDialog';
import { AppBackground } from './AppBackground';
import { CommandPalette } from './CommandPalette';
import { HomeScreen } from './HomeScreen';
import { LanguageChooser } from './LanguageChooser';
import { qualityLabelKey } from './qualityLabels';
import { navigateToRoute, parseRoute } from './routes';
import { readScreenshotParams } from './screenshot-mode';
import { SettingsDialog } from './SettingsDialog';

const LazyPlayLab = lazy(async () => {
  const module = await import('./PlayLab');
  return { default: module.PlayLab };
});

const LazySimLab = lazy(async () => {
  const module = await import('./SimLab');
  return { default: module.SimLab };
});

const LazyMechanicsLab = lazy(async () => {
  const module = await import('./MechanicsLab');
  return { default: module.MechanicsLab };
});

const LazySandboxLab = lazy(async () => {
  const module = await import('./SandboxLab');
  return { default: module.SandboxLab };
});

const LazyGravityLab = lazy(async () => {
  const module = await import('./GravityLab');
  return { default: module.GravityLab };
});

const LazyFluidsLab = lazy(async () => {
  const module = await import('./FluidsLab');
  return { default: module.FluidsLab };
});

const LazyWavesLab = lazy(async () => {
  const module = await import('./WavesLab');
  return { default: module.WavesLab };
});
const LazyElectricityLab = lazy(async () => {
  const module = await import('./ElectricityLab');
  return { default: module.ElectricityLab };
});

const LazyThermoLab = lazy(async () => {
  const module = await import('./ThermoLab');
  return { default: module.ThermoLab };
});

const LazyRqLab = lazy(async () => {
  const module = await import('./RelativityQuantumLab');
  return { default: module.RelativityQuantumLab };
});

const LazyLearnLab = lazy(async () => {
  const module = await import('./LearnLab');
  return { default: module.LearnLab };
});

const LazyDataPanel = lazy(async () => {
  const module = await import('./data/DataPanel');
  return { default: module.DataPanel };
});

interface AppShellProps {
  readonly capabilities: Capabilities;
  readonly appVersion: string;
  readonly openExternal: (url: string) => Promise<void>;
}

const NAV_ITEMS: readonly {
  readonly route: AppRoute;
  readonly labelKey: TranslationKey;
  readonly tooltipKey: TranslationKey;
}[] = [
  { route: 'play', labelKey: 'nav.play', tooltipKey: 'nav.playTooltip' },
  { route: 'learn', labelKey: 'nav.learn', tooltipKey: 'nav.learnTooltip' },
  { route: 'build', labelKey: 'nav.build', tooltipKey: 'nav.buildTooltip' },
];

export function AppShell({ capabilities, appVersion, openExternal }: AppShellProps) {
  const { t, language } = useI18n();
  const hydrated = useSettingsStore((state) => state.hydrated);
  const confirmed = useSettingsStore((state) => state.confirmed);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const pushToast = useToastStore((state) => state.pushToast);
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(typeof window === 'undefined' ? '' : window.location.hash),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useLayoutEffect(() => {
    if (route === 'home') {
      delete document.documentElement.dataset.labGlass;
      return;
    }
    const screenshot = readScreenshotParams(window.location.search);
    const softwareRenderer =
      screenshot.active ||
      (capabilities.rendererString !== null &&
        new RegExp(RENDER_CONFIG.softwareRendererPattern, 'i').test(capabilities.rendererString));
    if (softwareRenderer) {
      document.documentElement.dataset.labGlass = 'opaque';
    } else {
      delete document.documentElement.dataset.labGlass;
    }
  }, [route, capabilities.rendererString]);

  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === COMMAND_PALETTE_SHORTCUT
      ) {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openExternalSafe = useCallback(
    (url: string) => {
      void openExternal(url).catch(() => {
        pushToast('toast.externalBlocked');
      });
    },
    [openExternal, pushToast],
  );

  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeAbout = useCallback(() => setAboutOpen(false), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  const openAbout = useCallback(() => setAboutOpen(true), []);
  const navigate = useCallback((next: AppRoute) => {
    navigateToRoute(next);
    setRoute(next);
  }, []);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const toggleTheme = useCallback(() => {
    const current = document.documentElement.dataset.theme;
    void updateSettings({ theme: current === 'dark' ? 'light' : 'dark' });
  }, [updateSettings]);
  const switchLanguage = useCallback(() => {
    const next = language === 'fa' ? 'en' : 'fa';
    void updateSettings({ language: next });
  }, [language, updateSettings]);

  const isFirstRun = hydrated && !confirmed;
  const simScene =
    readScreenshotParams(window.location.search).scene ??
    new URLSearchParams(window.location.search).get('demo');
  const isSimDemo = simScene === 'projectile' || simScene === 'spring';
  const isGravityLab =
    new URLSearchParams(window.location.search).get('lab') === 'gravity' ||
    (simScene ?? '').startsWith('gravity');
  const isFluidsLab =
    new URLSearchParams(window.location.search).get('lab') === 'fluids' ||
    (simScene ?? '').startsWith('fluid');
  const isWavesLab =
    new URLSearchParams(window.location.search).get('lab') === 'waves' ||
    new URLSearchParams(window.location.search).get('lab') === 'optics' ||
    (simScene ?? '').startsWith('wave') ||
    (simScene ?? '').startsWith('optics');
  const isElectricityLab =
    new URLSearchParams(window.location.search).get('lab') === 'electricity' ||
    (simScene ?? '').startsWith('elec');
  const isThermoLab =
    new URLSearchParams(window.location.search).get('lab') === 'thermo' ||
    (simScene ?? '').startsWith('thermo');
  const isRqLab =
    new URLSearchParams(window.location.search).get('lab') === 'rq' ||
    (simScene ?? '').startsWith('rq-');
  const isRenderDemo =
    simScene === 'hero' ||
    simScene === 'bench-instancing' ||
    new URLSearchParams(window.location.search).get('demo') === 'hero';
  const suggestedTier = guessInitialTier(toTierProbe(capabilities));
  const nextLanguageLabel = language === 'fa' ? t('language.switchToEn') : t('language.switchToFa');

  return (
    <div className="app-shell" data-ready={hydrated ? 'true' : 'false'}>
      {route === 'play' ? null : <AppBackground />}

      <a href="#main" className="skip-link">
        {t('a11y.skipToContent')}
      </a>

      <header className="app-topbar glass" role="banner">
        <Tooltip content={t('nav.homeTooltip')}>
          <button
            type="button"
            className="brand"
            aria-label={t('nav.home')}
            onClick={() => navigate('home')}
          >
            <LogoMark size={34} />
            <span className="brand__text">
              <span className="brand__name">{t('app.name')}</span>
              <span className="brand__tagline">{t('app.tagline')}</span>
            </span>
          </button>
        </Tooltip>

        <nav className="topnav" aria-label={t('nav.label')}>
          {NAV_ITEMS.map((item) => (
            <Tooltip key={item.route} content={t(item.tooltipKey)}>
              <button
                type="button"
                className={`topnav__item${route === item.route ? ' topnav__item--active' : ''}`}
                aria-current={route === item.route ? 'page' : undefined}
                onClick={() => navigate(item.route)}
              >
                {t(item.labelKey)}
              </button>
            </Tooltip>
          ))}
        </nav>

        <div className="top-actions">
          <Tooltip content={t('nav.paletteTooltip')}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('palette.title')}
              onClick={openPalette}
            >
              <IconSearch size={19} />
            </button>
          </Tooltip>
          <Tooltip content={t('nav.languageTooltip')}>
            <button
              type="button"
              className="lang-switch"
              aria-label={t('nav.languageTooltip')}
              onClick={switchLanguage}
            >
              <IconLanguage size={18} />
              <span>{nextLanguageLabel}</span>
            </button>
          </Tooltip>
          <Tooltip content={t('nav.settingsTooltip')}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('nav.settings')}
              onClick={openSettings}
            >
              <IconSettings size={20} />
            </button>
          </Tooltip>
          <Tooltip content={t('nav.aboutTooltip')}>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('nav.about')}
              onClick={openAbout}
            >
              <IconAbout size={20} />
            </button>
          </Tooltip>
        </div>
      </header>

      {route === 'home' ? (
        <HomeScreen onOpenExternal={openExternalSafe} />
      ) : (
        <Suspense
          fallback={
            <div className="lab-loading glass" role="status">
              {t('render.loading')}
            </div>
          }
        >
          {isSimDemo ? (
            <LazySimLab capabilities={capabilities} />
          ) : isGravityLab ? (
            <LazyGravityLab capabilities={capabilities} />
          ) : isFluidsLab ? (
            <LazyFluidsLab capabilities={capabilities} />
          ) : isWavesLab ? (
            <LazyWavesLab capabilities={capabilities} />
          ) : isElectricityLab ? (
            <LazyElectricityLab capabilities={capabilities} />
          ) : isThermoLab ? (
            <LazyThermoLab capabilities={capabilities} />
          ) : isRqLab ? (
            <LazyRqLab capabilities={capabilities} />
          ) : route === 'play' ? (
            isRenderDemo ? (
              <LazyPlayLab capabilities={capabilities} />
            ) : (
              <LazyMechanicsLab capabilities={capabilities} mode="play" />
            )
          ) : route === 'learn' ? (
            <LazyLearnLab />
          ) : (
            <LazySandboxLab capabilities={capabilities} />
          )}
        </Suspense>
      )}

      {route !== 'home' && route !== 'learn' ? (
        <Suspense fallback={null}>
          <LazyDataPanel />
        </Suspense>
      ) : null}

      <footer className="dock glass" data-testid="bottom-dock">
        <span className="dock__dot" aria-hidden="true" />
        <span>{t('dock.statusReady')}</span>
        <span className="dock__sep" aria-hidden="true" />
        <span>
          {t('dock.suggested', {
            tier: suggestedTier ? t(qualityLabelKey(suggestedTier)) : t('quality.low'),
          })}
        </span>
        <span className="dock__sep" aria-hidden="true" />
        <span className="dock__version num">{t('dock.stage', { version: appVersion })}</span>
      </footer>

      <SettingsDialog open={settingsOpen} onClose={closeSettings} />
      <AboutDialog
        open={aboutOpen}
        onClose={closeAbout}
        appVersion={appVersion}
        onOpenExternal={openExternalSafe}
      />
      <CommandPalette
        open={paletteOpen}
        onClose={closePalette}
        onNavigate={navigate}
        onOpenSettings={openSettings}
        onOpenAbout={openAbout}
        onToggleTheme={toggleTheme}
        onSwitchLanguage={switchLanguage}
      />
      <LanguageChooser open={isFirstRun} />
    </div>
  );
}
