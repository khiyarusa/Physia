import { Dialog } from '../design/components';
import { useI18n } from '../i18n';
import { useSettingsStore } from '../state/settings';

interface LanguageChooserProps {
  readonly open: boolean;
}

export function LanguageChooser({ open }: LanguageChooserProps) {
  const { t, language } = useI18n();
  const confirmFirstRun = useSettingsStore((state) => state.confirmFirstRun);

  return (
    <Dialog
      open={open}
      title={t('settings.firstRunTitle')}
      onClose={() => undefined}
      size="md"
      closeLabel={t('common.close')}
      closeTooltip={t('common.close')}
      hideClose
    >
      <p className="field-description">{t('settings.firstRunDesc')}</p>
      <div className="language-choices" role="group" aria-label={t('settings.language')}>
        <button
          type="button"
          dir="rtl"
          lang="fa"
          className={`language-choice${language === 'fa' ? ' language-choice--guessed' : ''}`}
          onClick={() => void confirmFirstRun('fa')}
        >
          <span className="language-choice__native">{t('language.fa')}</span>
        </button>
        <button
          type="button"
          dir="ltr"
          lang="en"
          className={`language-choice${language === 'en' ? ' language-choice--guessed' : ''}`}
          onClick={() => void confirmFirstRun('en')}
        >
          <span className="language-choice__native">{t('language.en')}</span>
        </button>
      </div>
    </Dialog>
  );
}
