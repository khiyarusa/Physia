import { useRef, useState } from 'react';
import { MECHANICS_CONFIG, MATERIAL_PRESETS } from '../../config/mechanics';
import {
  Button,
  Dialog,
  IconCheck,
  IconPlay,
  IconRefresh,
  IconWarning,
  Tooltip,
  useDialogLabels,
} from '../../design/components';
import { useI18n } from '../../i18n';
import { localized } from '../../labs/mechanics/types';
import type { FormulaCheckResult } from './types';
import type { EnergyBreakdown } from '../../labs/mechanics/energy';
import type {
  ExperimentDef,
  ExperimentMeasurements,
  ExperimentParams,
  MissionDef,
  MissionProgressEntry,
} from '../../labs/mechanics/types';

export interface CheckView {
  readonly check: ExperimentDef['checks'][number];
  readonly result: FormulaCheckResult;
}

interface ExperimentCardProps {
  readonly experiment: ExperimentDef;
  readonly params: ExperimentParams;
  readonly measurements: ExperimentMeasurements | null;
  readonly checks: readonly CheckView[];
  readonly stepIndex: number;
  readonly stepDone: boolean;
  readonly stepsDone: readonly boolean[];
  readonly collapsed: boolean;
  readonly onToggleCollapse: () => void;
  readonly onStepChange: (index: number) => void;
  readonly onParamChange: (key: string, value: number | string) => void;
  readonly onBack: () => void;
  readonly onReset: () => void;
  readonly onSkip: () => void;
}

export function ExperimentCard({
  experiment,
  params,
  measurements,
  checks,
  stepIndex,
  stepDone,
  stepsDone,
  collapsed,
  onToggleCollapse,
  onStepChange,
  onParamChange,
  onBack,
  onReset,
  onSkip,
}: ExperimentCardProps) {
  const { t, language, number } = useI18n();
  const [hintOpen, setHintOpen] = useState(false);
  const step = experiment.steps[stepIndex] ?? experiment.steps[0];
  const totalSteps = experiment.steps.length;
  const isLast = stepIndex >= totalSteps - 1;
  if (collapsed) {
    return (
      <div className="mech-card-pill glass" data-testid="mech-experiment-card">
        <button
          type="button"
          className="mech-card-pill__btn"
          aria-label={t('mech.experiment.expand')}
          title={t('mech.experiment.expand')}
          onClick={onToggleCollapse}
        >
          <span className="mech-card-pill__dot" aria-hidden="true" />
          <span>{localized(experiment.title, language)}</span>
        </button>
      </div>
    );
  }
  return (
    <section
      className="mech-card glass"
      data-testid="mech-experiment-card"
      aria-label={localized(experiment.title, language)}
    >
      <header className="mech-card__header">
        <div className="mech-card__title-wrap">
          <span className="mech-card__index num">{number(experiment.order)}</span>
          <h2 className="mech-card__title">{localized(experiment.title, language)}</h2>
        </div>
        <div className="mech-card__header-actions">
          <button type="button" className="sim-chip-btn" onClick={onBack}>
            {t('mech.backToExperiments')}
          </button>
          <button
            type="button"
            className="sim-chip-btn"
            aria-label={t('mech.experiment.collapse')}
            title={t('mech.experiment.collapse')}
            onClick={onToggleCollapse}
          >
            −
          </button>
        </div>
      </header>

      <p className="mech-card__goal">
        <strong>{t('mech.experiment.goal')}:</strong> {localized(experiment.goal, language)}
      </p>

      {experiment.prediction ? (
        <p className="field-description" data-testid="mech-prediction">
          <strong>{t('mech.experiment.prediction')}:</strong>{' '}
          {localized(experiment.prediction, language)}
        </p>
      ) : null}

      <div
        className="mech-steps"
        role="group"
        aria-label={t('mech.experiment.step', {
          current: number(stepIndex + 1),
          total: number(totalSteps),
        })}
      >
        <div className="mech-steps__dots">
          {experiment.steps.map((_item, index) => (
            <button
              key={`${experiment.id}-step-${index}`}
              type="button"
              className={`mech-step-dot${index === stepIndex ? ' mech-step-dot--current' : ''}${stepsDone[index] ? ' mech-step-dot--done' : ''}`}
              aria-label={t('mech.experiment.step', {
                current: number(index + 1),
                total: number(totalSteps),
              })}
              aria-current={index === stepIndex ? 'step' : undefined}
              onClick={() => onStepChange(index)}
            >
              {stepsDone[index] ? '✓' : number(index + 1)}
            </button>
          ))}
        </div>
        <span className="mech-steps__label num">
          {t('mech.experiment.step', { current: number(stepIndex + 1), total: number(totalSteps) })}
        </span>
      </div>

      {step ? (
        <p className="mech-card__step" data-testid="mech-current-step">
          {localized(step.text, language)}
        </p>
      ) : null}

      <div className="mech-card__step-actions">
        <button
          type="button"
          className="sim-chip-btn"
          disabled={stepIndex === 0}
          onClick={() => onStepChange(Math.max(0, stepIndex - 1))}
        >
          {t('mech.experiment.back')}
        </button>
        {!isLast ? (
          <Button
            variant="primary"
            disabled={!stepDone}
            title={stepDone ? undefined : t('mech.step.locked')}
            onClick={() => onStepChange(Math.min(totalSteps - 1, stepIndex + 1))}
          >
            {t('mech.experiment.next')}
          </Button>
        ) : stepDone ? (
          <span className="mech-pass-badge mech-pass-badge--pass">
            <IconCheck size={16} /> {t('mech.experiment.done')}
          </span>
        ) : null}
        {!stepDone ? (
          <button type="button" className="sim-chip-btn" onClick={onSkip}>
            {t('mech.experiment.skip')}
          </button>
        ) : null}
      </div>

      {experiment.variables.length > 0 ? (
        <div className="mech-card__section">
          <h3 className="mech-card__subtitle">{t('mech.experiment.variables')}</h3>
          <div className="mech-vars">
            {experiment.variables.map((variable) => {
              const value = params[variable.key];
              if (variable.kind === 'select') {
                return (
                  <label key={variable.key} className="mech-var">
                    <span className="field-label">{localized(variable.label, language)}</span>
                    <select
                      className="select"
                      value={String(value ?? variable.defaultValue)}
                      onChange={(event) => onParamChange(variable.key, event.target.value)}
                    >
                      {variable.options.map((option) => (
                        <option key={option.value} value={option.value}>
                          {localized(option.label, language)}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              }
              return (
                <label key={variable.key} className="mech-var">
                  <span className="field-label">
                    {localized(variable.label, language)} ({variable.unit})
                  </span>
                  <input
                    className="input num"
                    type="number"
                    min={variable.min}
                    max={variable.max}
                    step={variable.step}
                    value={typeof value === 'number' ? value : variable.defaultValue}
                    onChange={(event) => {
                      const parsed = Number(event.target.value);
                      if (!Number.isFinite(parsed)) {
                        return;
                      }
                      onParamChange(
                        variable.key,
                        Math.min(variable.max, Math.max(variable.min, parsed)),
                      );
                    }}
                  />
                </label>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="mech-card__section mech-checks" data-testid="mech-checks">
        {checks.map(({ check, result }) => {
          const hasMeasured = result.available;
          const errorText = hasMeasured
            ? Number.isFinite(result.errorPct)
              ? `${number(result.errorPct, { maximumFractionDigits: 2 })}%`
              : `${number(Math.abs(result.measured - result.analytic), { maximumFractionDigits: 3 })} ${check.toleranceUnit ?? check.unit}`
            : '—';
          const analogZero = hasMeasured && !Number.isFinite(result.errorPct);
          return (
            <div
              key={check.id}
              className={`mech-check${hasMeasured ? (result.passes ? ' mech-check--pass' : ' mech-check--fail') : ''}`}
            >
              <div className="mech-check__head">
                <span className="mech-check__label">{localized(check.label, language)}</span>
                {hasMeasured ? (
                  <span
                    className={`mech-pass-badge ${result.passes ? 'mech-pass-badge--pass' : 'mech-pass-badge--fail'}`}
                  >
                    {result.passes ? <IconCheck size={14} /> : <IconWarning size={14} />}
                    {result.passes ? t('mech.experiment.pass') : t('mech.experiment.fail')}
                  </span>
                ) : (
                  <span className="mech-pass-badge">
                    {measurements?.progressNote === 'measuring'
                      ? t('mech.measure.measuring')
                      : t('mech.experiment.waiting')}
                  </span>
                )}
              </div>
              <div className="mech-check__formula">{localized(check.formula, language)}</div>
              <div className="mech-check__values num">
                <span>
                  {t('mech.experiment.measured')}:{' '}
                  {hasMeasured
                    ? `${number(result.measured, { maximumFractionDigits: 3 })} ${check.unit}`
                    : '—'}
                </span>
                <span>
                  {t('mech.experiment.analytic')}:{' '}
                  {number(result.analytic, { maximumFractionDigits: 3 })} {check.unit}
                </span>
                <span>
                  {t('mech.experiment.error')}: {errorText}
                  {analogZero
                    ? ` (${t('mech.experiment.error')} ±${number(check.toleranceAbs ?? 0, { maximumFractionDigits: 3 })} ${check.toleranceUnit ?? check.unit})`
                    : check.tolerancePct !== undefined
                      ? ` (≤${number(check.tolerancePct, { maximumFractionDigits: 1 })}%)`
                      : check.toleranceAbs !== undefined
                        ? ` (±${number(check.toleranceAbs, { maximumFractionDigits: 3 })} ${check.toleranceUnit ?? check.unit})`
                        : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <p className="field-description">{t('mech.experiment.whyDiffer')}</p>

      <div className="mech-card__section">
        {hintOpen ? (
          <p className="mech-card__hint">
            <strong>{t('mech.experiment.hintBtn')}:</strong> {localized(experiment.hint, language)}
          </p>
        ) : null}
        {experiment.whatToNotice ? (
          <p className="mech-card__hint" data-testid="mech-what-to-notice">
            <strong>{t('mech.experiment.notice')}:</strong>{' '}
            {localized(experiment.whatToNotice, language)}
          </p>
        ) : null}
        <details className="mech-details">
          <summary>{t('mech.experiment.why')}</summary>
          <p>{localized(experiment.why, language)}</p>
        </details>
        <details className="mech-details">
          <summary>{t('mech.experiment.mistake')}</summary>
          <p>{localized(experiment.commonMistake, language)}</p>
        </details>
      </div>

      <div className="mech-card__footer">
        <button
          type="button"
          className="sim-chip-btn"
          onClick={() => setHintOpen((value) => !value)}
        >
          {t('mech.experiment.hintBtn')}
        </button>
        <button type="button" className="sim-chip-btn" onClick={onReset}>
          <IconRefresh size={14} /> {t('mech.experiment.reset')}
        </button>
      </div>
    </section>
  );
}

interface EnergyPanelProps {
  readonly energy: EnergyBreakdown;
  readonly shifted?: boolean;
  readonly selectedId: string | null;
  readonly selectedName: string | null;
  readonly colorBlindPalette: boolean;
  readonly onCollapse?: () => void;
}

function EnergyBarRow({
  label,
  value,
  scale,
  tone,
  unitNumber,
  colorBlind,
}: {
  readonly label: string;
  readonly value: number;
  readonly scale: number;
  readonly tone: 'ke' | 'pe' | 'total' | 'loss' | 'input';
  readonly unitNumber: string;
  readonly colorBlind: boolean;
}) {
  const pct = Math.min(100, Math.max(0, (Math.abs(value) / Math.max(scale, 1e-6)) * 100));
  return (
    <div className={`mech-energy-row mech-energy-row--${tone}`}>
      <div className="mech-energy-row__head">
        <span>{label}</span>
        <span className="num">{unitNumber}</span>
      </div>
      <div
        className={`mech-energy-bar${colorBlind ? ' mech-energy-bar--pattern' : ''}`}
        aria-hidden="true"
      >
        <span
          className={`mech-energy-bar__fill mech-energy-bar__fill--${tone}${value < 0 ? ' mech-energy-bar__fill--negative' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function EnergyPanel({
  energy,
  shifted = false,
  selectedId,
  selectedName,
  colorBlindPalette,
  onCollapse,
}: EnergyPanelProps) {
  const { t, number } = useI18n();
  const [driftOpen, setDriftOpen] = useState(false);
  const selected = selectedId ? energy.byId.get(selectedId) : undefined;
  const formatJ = (value: number) => `${number(value, { maximumFractionDigits: 2 })} J`;
  const system = energy.system;
  const selectedScale = selected
    ? Math.max(Math.abs(selected.ke), Math.abs(selected.peGrav), Math.abs(selected.total), 1e-6)
    : 1;
  const systemScale = Math.max(
    Math.abs(system.total),
    Math.abs(system.lost),
    Math.abs(system.input),
    1e-6,
  );
  const driftPct = system.driftRatio * 100;
  return (
    <section
      className={`mech-energy glass lab-panel-open${shifted ? ' mech-energy--shifted' : ''}`}
      data-testid="mech-energy"
      aria-label={t('mech.energy.title')}
    >
      <header className="mech-energy__header">
        <h2 className="sim-panel__title">{t('mech.energy.title')}</h2>
        <button
          type="button"
          className="mech-energy__collapse icon-btn"
          aria-label={t('common.close')}
          data-testid="mech-energy-collapse"
          onClick={onCollapse}
        >
          ×
        </button>
      </header>
      {selected ? (
        <div className="mech-energy__group">
          <h3 className="mech-energy__subtitle">
            {t('mech.energy.selected')}: {selectedName ?? selected.id}
          </h3>
          <EnergyBarRow
            label={t('mech.energy.ke')}
            value={selected.ke}
            scale={selectedScale}
            tone="ke"
            unitNumber={formatJ(selected.ke)}
            colorBlind={colorBlindPalette}
          />
          <EnergyBarRow
            label={t('mech.energy.pe')}
            value={selected.peGrav}
            scale={selectedScale}
            tone="pe"
            unitNumber={formatJ(selected.peGrav)}
            colorBlind={colorBlindPalette}
          />
          <EnergyBarRow
            label={t('mech.energy.total')}
            value={selected.total}
            scale={selectedScale}
            tone="total"
            unitNumber={formatJ(selected.total)}
            colorBlind={colorBlindPalette}
          />
        </div>
      ) : (
        <p className="field-description">{t('mech.energy.noSelection')}</p>
      )}
      <div className="mech-energy__group">
        <h3 className="mech-energy__subtitle">{t('mech.energy.system')}</h3>
        <EnergyBarRow
          label={t('mech.energy.total')}
          value={system.total}
          scale={systemScale}
          tone="total"
          unitNumber={formatJ(system.total)}
          colorBlind={colorBlindPalette}
        />
        {system.peSpring > 0.0001 ? (
          <EnergyBarRow
            label={t('mech.energy.spring')}
            value={system.peSpring}
            scale={Math.max(systemScale, system.peSpring)}
            tone="pe"
            unitNumber={formatJ(system.peSpring)}
            colorBlind={colorBlindPalette}
          />
        ) : null}
        <EnergyBarRow
          label={t('mech.energy.loss')}
          value={system.lost}
          scale={systemScale}
          tone="loss"
          unitNumber={formatJ(system.lost)}
          colorBlind={colorBlindPalette}
        />
        <div className="mech-energy__drift-row">
          <button
            type="button"
            className={`mech-drift-chip${system.driftAmber ? ' mech-drift-chip--amber' : ''}`}
            aria-expanded={driftOpen}
            onClick={() => setDriftOpen((value) => !value)}
          >
            {t('mech.energy.drift')}:{' '}
            <span className="num">{number(driftPct, { maximumFractionDigits: 2 })}%</span>
          </button>
          <span className="mech-energy__input num">
            {t('mech.energy.input')}: {formatJ(system.input)}
          </span>
        </div>
        {driftOpen ? <p className="mech-energy__explain">{t('mech.energy.driftExplain')}</p> : null}
      </div>
      <table className="mech-energy__table num" aria-label={t('mech.energy.table')}>
        <tbody>
          <tr>
            <th scope="row">{t('mech.energy.ke')}</th>
            <td>{formatJ(selected?.ke ?? system.ke)}</td>
          </tr>
          <tr>
            <th scope="row">{t('mech.energy.pe')}</th>
            <td>{formatJ(selected?.peGrav ?? system.peGrav)}</td>
          </tr>
          <tr>
            <th scope="row">{t('mech.energy.spring')}</th>
            <td>{formatJ(system.peSpring)}</td>
          </tr>
          <tr>
            <th scope="row">{t('mech.energy.system')}</th>
            <td>{formatJ(system.total)}</td>
          </tr>
          <tr>
            <th scope="row">{t('mech.energy.loss')}</th>
            <td>{formatJ(system.lost)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mech-energy__note">{t('mech.energy.visualNote')}</p>
    </section>
  );
}

interface MissionsDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly missions: readonly MissionDef[];
  readonly progress: Readonly<Record<string, MissionProgressEntry>>;
  readonly runtime: ReadonlyMap<
    string,
    { readonly completion: number; readonly heldSec: number; readonly holdRequiredSec: number }
  >;
  readonly onUnlockHint: (id: string) => void;
  readonly onExport: () => void;
  readonly onImportFile: (file: File | undefined) => void;
}

export function MissionsDialog({
  open,
  onClose,
  missions,
  progress,
  runtime,
  onUnlockHint,
  onExport,
  onImportFile,
}: MissionsDialogProps) {
  const { t, language, number } = useI18n();
  const labels = useDialogLabels();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const completed = missions.filter((mission) => progress[mission.id]?.completed).length;
  return (
    <Dialog
      open={open}
      title={`${t('mech.mission.title')} (${number(completed)}/${number(missions.length)})`}
      onClose={onClose}
      size="lg"
      closeLabel={labels.closeLabel}
      closeTooltip={labels.closeTooltip}
    >
      <p className="field-description">
        {completed === missions.length
          ? t('mech.mission.allDone')
          : t('mech.experiments.missionsCount', {
              done: number(completed),
              total: number(missions.length),
            })}
      </p>
      <div className="mech-mission-actions">
        <Button variant="secondary" onClick={onExport}>
          {t('mech.mission.export')}
        </Button>
        <Button variant="secondary" onClick={() => fileRef.current?.click()}>
          {t('mech.mission.import')}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={(event) => onImportFile(event.target.files?.[0])}
        />
      </div>
      <div className="mech-missions-list">
        {missions.map((mission) => {
          const entry = progress[mission.id] ?? {
            id: mission.id,
            completed: false,
            completedAt: null,
            attempts: 0,
            hintsUnlocked: 0,
          };
          const state = runtime.get(mission.id);
          const unlocked = entry.hintsUnlocked;
          return (
            <article
              key={mission.id}
              className={`mech-mission${entry.completed ? ' mech-mission--done' : ''}`}
              data-mission-id={mission.id}
            >
              <header className="mech-mission__head">
                <h3 className="mech-mission__title">{localized(mission.title, language)}</h3>
                {entry.completed ? (
                  <span className="mech-pass-badge mech-pass-badge--pass">
                    <IconCheck size={14} /> {t('mech.mission.completed')}
                  </span>
                ) : (
                  <span className="mech-pass-badge">
                    {t('mech.mission.attempts', { count: number(entry.attempts) })}
                  </span>
                )}
              </header>
              <p className="mech-mission__goal">{localized(mission.goal, language)}</p>
              {mission.holdSec ? (
                <div className="mech-mission__hold">
                  <span>
                    {t('mech.mission.hold', { seconds: number(mission.holdSec) })} ·{' '}
                    {t('mech.mission.progress', {
                      held: number(state?.heldSec ?? 0, { maximumFractionDigits: 1 }),
                      total: number(mission.holdSec),
                    })}
                  </span>
                  <div className="mech-energy-bar" aria-hidden="true">
                    <span
                      className="mech-energy-bar__fill mech-energy-bar__fill--total"
                      style={{ width: `${Math.round((state?.completion ?? 0) * 100)}%` }}
                    />
                  </div>
                </div>
              ) : null}
              <dl className="mech-mission__facts">
                <div>
                  <dt>{localized({ fa: 'قانون', en: 'Law' }, language)}</dt>
                  <dd>{localized(mission.law, language)}</dd>
                </div>
                <div>
                  <dt>{localized({ fa: 'در دنیای واقعی', en: 'In the real world' }, language)}</dt>
                  <dd>{localized(mission.realWorld, language)}</dd>
                </div>
              </dl>
              <div className="mech-mission__hints">
                {mission.hints.slice(0, unlocked).map((hint, index) => (
                  <p key={`${mission.id}-hint-${index}`} className="mech-mission__hint">
                    <strong>
                      {t('mech.experiment.hintBtn')} {number(index + 1)}:
                    </strong>{' '}
                    {localized(hint, language)}
                  </p>
                ))}
                {unlocked < 3 ? (
                  <div className="mech-mission__hint-actions">
                    <span className="field-description">
                      {t('mech.mission.hintsLocked', {
                        count: MECHANICS_CONFIG.missions.failureHintAttempts,
                      })}
                    </span>
                    <button
                      type="button"
                      className="sim-chip-btn"
                      onClick={() => onUnlockHint(mission.id)}
                    >
                      {t('mech.mission.hintUnlock')}
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
    </Dialog>
  );
}

interface ExperimentsOverviewProps {
  readonly experiments: readonly ExperimentDef[];
  readonly missionsDone: number;
  readonly missionsTotal: number;
  readonly variant: 'learn' | 'build';
  readonly onSelectExperiment: (id: string) => void;
  readonly onSelectTemplate: (id: 'tower' | 'chain' | 'pendulum-row') => void;
  readonly onStartSandbox: () => void;
  readonly onClose?: (() => void) | undefined;
}

export function ExperimentsOverview({
  experiments,
  missionsDone,
  missionsTotal,
  variant,
  onSelectExperiment,
  onSelectTemplate,
  onStartSandbox,
  onClose,
}: ExperimentsOverviewProps) {
  const { t, language, number } = useI18n();
  return (
    <section
      className={`mech-overview glass mech-overview--${variant}`}
      data-testid="mech-overview"
      aria-label={variant === 'learn' ? t('mech.experiments.title') : t('mech.build.title')}
    >
      <header className="mech-overview__header">
        <div>
          <h2 className="mech-overview__title">
            {variant === 'learn' ? t('mech.experiments.title') : t('mech.build.title')}
          </h2>
          <p className="mech-overview__subtitle">
            {variant === 'learn' ? t('mech.experiments.subtitle') : t('mech.build.subtitle')}
          </p>
        </div>
        <div className="mech-overview__actions">
          <span className="mech-pass-badge">
            {t('mech.experiments.missionsCount', {
              done: number(missionsDone),
              total: number(missionsTotal),
            })}
          </span>
          {variant === 'build' ? (
            <Button variant="primary" onClick={onStartSandbox}>
              {t('mech.mode.play')}
            </Button>
          ) : null}
          {onClose ? (
            <button type="button" className="sim-chip-btn" onClick={onClose}>
              ✕
            </button>
          ) : null}
        </div>
      </header>

      {variant === 'build' ? (
        <div className="mech-overview__section">
          <h3 className="mech-card__subtitle">{t('mech.build.chooseTemplate')}</h3>
          <div className="mech-template-grid">
            {(
              [
                ['tower', 'mech.template.tower'],
                ['chain', 'mech.template.chain'],
                ['pendulum-row', 'mech.template.pendulumRow'],
              ] as const
            ).map(([id, key]) => (
              <Tooltip key={id} content={t('mech.template.use')}>
                <button
                  type="button"
                  className="mech-template-btn"
                  onClick={() => onSelectTemplate(id)}
                >
                  <IconPlay size={16} />
                  <span>{t(key)}</span>
                </button>
              </Tooltip>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mech-overview__section">
        {variant === 'learn' ? (
          <h3 className="mech-card__subtitle">{t('mech.experiments.title')}</h3>
        ) : null}
        <ol className="mech-experiment-list">
          {experiments.map((experiment) => (
            <li key={experiment.id}>
              <button
                type="button"
                className="mech-experiment-item"
                data-experiment-id={experiment.id}
                onClick={() => onSelectExperiment(experiment.id)}
              >
                <span className="mech-experiment-item__index num">{number(experiment.order)}</span>
                <span className="mech-experiment-item__body">
                  <span className="mech-experiment-item__title">
                    {localized(experiment.title, language)}
                  </span>
                  <span className="mech-experiment-item__goal">
                    {localized(experiment.goal, language)}
                  </span>
                </span>
                <span className="mech-experiment-item__meta num">
                  {t('mech.experiments.stepsChecks', {
                    steps: number(experiment.steps.length),
                    checks: number(experiment.checks.length),
                  })}
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {variant === 'learn' ? (
        <div className="mech-overview__section">
          <h3 className="mech-card__subtitle">{t('mech.experiments.templates')}</h3>
          <div className="mech-template-grid">
            {(
              [
                ['tower', 'mech.template.tower'],
                ['chain', 'mech.template.chain'],
                ['pendulum-row', 'mech.template.pendulumRow'],
              ] as const
            ).map(([id, key]) => (
              <button
                key={id}
                type="button"
                className="mech-template-btn"
                onClick={() => onSelectTemplate(id)}
              >
                <IconPlay size={16} />
                <span>{t(key)}</span>
              </button>
            ))}
          </div>
          <Button variant="secondary" onClick={onStartSandbox}>
            {t('mech.mode.play')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export const MATERIAL_OPTIONS = Object.keys(MATERIAL_PRESETS);
