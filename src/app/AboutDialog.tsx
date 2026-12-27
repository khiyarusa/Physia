import { CREATOR_HANDLES, CREATOR_LINKS, RELEASES_URL } from '../config/app';
import manifest from '../content/manifest.json';
import { Button, Dialog, IconCopy, IconTelegram } from '../design/components';
import { useI18n } from '../i18n';
import { getRendererDiagnostics } from '../render/diagnostics';
import { useToastStore } from '../state/toasts';

interface AboutDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly appVersion: string;
  readonly onOpenExternal: (url: string) => void;
}

export function AboutDialog({ open, onClose, appVersion, onOpenExternal }: AboutDialogProps) {
  const { t, language, number } = useI18n();
  const pushToast = useToastStore((state) => state.pushToast);
  const copyDiagnostics = async () => {
    const payload = JSON.stringify(
      {
        app: 'Physia',
        version: appVersion,
        language,
        renderer: getRendererDiagnostics(),
      },
      null,
      2,
    );
    try {
      await navigator.clipboard.writeText(payload);
      pushToast('error.copied');
    } catch {
      pushToast('error.copyFailed');
    }
  };
  return (
    <Dialog
      open={open}
      title={t('about.title')}
      onClose={onClose}
      size="sm"
      closeLabel={t('common.close')}
      closeTooltip={t('common.close')}
    >
      <div className="about">
        <p className="about__version num">{t('about.version', { version: appVersion })}</p>
        <p className="about__line">{t('about.license')}</p>
        <p className="about__line about__muted">{t('about.licenseNote')}</p>
        <div className="about__links">
          <Button
            icon={<IconCopy size={18} />}
            tooltip={t('about.copyTooltip')}
            onClick={() => void copyDiagnostics()}
          >
            {t('error.copy')}
          </Button>
          <Button
            variant="secondary"
            tooltip={t('about.checkReleasesTooltip')}
            onClick={() => onOpenExternal(RELEASES_URL)}
            data-testid="about-check-releases"
          >
            {t('about.checkReleases')}
          </Button>
        </div>

        <section className="about__section">
          <h3 className="about__section-title">{t('about.contentTitle')}</h3>
          <p className="about__line" data-testid="about-content-summary">
            {t('about.contentSummary', {
              experiments: number(manifest.totals.experiments),
              missions: number(manifest.totals.missions),
              starters: number(manifest.totals.sandboxStarters),
            })}
          </p>
        </section>

        <section className="about__section">
          <h3 className="about__section-title">{t('about.privacyTitle')}</h3>
          <p className="about__line">{t('about.privacyBody')}</p>
        </section>

        <section className="about__section">
          <h3 className="about__section-title">{t('about.creatorTitle')}</h3>
          <p className="about__creator">{t('creator.name')}</p>
          <div className="about__links" role="group" aria-label={t('a11y.creatorLinks')}>
            <Button
              icon={<IconTelegram size={18} />}
              tooltip={t('about.openExternalTooltip')}
              onClick={() => onOpenExternal(CREATOR_LINKS.telegram)}
            >
              <span>{t('creator.telegram')}</span>
              <bdi dir="ltr">{CREATOR_HANDLES.telegram}</bdi>
            </Button>
            <Button
              tooltip={t('about.openExternalTooltip')}
              onClick={() => onOpenExternal(CREATOR_LINKS.rubika)}
            >
              <span>{t('creator.rubika')}</span>
              <bdi dir="ltr">{CREATOR_HANDLES.rubika}</bdi>
            </Button>
          </div>
        </section>
      </div>
    </Dialog>
  );
}
