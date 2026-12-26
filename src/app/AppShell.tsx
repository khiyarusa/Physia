import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { COMMAND_PALETTE_SHORTCUT, type AppRoute } from '../config/app';
import { LAB_IDS, type LabId } from '../config/disclosure';
import { guessInitialTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import {
  IconAbout,
  IconBuild,
  IconHome,
  IconLanguage,
  IconLearn,
  IconMore,
  IconPlay,
  IconSearch,
  IconSettings,
  LogoMark,
  Menu,
  Tooltip,
} from '../design/components';
import { useI18n, type TranslationKey } from '../i18n';
import { toTierProbe, type Capabilities } from '../platform/capabilities';
import { setAttractSettingsBlocked } from '../state/activity';
import { recordRecent } from '../state/recents';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { shortcutForId } from '../ui/shortcuts';
import { AppBackground } from './AppBackground';
import { CoachMarks } from './CoachMarks';
import { HomeScreen } from './HomeScreen';
import { LabSkeleton } from './LabSkeleton';
import { LabSwitcher } from './LabSwitcher';
import { LanguageChooser } from './LanguageChooser';
import { PerfOverlay } from './PerfOverlay';
import { qualityLabelKey } from './qualityLabels';
import { navigateToRoute, parseRoute } from './routes';
import { readScreenshotParams } from './screenshot-mode';
import type { HomeHeroTier } from '../config/home';
import type { AppMode } from '../config/ui';
import type { CommandHost } from '../ui/command-index';

const LazySettingsDialog = lazy(async () => {
  const module = await import('./SettingsDialog');
  return { default: module.SettingsDialog };
});
const LazyAboutDialog = lazy(async () => {
  const module = await import('./AboutDialog');
  return { default: module.AboutDialog };
});
const LazyCommandPalette = lazy(async () => {
  const module = await import('./CommandPalette');
  return { default: module.CommandPalette };
});
const LazyHelpDialog = lazy(async () => {
  const module = await import('./HelpDialog');
  return { default: module.HelpDialog };
});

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

const PANEL_REVEAL_DELAY_MS = 320;

export function AppShell({ capabilities, appVersion, openExternal }: AppShellProps) {
  const { t, language } = useI18n();
  const hydrated = useSettingsStore((state) => state.hydrated);
  const confirmed = useSettingsStore((state) => state.confirmed);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const settings = useSettingsStore((state) => state.settings);
  const pushToast = useToastStore((state) => state.pushToast);
  const [route, setRoute] = useState<AppRoute>(() =>
    parseRoute(typeof window === 'undefined' ? '' : window.location.hash),
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpTermId, setHelpTermId] = useState<string | null>(null);
  const [helpQuery, setHelpQuery] = useState<string | null>(null);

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
    if (typeof window === 'undefined' || route === 'home') return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('lab');
    if (route === 'learn') {
      recordRecent({ route });
      return;
    }
    let lab: LabId = route === 'build' ? 'sandbox' : 'mechanics';
    if (requested && (LAB_IDS as readonly string[]).includes(requested)) {
      lab = requested as LabId;
    }
    recordRecent({ route, lab });
  }, [route]);

  useEffect(() => {
    setAttractSettingsBlocked(
      settings.reducedMotion || settings.photosensitivitySafe || !settings.attractEnabled,
    );
  }, [settings.reducedMotion, settings.photosensitivitySafe, settings.attractEnabled]);

  // Panels fade away during direct manipulation on the lab canvas, with a
  // short reveal delay so they never flicker under the pointer.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let revealTimer = 0;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || typeof target.matches !== 'function') return;
      if (!target.matches('canvas.lab-canvas')) return;
      window.clearTimeout(revealTimer);
      document.documentElement.dataset.labManipulating = 'true';
    };
    const onUp = () => {
      if (document.documentElement.dataset.labManipulating !== 'true') return;
      window.clearTimeout(revealTimer);
      revealTimer = window.setTimeout(() => {
        delete document.documentElement.dataset.labManipulating;
      }, PANEL_REVEAL_DELAY_MS);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    return () => {
      window.clearTimeout(revealTimer);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
    };
  }, []);

  const openHelp = useCallback((termId?: string, query?: string) => {
    setHelpTermId(termId ?? null);
    setHelpQuery(query ?? null);
    setHelpOpen(true);
  }, []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);

  const toggleMode = useCallback(() => {
    const current = useSettingsStore.getState().settings.mode;
    const next: AppMode = current === 'beginner' ? 'advanced' : 'beginner';
    void updateSettings({ mode: next });
    pushToast('mode.switched', {
      mode: t(next === 'advanced' ? 'mode.advanced' : 'mode.beginner'),
    });
  }, [pushToast, t, updateSettings]);

  const toggleReducedMotion = useCallback(() => {
    void updateSettings({ reducedMotion: !useSettingsStore.getState().settings.reducedMotion });
  }, [updateSettings]);
  const toggleAttract = useCallback(() => {
    void updateSettings({ attractEnabled: !useSettingsStore.getState().settings.attractEnabled });
  }, [updateSettings]);
  const toggleDensity = useCallback(() => {
    const current = useSettingsStore.getState().settings.density;
    void updateSettings({ density: current === 'comfortable' ? 'compact' : 'comfortable' });
  }, [updateSettings]);
  const restartTour = useCallback(() => {
    void updateSettings({ onboardingDone: [], onboardingDismissed: false });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('physia:restart-tour'));
    }
  }, [updateSettings]);
  const openData = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('physia:data-open'));
    }
  }, []);
  const addProbeFromPalette = useCallback((quantityId: string) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('physia:add-probe', { detail: { quantityId } }));
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const paletteKey = shortcutForId('palette');
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === COMMAND_PALETTE_SHORTCUT
      ) {
        event.preventDefault();
        if (typeof window !== 'undefined') {
          (window as Window & { __physiaPaletteOpenStart?: number }).__physiaPaletteOpenStart =
            performance.now();
        }
        setPaletteOpen((open) => !open);
        return;
      }
      void paletteKey;
      const target = event.target as HTMLElement | null;
      const editable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (editable || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.key === '?' || event.key === 'F1') && !event.repeat) {
        event.preventDefault();
        openHelp();
        return;
      }
      if (event.key.toLowerCase() === 'm' && !event.shiftKey && !event.repeat) {
        event.preventDefault();
        toggleMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openHelp, toggleMode]);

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
  const openPalette = useCallback(() => {
    if (typeof window !== 'undefined') {
      (window as Window & { __physiaPaletteOpenStart?: number }).__physiaPaletteOpenStart =
        performance.now();
    }
    setPaletteOpen(true);
  }, []);
  const toggleTheme = useCallback(() => {
    const current = document.documentElement.dataset.theme;
    void updateSettings({ theme: current === 'dark' ? 'light' : 'dark' });
  }, [updateSettings]);
  const switchLanguage = useCallback(() => {
    const next = language === 'fa' ? 'en' : 'fa';
    void updateSettings({ language: next });
  }, [language, updateSettings]);

  const navigateLab = useCallback((lab: string) => {
    if (typeof window === 'undefined') return;
    if (lab === 'sandbox') {
      navigateToRoute('build');
      setRoute('build');
      return;
    }
    if (lab === 'mechanics') {
      window.location.href = `${window.location.pathname}#/play`;
      return;
    }
    const params = new URLSearchParams();
    params.set('lab', lab);
    params.set('mission', '');
    params.delete('mission');
    window.location.href = `${window.location.pathname}?${params.toString()}#/play`;
  }, []);
  const navigatePreset = useCallback((lab: string, presetId: string) => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    params.set('lab', lab);
    params.set('preset', presetId);
    window.location.href = `${window.location.pathname}?${params.toString()}#/play`;
  }, []);
  const navigateMission = useCallback((lab: string, missionId: string) => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    params.set('lab', lab);
    params.set('mission', missionId);
    window.location.href = `${window.location.pathname}?${params.toString()}#/play`;
  }, []);
  const paletteHost = useMemo<CommandHost>(
    () => ({
      navigate,
      navigateLab,
      navigateMission,
      navigatePreset,
      openSettings,
      openAbout,
      openHelp,
      toggleTheme,
      switchLanguage,
      toggleMode,
      toggleReducedMotion,
      toggleAttract,
      toggleDensity,
      openData,
      addProbe: addProbeFromPalette,
      restartTour,
      mode: settings.mode,
      theme: settings.theme,
      reducedMotion: settings.reducedMotion,
      attractEnabled: settings.attractEnabled,
      density: settings.density,
      language: settings.language,
    }),
    [
      navigate,
      navigateLab,
      navigateMission,
      navigatePreset,
      openSettings,
      openAbout,
      openHelp,
      toggleTheme,
      switchLanguage,
      toggleMode,
      toggleReducedMotion,
      toggleAttract,
      toggleDensity,
      openData,
      addProbeFromPalette,
      restartTour,
      settings.mode,
      settings.theme,
      settings.reducedMotion,
      settings.attractEnabled,
      settings.density,
      settings.language,
    ],
  );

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
    simScene === 'graphics-showcase' ||
    simScene === 'bench-instancing' ||
    new URLSearchParams(window.location.search).get('demo') === 'hero';
  const suggestedTier = guessInitialTier(toTierProbe(capabilities));
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const tier = settings.quality !== 'auto' ? settings.quality : (suggestedTier ?? 'low');
    document.documentElement.dataset.uiTier = tier;
  }, [settings.quality, suggestedTier]);
  const nextLanguageLabel = language === 'fa' ? t('language.switchToEn') : t('language.switchToFa');
  const isHome = route === 'home';
  const compactTopbar = route === 'play' || route === 'build';
  const overlayOpen = settingsOpen || aboutOpen || paletteOpen || helpOpen || isFirstRun;
  const heroTier: HomeHeroTier =
    settings.quality !== 'auto' ? (settings.quality as HomeHeroTier) : (suggestedTier ?? 'medium');

  return (
    <div className="app-shell" data-ready={hydrated ? 'true' : 'false'}>
      {route === 'play' ? null : (
        <AppBackground
          home={isHome}
          paused={overlayOpen}
          reducedMotion={settings.reducedMotion}
          tier={heroTier}
        />
      )}

      <a href="#main" className="skip-link">
        {t('a11y.skipToContent')}
      </a>

      <header
        className={`app-topbar glass${compactTopbar ? ' app-topbar--compact' : ''}`}
        role="banner"
      >
        {compactTopbar ? (
          <div className="brand brand--static" aria-label={t('app.name')}>
            <LogoMark size={34} />
            <span className="brand__text">
              <span className="brand__name">{t('app.name')}</span>
            </span>
          </div>
        ) : (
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
        )}

        {compactTopbar ? (
          <div className="top-actions top-actions--compact">
            <LabSwitcher />
            <Menu
              label={t('nav.menu')}
              trigger={<IconMore size={20} />}
              items={[
                {
                  id: 'nav-home',
                  label: t('nav.home'),
                  icon: <IconHome size={16} />,
                  onSelect: () => navigate('home'),
                },
                ...NAV_ITEMS.map((item) => ({
                  id: `nav-${item.route}`,
                  label: t(item.labelKey),
                  icon:
                    item.route === 'play' ? (
                      <IconPlay size={16} />
                    ) : item.route === 'learn' ? (
                      <IconLearn size={16} />
                    ) : (
                      <IconBuild size={16} />
                    ),
                  onSelect: () => navigate(item.route),
                })),
                {
                  id: 'menu-palette',
                  label: t('palette.title'),
                  icon: <IconSearch size={16} />,
                  onSelect: openPalette,
                },
                {
                  id: 'menu-language',
                  label: nextLanguageLabel,
                  icon: <IconLanguage size={16} />,
                  onSelect: switchLanguage,
                },
                {
                  id: 'menu-help',
                  label: t('help.title'),
                  onSelect: () => openHelp(),
                },
                {
                  id: 'menu-settings',
                  label: t('nav.settings'),
                  icon: <IconSettings size={16} />,
                  onSelect: openSettings,
                },
                {
                  id: 'menu-about',
                  label: t('nav.about'),
                  icon: <IconAbout size={16} />,
                  onSelect: openAbout,
                },
              ]}
            />
          </div>
        ) : (
          <>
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
          </>
        )}
      </header>

      {route === 'home' ? (
        <HomeScreen onOpenExternal={openExternalSafe} />
      ) : (
        <Suspense fallback={<LabSkeleton label={t('render.loading')} />}>
          {isSimDemo ? (
            <LazySimLab capabilities={capabilities} />
          ) : isRenderDemo ? (
            <LazyPlayLab capabilities={capabilities} />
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
            <LazyMechanicsLab capabilities={capabilities} mode="play" />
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

      {settingsOpen ? (
        <Suspense fallback={null}>
          <LazySettingsDialog open={settingsOpen} onClose={closeSettings} />
        </Suspense>
      ) : null}
      {aboutOpen ? (
        <Suspense fallback={null}>
          <LazyAboutDialog
            open={aboutOpen}
            onClose={closeAbout}
            appVersion={appVersion}
            onOpenExternal={openExternalSafe}
          />
        </Suspense>
      ) : null}
      <PerfOverlay />
      {paletteOpen ? (
        <Suspense fallback={null}>
          <LazyCommandPalette open={paletteOpen} onClose={closePalette} host={paletteHost} />
        </Suspense>
      ) : null}
      {helpOpen ? (
        <Suspense fallback={null}>
          <LazyHelpDialog
            open={helpOpen}
            onClose={closeHelp}
            initialTermId={helpTermId}
            initialQuery={helpQuery}
            onRestartTour={restartTour}
          />
        </Suspense>
      ) : null}
      {route !== 'home' && route !== 'learn' && route !== 'build' ? <CoachMarks /> : null}
      <LanguageChooser open={isFirstRun} />
    </div>
  );
}
