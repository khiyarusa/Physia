import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { APP_VERSION } from '../config/app';
import { Button, IconCheck, IconCopy, IconRefresh } from '../design/components';
import { useI18n } from '../i18n';
import { getRendererDiagnostics } from '../render/diagnostics';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
}

export function buildDiagnostics(error: Error): string {
  return JSON.stringify(
    {
      app: 'Physia',
      version: APP_VERSION,
      errorName: error.name,
      errorMessage: error.message,
      stack: error.stack ?? null,
      language: typeof document !== 'undefined' ? document.documentElement.lang : null,
      platform: typeof navigator !== 'undefined' ? navigator.platform : null,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
      url: typeof window !== 'undefined' ? window.location.href : null,
      renderer: getRendererDiagnostics(),
    },
    null,
    2,
  );
}

function ErrorScreen({ error }: { readonly error: Error }) {
  const { t } = useI18n();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const diagnostics = buildDiagnostics(error);

  const copyDiagnostics = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(diagnostics);
        setCopyState('copied');
      } else {
        throw new Error('Clipboard unavailable');
      }
    } catch {
      setCopyState('failed');
    }
  };

  return (
    <div className="error-screen" role="alert">
      <div className="error-card glass">
        <h1 className="error-card__title">{t('error.title')}</h1>
        <p className="error-card__body">{t('error.body')}</p>
        <div className="error-card__actions">
          <Button
            variant="primary"
            icon={<IconRefresh size={18} />}
            onClick={() => window.location.reload()}
          >
            {t('error.reload')}
          </Button>
          <Button
            icon={copyState === 'copied' ? <IconCheck size={18} /> : <IconCopy size={18} />}
            onClick={() => void copyDiagnostics()}
          >
            {t('error.copy')}
          </Button>
        </div>
        {copyState === 'copied' ? (
          <p className="error-card__status" role="status">
            {t('error.copied')}
          </p>
        ) : null}
        {copyState === 'failed' ? (
          <p className="error-card__status" role="status">
            {t('error.copyFailed')}
          </p>
        ) : null}
        <details className="error-details">
          <summary>{t('error.details')}</summary>
          <pre className="error-details__pre" tabIndex={0}>
            {diagnostics}
          </pre>
        </details>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep diagnostics in the console for reports; never show raw codes to the user.
    console.error('Physia crashed:', error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return <ErrorScreen error={this.state.error} />;
    }
    return this.props.children;
  }
}
