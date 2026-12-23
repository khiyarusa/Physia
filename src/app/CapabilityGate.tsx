import { Button, IconRefresh } from '../design/components';
import { useI18n } from '../i18n';
import { AppBackground } from './AppBackground';
import { useApplySettings } from './useApplySettings';
import type { Capabilities } from '../platform/capabilities';
import type { ReactNode } from 'react';

interface CapabilityGateProps {
  readonly capabilities: Capabilities;
  readonly children: ReactNode;
}

export function CapabilityGate({ capabilities, children }: CapabilityGateProps) {
  useApplySettings();
  const { t } = useI18n();
  if (capabilities.webgl2) {
    return <>{children}</>;
  }
  return (
    <div className="capability-screen">
      <AppBackground />
      <div className="capability-card glass" role="alert">
        <h1 className="capability-card__title">{t('capability.blockedTitle')}</h1>
        <p className="capability-card__body">{t('capability.blockedBody')}</p>
        <p className="capability-card__hint">{t('capability.blockedTry')}</p>
        <Button
          variant="primary"
          icon={<IconRefresh size={18} />}
          onClick={() => window.location.reload()}
        >
          {t('capability.blockedReload')}
        </Button>
      </div>
    </div>
  );
}
