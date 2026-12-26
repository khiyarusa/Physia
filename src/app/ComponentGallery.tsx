import { useEffect, useRef, useState } from 'react';
import {
  Button,
  Card,
  ColorPicker,
  Dialog,
  IconCheck,
  IconMore,
  IconPlay,
  IconRefresh,
  IconWarning,
  Menu,
  NumericInput,
  OrbitSpinner,
  PlayPauseIcon,
  SegmentedControl,
  Skeleton,
  Slider,
  Tabs,
  Toggle,
  Tooltip,
  ValueTicker,
  useDialogLabels,
} from '../design/components';
import { tokens } from '../design/tokens';
import { useI18n } from '../i18n';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { useApplySettings } from './useApplySettings';

const SLIDER_STEP = 1;
const INITIAL_ANGLE = 45;
const INITIAL_GRAVITY = 9.81;

export function ComponentGallery() {
  useApplySettings();
  const { t } = useI18n();
  const themeSetting = useSettingsStore((state) => state.settings.theme);
  const systemDark =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme =
    themeSetting === 'dark' || (themeSetting === 'system' && systemDark) ? 'dark' : 'light';
  const pushToast = useToastStore((state) => state.pushToast);
  const toastShown = useRef(false);
  const [angle, setAngle] = useState(INITIAL_ANGLE);
  const [showVectors, setShowVectors] = useState(true);
  const [tier, setTier] = useState<'low' | 'medium' | 'high'>('medium');
  const [tab, setTab] = useState<'basics' | 'advanced' | 'data'>('basics');
  const [gravity, setGravity] = useState(INITIAL_GRAVITY);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [lastAction, setLastAction] = useState('');
  const dialogLabels = useDialogLabels();

  const themed = tokens.color.labThemes[theme];
  const palette = [
    { id: 'orange', label: t('gallery.swatch.orange'), hex: themed.mechanics },
    { id: 'violet', label: t('gallery.swatch.violet'), hex: themed.gravity },
    { id: 'sky', label: t('gallery.swatch.sky'), hex: themed.fluids },
    { id: 'pink', label: t('gallery.swatch.pink'), hex: themed.waves },
    { id: 'amber', label: t('gallery.swatch.amber'), hex: themed.electricity },
    { id: 'teal', label: t('gallery.swatch.teal'), hex: themed.relativity },
    { id: 'green', label: t('gallery.swatch.green'), hex: themed.sandbox },
  ];
  const selectedColor = palette[paletteIndex]?.hex ?? themed.mechanics;

  useEffect(() => {
    if (toastShown.current) return;
    toastShown.current = true;
    pushToast('gallery.sample.toast');
  }, [pushToast]);

  return (
    <main className="gallery" data-testid="component-gallery" data-ready="true">
      <header className="gallery__header">
        <h1 className="gallery__title">{t('gallery.title')}</h1>
        <p className="gallery__subtitle">{t('gallery.subtitle')}</p>
      </header>

      <div className="gallery__columns">
        <section className="gallery__section" aria-labelledby="gallery-buttons">
          <h2 id="gallery-buttons" className="gallery__heading">
            {t('gallery.buttons')}
          </h2>
          <div className="gallery__row">
            <Button variant="primary" icon={<IconPlay size={18} />}>
              {t('gallery.sample.buttonPrimary')}
            </Button>
            <Button variant="glass">{t('gallery.sample.buttonGlass')}</Button>
            <Button variant="ghost" icon={<IconRefresh size={18} />}>
              {t('gallery.sample.buttonGhost')}
            </Button>
            <Button variant="danger" icon={<IconWarning size={18} />}>
              {t('gallery.sample.buttonDanger')}
            </Button>
            <Button variant="primary" loading>
              {t('gallery.sample.buttonLoading')}
            </Button>
            <Button variant="secondary" size="sm" disabled>
              {t('gallery.sample.buttonGhost')}
            </Button>
            <Tooltip content={t('gallery.sample.tooltip')}>
              <Button variant="glass" size="lg">
                {t('gallery.sample.tooltip')}
              </Button>
            </Tooltip>
          </div>
        </section>

        <section className="gallery__section" aria-labelledby="gallery-forms">
          <h2 id="gallery-forms" className="gallery__heading">
            {t('gallery.forms')}
          </h2>
          <div className="gallery__grid">
            <Slider
              label={t('gallery.sample.sliderLabel')}
              value={angle}
              min={0}
              max={90}
              step={SLIDER_STEP}
              valueText={`${angle} ${t('gallery.sample.sliderUnit')}`}
              description={t('gallery.sample.sliderDesc')}
              onChange={setAngle}
            />
            <NumericInput
              label={t('gallery.sample.numericLabel')}
              value={gravity}
              unit={t('gallery.sample.numericUnit')}
              min={-50}
              max={50}
              step={0.01}
              description={t('gallery.sample.numericDesc')}
              invalidText={t('gallery.sample.numericError')}
              onChange={setGravity}
            />
            <NumericInput
              label={t('gallery.sample.numericLabel')}
              value={-50}
              unit={t('gallery.sample.numericUnit')}
              error={t('gallery.sample.numericError')}
              onChange={() => undefined}
            />
            <ColorPicker
              label={t('gallery.sample.colorLabel')}
              value={selectedColor}
              palette={palette}
              customLabel={t('gallery.sample.colorLabel')}
              onChange={(hex) => {
                const index = palette.findIndex(
                  (entry) => entry.hex.toLowerCase() === hex.toLowerCase(),
                );
                if (index >= 0) setPaletteIndex(index);
              }}
            />
          </div>
        </section>

        <section className="gallery__section" aria-labelledby="gallery-controls">
          <h2 id="gallery-controls" className="gallery__heading">
            {t('gallery.controls')}
          </h2>
          <div className="gallery__grid">
            <Toggle
              label={t('gallery.sample.toggleLabel')}
              description={t('gallery.sample.toggleDesc')}
              checked={showVectors}
              onChange={setShowVectors}
            />
            <Toggle
              label={t('gallery.sample.toggleLabel')}
              checked={false}
              disabled
              onChange={() => undefined}
            />
            <SegmentedControl
              label={t('gallery.sample.segmentLabel')}
              value={tier}
              onChange={setTier}
              options={[
                { value: 'low', label: t('gallery.sample.segmentLow') },
                { value: 'medium', label: t('gallery.sample.segmentMedium') },
                { value: 'high', label: t('gallery.sample.segmentHigh') },
              ]}
            />
            <Tabs
              label={t('gallery.sample.tabsLabel')}
              value={tab}
              onChange={setTab}
              options={[
                {
                  value: 'basics',
                  label: t('gallery.sample.tabBasics'),
                  icon: <IconCheck size={16} />,
                },
                { value: 'advanced', label: t('gallery.sample.tabAdvanced') },
                { value: 'data', label: t('gallery.sample.tabData') },
              ]}
            />
            <p className="gallery__readout" data-testid="gallery-tab-content">
              {t(
                tab === 'basics'
                  ? 'gallery.sample.tabBasics'
                  : tab === 'advanced'
                    ? 'gallery.sample.tabAdvanced'
                    : 'gallery.sample.tabData',
              )}
            </p>
          </div>
        </section>

        <section className="gallery__section" aria-labelledby="gallery-surfaces">
          <h2 id="gallery-surfaces" className="gallery__heading">
            {t('gallery.surfaces')}
          </h2>
          <div className="gallery__grid gallery__grid--cards">
            <Card interactive accent={themed.mechanics}>
              <h3 className="gallery__card-title">{t('gallery.sample.cardTitle')}</h3>
              <p className="gallery__card-body">{t('gallery.sample.cardBody')}</p>
              <Button
                variant="glass"
                onClick={() => setDialogOpen(true)}
                data-testid="gallery-open-dialog"
              >
                {t('gallery.openDialog')}
              </Button>
            </Card>
            <Card elevated>
              <Menu
                label={t('gallery.sample.menuLabel')}
                trigger={<IconMore size={20} />}
                initialOpen
                items={[
                  {
                    id: 'save',
                    label: t('gallery.menuSave'),
                    icon: <IconCheck size={16} />,
                    onSelect: () => setLastAction(t('gallery.menuSave')),
                  },
                  {
                    id: 'duplicate',
                    label: t('gallery.menuDuplicate'),
                    icon: <IconMore size={16} />,
                    onSelect: () => setLastAction(t('gallery.menuDuplicate')),
                  },
                  {
                    id: 'reset',
                    label: t('gallery.menuReset'),
                    icon: <IconRefresh size={16} />,
                    onSelect: () => setLastAction(t('gallery.menuReset')),
                  },
                  {
                    id: 'delete',
                    label: t('gallery.menuDelete'),
                    danger: true,
                    onSelect: () => setLastAction(t('gallery.menuDelete')),
                  },
                ]}
              />
              <p className="gallery__readout" data-testid="gallery-action">
                {lastAction}
              </p>
            </Card>
          </div>
        </section>

        <section className="gallery__section" aria-labelledby="gallery-feedback">
          <h2 id="gallery-feedback" className="gallery__heading">
            {t('gallery.feedback')}
          </h2>
          <div className="gallery__grid gallery__grid--cards">
            <Card>
              <Skeleton variant="panel" label={t('gallery.sample.skeletonLabel')} />
            </Card>
            <Card>
              <p className="field-label">{t('gallery.sample.tickerLabel')}</p>
              <ValueTicker
                value={t('gallery.sample.tickerValue')}
                className="gallery__ticker"
                label={t('gallery.sample.tickerLabel')}
              />
            </Card>
          </div>
        </section>

        <section className="gallery__section" aria-labelledby="gallery-icons">
          <h2 id="gallery-icons" className="gallery__heading">
            {t('gallery.icons')}
          </h2>
          <div className="gallery__row">
            <Button
              variant="glass"
              aria-label={t('gallery.sample.playPause')}
              onClick={() => setPlaying((current) => !current)}
              icon={<PlayPauseIcon playing={playing} />}
            >
              {t('gallery.sample.playPause')}
            </Button>
            <OrbitSpinner size={30} />
          </div>
        </section>
      </div>

      <Dialog
        open={dialogOpen}
        title={t('gallery.sample.dialogTitle')}
        onClose={() => setDialogOpen(false)}
        closeLabel={dialogLabels.closeLabel}
        closeTooltip={dialogLabels.closeTooltip}
      >
        <p className="gallery__card-body">{t('gallery.sample.dialogBody')}</p>
      </Dialog>
    </main>
  );
}
