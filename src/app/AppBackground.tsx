import { useI18n } from '../i18n';

/** Full-viewport living aurora background (CSS only — no rAF loop). */
export function AppBackground() {
  const { t } = useI18n();
  return (
    <div
      className="canvas-region"
      data-testid="canvas-region"
      role="img"
      aria-label={t('a11y.canvasDescription')}
    >
      <div className="aurora" aria-hidden="true">
        <span className="aurora__blob aurora__blob--one" />
        <span className="aurora__blob aurora__blob--two" />
        <span className="aurora__blob aurora__blob--three" />
        <span className="aurora__glow" />
      </div>
      <div className="aurora__grid" aria-hidden="true" />
    </div>
  );
}
