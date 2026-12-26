import { lazy, Suspense, useEffect, useState } from 'react';
import { APP_VERSION } from '../config/app';
import { ToastViewport } from '../design/components';
import { useI18n } from '../i18n';
import {
  createSettingsStorage,
  getPlatform,
  probeCapabilities,
  type Capabilities,
  type Platform,
} from '../platform';
import { configureSettingsStorage, useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { AppBackground } from './AppBackground';
import { AppShell } from './AppShell';
import { CapabilityGate } from './CapabilityGate';
import { ErrorBoundary } from './ErrorBoundary';
import { readScreenshotParams } from './screenshot-mode';

const LazyGallery = lazy(async () => {
  const module = await import('./ComponentGallery');
  return { default: module.ComponentGallery };
});

type BootState =
  | { readonly status: 'loading' }
  | {
      readonly status: 'ready';
      readonly capabilities: Capabilities;
      readonly appVersion: string;
      readonly platform: Platform;
    }
  | { readonly status: 'error'; readonly error: Error };

function ThrowError({ error }: { readonly error: Error }): null {
  throw error;
}

export function App() {
  const { t } = useI18n();
  const [boot, setBoot] = useState<BootState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        const platform = await getPlatform();
        configureSettingsStorage(createSettingsStorage(platform));
        const notice = await useSettingsStore.getState().hydrateSettings();
        const screenshot = readScreenshotParams(window.location.search);
        if (screenshot.active) {
          const current = useSettingsStore.getState().settings;
          useSettingsStore.setState({
            settings: {
              ...current,
              ...(screenshot.locale ? { language: screenshot.locale } : {}),
              ...(screenshot.theme ? { theme: screenshot.theme } : {}),
              ...(screenshot.tier ? { quality: screenshot.tier } : {}),
            },
            confirmed: true,
          });
        }
        const capabilities = probeCapabilities();
        let appVersion = APP_VERSION;
        try {
          appVersion = await platform.appVersion();
        } catch {
          appVersion = APP_VERSION;
        }
        if (cancelled) {
          return;
        }
        if (notice === 'corrupt') {
          useToastStore.getState().pushToast('toast.corruptSettings');
        } else if (notice === 'oversized') {
          useToastStore.getState().pushToast('toast.oversizedSettings');
        }
        setBoot({ status: 'ready', capabilities, appVersion, platform });
      } catch (error) {
        if (!cancelled) {
          setBoot({
            status: 'error',
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  if (boot.status === 'loading') {
    return (
      <div className="boot-screen">
        <AppBackground />
        <div className="boot-card glass" role="status">
          {t('loading.title')}
        </div>
        <ToastViewport />
      </div>
    );
  }

  if (boot.status === 'error') {
    return (
      <ErrorBoundary>
        <ThrowError error={boot.error} />
      </ErrorBoundary>
    );
  }

  const showGallery =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('gallery') === '1';
  if (showGallery) {
    return (
      <ErrorBoundary>
        <AppBackground />
        <Suspense fallback={null}>
          <LazyGallery />
        </Suspense>
        <ToastViewport />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <CapabilityGate capabilities={boot.capabilities}>
        <AppShell
          capabilities={boot.capabilities}
          appVersion={boot.appVersion}
          openExternal={(url) => boot.platform.openExternal(url)}
        />
      </CapabilityGate>
      <ToastViewport />
    </ErrorBoundary>
  );
}
