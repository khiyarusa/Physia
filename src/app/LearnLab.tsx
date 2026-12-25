import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MISSIONS_CONFIG } from '../config/missions';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { useI18n } from '../i18n';
import {
  MISSION_CATALOG,
  getMission,
  missionCount,
  missionCountsByLab,
  missionsForPath,
} from '../missions/catalog';
import { MissionRunner } from '../missions/engine';
import {
  pathForMission,
  pathProgress,
  recommendedNext,
  validateMissionGraph,
} from '../missions/graph';
import { mapElectricity, mapRq, mapThermo, mapWaves } from '../missions/lab-mappers';
import { validateSession } from '../missions/progress';
import { SimulationEngine } from '../sim/engine';
import { useMissionProgressStore } from '../state/mission-progress';
import { useSettingsStore } from '../state/settings';
import { useToastStore } from '../state/toasts';
import { MissionCompletionCard, MissionGoalCard, MissionPredictCard } from './MissionOverlay';
import { readScreenshotParams } from './screenshot-mode';
import type { MissionDef, MissionSnapshot } from '../missions/types';
import type { SceneDocument } from '../sim/ir';

function text(value: { readonly en: string; readonly fa: string }, locale: 'en' | 'fa'): string {
  return locale === 'fa' ? value.fa : value.en;
}

function missionSnapshotForLab(mission: MissionDef, doc: SceneDocument): MissionSnapshot | null {
  const engine = new SimulationEngine(doc);
  engine.stepOnce();
  if (mission.lab === 'electricity') {
    const d = engine.electricityDiagnostics();
    return d ? mapElectricity(doc, d, { simTime: engine.getStateBuffers().simTime }) : null;
  }
  if (mission.lab === 'rq') {
    const d = engine.rqDiagnostics();
    return d ? mapRq(doc, d, { simTime: engine.getStateBuffers().simTime }) : null;
  }
  if (mission.lab === 'thermo') {
    const d = engine.thermoDiagnostics();
    return d ? mapThermo(doc, d, { simTime: engine.getStateBuffers().simTime }) : null;
  }
  if (mission.lab === 'waves') {
    const d = engine.waveDiagnostics();
    return d ? mapWaves(doc, d, { simTime: engine.getStateBuffers().simTime }) : null;
  }
  return null;
}

function Stars({ stars }: { readonly stars: number }) {
  return (
    <span className="mission-stars mission-stars--small" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <span key={n} className={`mission-star${stars >= n ? ' mission-star--on' : ''}`}>
          ★
        </span>
      ))}
    </span>
  );
}

export function LearnLab() {
  const { t, language, number } = useI18n();
  const locale = language === 'fa' ? 'fa' : 'en';
  const labels = useDialogLabels();
  const settings = useSettingsStore((s) => s.settings);
  const reducedMotion = settings.reducedMotion;
  const pushToast = useToastStore((s) => s.pushToast);
  const hydrated = useMissionProgressStore((s) => s.hydrated);
  const progress = useMissionProgressStore((s) => s.progress);
  const hydrate = useMissionProgressStore((s) => s.hydrate);
  const exportJson = useMissionProgressStore((s) => s.exportJson);
  const importJson = useMissionProgressStore((s) => s.importJson);
  const resetAll = useMissionProgressStore((s) => s.resetAll);
  const screenshot = useMemo(() => readScreenshotParams(window.location.search), []);
  const [pathId, setPathId] = useState<string | null>(null);
  const [previewMission, setPreviewMission] = useState<MissionDef | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetInput, setResetInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!hydrated) hydrate();
  }, [hydrated, hydrate]);

  const graphCheck = useMemo(() => validateMissionGraph(MISSION_CATALOG), []);
  const labCounts = useMemo(() => missionCountsByLab(), []);

  const previewScreenshotScene = screenshot.active ? screenshot.scene : null;
  const isMissionPreview = Boolean(previewScreenshotScene?.startsWith('mission-'));
  const isLearnScreenshot = Boolean(previewScreenshotScene?.startsWith('learn-'));

  const startMission = useCallback((mission: MissionDef) => {
    const params = new URLSearchParams();
    params.set('lab', mission.lab);
    params.set('mission', mission.id);
    window.location.href = `${window.location.pathname}?${params.toString()}#/play`;
  }, []);

  const resumeSession = progress.session;
  const canResume =
    Boolean(resumeSession) &&
    Boolean(getMission(resumeSession?.missionId ?? '')) &&
    validateSession(resumeSession).ok;

  const handleExport = useCallback(() => {
    try {
      const blob = new Blob([exportJson()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'physia-progress.json';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 500);
      pushToast('learn.exportDone');
    } catch {
      // ignore
    }
  }, [exportJson, pushToast]);

  const handleImportFile = useCallback(
    async (file: File) => {
      try {
        const content = await file.text();
        const res = importJson(content);
        if (!res.ok) setImportError(t('learn.importFailed'));
        else setImportError(null);
      } catch {
        setImportError(t('learn.importFailed'));
      }
    },
    [importJson, t],
  );

  if (isMissionPreview) {
    return (
      <MissionPreview
        scene={previewScreenshotScene ?? 'mission-goal'}
        locale={locale}
        reducedMotion={reducedMotion}
      />
    );
  }

  if (isLearnScreenshot) {
    const previewProgress = language === 'fa' ? 'preview' : 'preview';
    void previewProgress;
    return (
      <main className="learn-stage" data-testid="learn-stage" data-mode={previewScreenshotScene}>
        <LearnHeader t={t} number={number} />
        {previewScreenshotScene === 'learn-map' ? (
          <PathMapView
            pathId="school"
            missions={missionsForPath('school')}
            progressOverride={{
              'elec-01-first-light': { stars: 3 },
              'mech-01-first-push': { stars: 2 },
              'fluid-01-float-sink': { stars: 1 },
            }}
            locale={locale}
            t={t}
            number={number}
            onBack={() => undefined}
            onSelect={() => undefined}
          />
        ) : (
          <PathsHome
            t={t}
            number={number}
            progressOverride={{
              'elec-01-first-light': { stars: 3 },
              'mech-01-first-push': { stars: 2 },
              'rq-01-light-clock': { stars: 3 },
            }}
            onOpenPath={() => undefined}
            locale={locale}
          />
        )}
      </main>
    );
  }

  const path = pathId ? (MISSIONS_CONFIG.paths.find((p) => p.id === pathId) ?? null) : null;

  return (
    <main className="learn-stage" data-testid="learn-stage" data-mode={path ? 'map' : 'paths'}>
      <LearnHeader t={t} number={number} />
      {path ? (
        <PathMapView
          pathId={path.id}
          missions={missionsForPath(path.id)}
          progress={progress.missions}
          locale={locale}
          t={t}
          number={number}
          onBack={() => {
            setPathId(null);
            setPreviewMission(null);
          }}
          onSelect={(m) => setPreviewMission(m)}
        />
      ) : (
        <PathsHome
          t={t}
          number={number}
          progress={progress.missions}
          onOpenPath={(id) => setPathId(id)}
          locale={locale}
        />
      )}

      {!path ? (
        <>
          {canResume && resumeSession ? (
            <section className="learn-resume glass" data-testid="learn-resume-card">
              <div>
                <h2 className="sim-panel__title">{t('learn.resumeTitle')}</h2>
                <p className="field-description">
                  {t('learn.resumeText', {
                    mission: text(getMission(resumeSession.missionId)!.title, locale),
                    step: number(
                      Math.min(
                        getMission(resumeSession.missionId)!.steps.length,
                        resumeSession.stepIndex + 1,
                      ),
                    ),
                  })}
                </p>
              </div>
              <Button
                variant="primary"
                data-testid="learn-resume-button"
                onClick={() => {
                  const m = getMission(resumeSession.missionId);
                  if (m) startMission(m);
                }}
              >
                {t('learn.resumeButton')}
              </Button>
            </section>
          ) : null}

          <section className="learn-tools glass" data-testid="learn-progress-tools">
            <header className="grav-card__head">
              <h2 className="sim-panel__title">{t('learn.progressTools')}</h2>
              <span className="grav-muted num">
                {t('learn.completedMissions')}:{' '}
                {number(Object.values(progress.missions).filter((e) => e.stars > 0).length)} /{' '}
                {number(missionCount())}
              </span>
            </header>
            <div className="grav-card__actions">
              <Button variant="secondary" data-testid="learn-export" onClick={handleExport}>
                {t('learn.export')}
              </Button>
              <Button
                variant="secondary"
                data-testid="learn-import"
                onClick={() => fileRef.current?.click()}
              >
                {t('learn.import')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                data-testid="learn-import-file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleImportFile(file);
                  event.target.value = '';
                }}
              />
              <Button
                variant="ghost"
                data-testid="learn-reset-open"
                onClick={() => {
                  setResetInput('');
                  setResetOpen(true);
                }}
              >
                {t('learn.reset.action')}
              </Button>
            </div>
            {importError ? (
              <p className="grav-card__err" role="alert" data-testid="learn-import-error">
                {importError}
              </p>
            ) : null}
          </section>

          <SurprisesSection t={t} locale={locale} progress={progress.missions} number={number} />
          <p className="field-description learn-counts" data-testid="learn-mission-counts">
            {t('learn.missionsCount', { count: number(missionCount()) })}
            {' · '}
            {Object.entries(labCounts)
              .map(([lab, c]) => `${lab} ${number(c)}`)
              .join(' · ')}
          </p>
        </>
      ) : null}

      <Dialog
        open={Boolean(previewMission)}
        title={previewMission ? text(previewMission.title, locale) : ''}
        onClose={() => setPreviewMission(null)}
        size="md"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        {previewMission ? (
          <div data-testid="mission-preview-dialog">
            <p className="field-description" data-testid="mission-preview-hook">
              {text(previewMission.hook, locale)}
            </p>
            <p className="field-description">
              <strong>{t('learn.difficulty', { level: number(previewMission.difficulty) })}</strong>
              {' · '}
              {t('learn.estimated', { minutes: number(previewMission.estimatedMinutes) })}
            </p>
            <p className="field-description">
              {previewMission.prerequisites.length === 0
                ? t('learn.noPrereq')
                : t('learn.prereq', {
                    names: previewMission.prerequisites
                      .map((id) => {
                        const m = getMission(id);
                        return m ? text(m.title, locale) : id;
                      })
                      .join(locale === 'fa' ? '، ' : ', '),
                  })}
            </p>
            <p className="field-description">
              <strong>{t('learn.lawLabel')}:</strong> {text(previewMission.law, locale)}
            </p>
            <div className="mission-goal__actions">
              <Button
                variant="primary"
                data-testid="mission-preview-start"
                onClick={() => {
                  const m = previewMission;
                  setPreviewMission(null);
                  startMission(m);
                }}
              >
                {previewMission.prerequisites.some(
                  (id) => (progress.missions[id]?.stars ?? 0) === 0,
                )
                  ? t('learn.startAnyway')
                  : t('learn.startMission')}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={resetOpen}
        title={t('learn.reset.title')}
        onClose={() => setResetOpen(false)}
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description" data-testid="learn-reset-confirm-text">
          {t('learn.reset.confirm')}
        </p>
        <label className="field-label" htmlFor="learn-reset-input">
          {t('learn.reset.placeholder', { word: t('learn.reset.word') })}
        </label>
        <input
          id="learn-reset-input"
          className="input"
          data-testid="learn-reset-input"
          value={resetInput}
          onChange={(event) => setResetInput(event.target.value)}
          autoComplete="off"
        />
        <div className="mission-goal__actions">
          <Button
            variant="primary"
            data-testid="learn-reset-confirm"
            disabled={resetInput !== t('learn.reset.word')}
            onClick={() => {
              resetAll();
              setResetOpen(false);
              pushToast('learn.reset.done');
            }}
          >
            {t('learn.reset.go')}
          </Button>
          <Button variant="ghost" onClick={() => setResetOpen(false)}>
            {t('learn.cancel')}
          </Button>
        </div>
      </Dialog>
      <span className="sr-only" data-testid="learn-graph-ok">
        {graphCheck.ok ? 'true' : 'false'}
      </span>
    </main>
  );
}

function LearnHeader({
  t,
  number,
}: {
  readonly t: ReturnType<typeof useI18n>['t'];
  readonly number: ReturnType<typeof useI18n>['number'];
}) {
  return (
    <header className="learn-header">
      <div>
        <h1 className="learn-title" data-testid="learn-title">
          {t('learn.title')}
        </h1>
        <p className="learn-subtitle">{t('learn.subtitle')}</p>
      </div>
      <div className="learn-header__stat glass" data-testid="learn-catalog-count">
        <span className="num">{number(missionCount())}</span>
        <small>{t('learn.missionsCount', { count: number(missionCount()) })}</small>
      </div>
    </header>
  );
}

type ProgressLike = Readonly<Record<string, { readonly stars: number }>>;

function PathsHome(props: {
  readonly t: ReturnType<typeof useI18n>['t'];
  readonly number: ReturnType<typeof useI18n>['number'];
  readonly progress?: ProgressLike;
  readonly progressOverride?: ProgressLike;
  readonly onOpenPath: (id: string) => void;
  readonly locale: 'en' | 'fa';
}) {
  const progress = props.progressOverride ?? props.progress ?? {};
  return (
    <section
      className="learn-paths"
      data-testid="learn-paths"
      aria-label={props.t('learn.backToPaths')}
    >
      {MISSIONS_CONFIG.paths.map((path, index) => {
        const state = pathProgress(path, progress);
        const pct = state.total > 0 ? state.completed / state.total : 0;
        return (
          <article
            key={path.id}
            className="learn-path-card glass"
            data-testid={`learn-path-${path.id}`}
          >
            <span className="learn-path-card__index num">{props.number(index + 1)}</span>
            <h2 className="learn-path-card__title">{props.t(path.titleKey as never)}</h2>
            <p className="learn-path-card__desc">{props.t(path.descKey as never)}</p>
            <div
              className="learn-progress-ring"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={state.total}
              aria-valuenow={state.completed}
              aria-label={props.t('learn.pathProgress', {
                done: props.number(state.completed),
                total: props.number(state.total),
              })}
            >
              <div
                className="learn-progress-ring__bar"
                style={{ inlineSize: `${Math.round(pct * 100)}%` }}
              />
            </div>
            <p className="field-description num">
              {props.t('learn.pathProgress', {
                done: props.number(state.completed),
                total: props.number(state.total),
              })}
            </p>
            <div className="grav-card__actions">
              <Button
                variant="primary"
                data-testid={`learn-open-path-${path.id}`}
                onClick={() => props.onOpenPath(path.id)}
              >
                {props.t('learn.openPath')}
              </Button>
            </div>
          </article>
        );
      })}
    </section>
  );
}

function PathMapView(props: {
  readonly pathId: string;
  readonly missions: readonly MissionDef[];
  readonly progress?: ProgressLike;
  readonly progressOverride?: ProgressLike;
  readonly locale: 'en' | 'fa';
  readonly t: ReturnType<typeof useI18n>['t'];
  readonly number: ReturnType<typeof useI18n>['number'];
  readonly onBack: () => void;
  readonly onSelect: (mission: MissionDef) => void;
}) {
  const progress = props.progressOverride ?? props.progress ?? {};
  const path = MISSIONS_CONFIG.paths.find((p) => p.id === props.pathId);
  const state = pathProgress(
    path ?? { id: props.pathId, titleKey: '', descKey: '', missions: [] },
    progress,
  );
  const currentId = state.nextMissionId;
  return (
    <section className="learn-map" data-testid="learn-map" aria-label={props.t('learn.pathMap')}>
      <header className="learn-map__head">
        <button
          type="button"
          className="sim-chip-btn"
          data-testid="learn-back-paths"
          onClick={props.onBack}
        >
          ← {props.t('learn.backToPaths')}
        </button>
        <div>
          <h2 className="learn-map__title">
            {props.t((path?.titleKey ?? 'learn.path.school') as never)}
          </h2>
          <p className="field-description">{props.t((path?.descKey ?? '') as never)}</p>
        </div>
        <span className="grav-muted num">
          {props.t('learn.pathProgress', {
            done: props.number(state.completed),
            total: props.number(state.total),
          })}
        </span>
      </header>
      <p className="field-description learn-map__hint">{props.t('learn.pathMapHint')}</p>
      <ol className="learn-map__list">
        {props.missions.map((mission, index) => {
          const prereqMet = mission.prerequisites.every((pre) => (progress[pre]?.stars ?? 0) > 0);
          const stars = progress[mission.id]?.stars ?? 0;
          const done = stars > 0;
          const isCurrent = mission.id === currentId;
          const status = done
            ? props.t('learn.statusDone')
            : isCurrent
              ? props.t('learn.statusCurrent')
              : prereqMet
                ? props.t('learn.statusNext')
                : props.t('learn.statusLocked');
          return (
            <li
              key={mission.id}
              className={`learn-node-wrap${index % 2 === 0 ? ' learn-node-wrap--a' : ' learn-node-wrap--b'}`}
            >
              <button
                type="button"
                className={`learn-node glass${done ? ' learn-node--done' : ''}${isCurrent ? ' learn-node--current' : ''}${!prereqMet && !done ? ' learn-node--locked' : ''}`}
                data-testid={`learn-mission-${mission.id}`}
                data-status={done ? 'done' : isCurrent ? 'current' : prereqMet ? 'next' : 'locked'}
                onClick={() => props.onSelect(mission)}
              >
                <span className="learn-node__num num">{props.number(index + 1)}</span>
                <span className="learn-node__body">
                  <strong className="learn-node__title">{text(mission.title, props.locale)}</strong>
                  <span className="learn-node__meta">
                    {props.t('learn.difficulty', { level: props.number(mission.difficulty) })}
                    {' · '}
                    {props.t('learn.estimated', {
                      minutes: props.number(mission.estimatedMinutes),
                    })}
                    {' · '}
                    {status}
                  </span>
                  {!prereqMet && !done ? (
                    <span className="learn-node__hint">{props.t('learn.lockedHint')}</span>
                  ) : null}
                </span>
                <span className="learn-node__stars">
                  <Stars stars={stars} />
                  <span className="learn-node__lab">{mission.lab}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function SurprisesSection(props: {
  readonly t: ReturnType<typeof useI18n>['t'];
  readonly locale: 'en' | 'fa';
  readonly progress: Readonly<
    Record<
      string,
      {
        readonly predictions: Readonly<
          Record<string, { readonly choice: string; readonly correct: boolean }>
        >;
      }
    >
  >;
  readonly number: ReturnType<typeof useI18n>['number'];
}) {
  const rows: { mission: MissionDef; question: string; chosen: string; explanation: string }[] = [];
  for (const mission of MISSION_CATALOG) {
    const entry = props.progress[mission.id];
    if (!entry) continue;
    for (const [qid, record] of Object.entries(entry.predictions)) {
      if (record.correct) continue;
      const q = mission.predict.find((p) => p.id === qid);
      if (!q) continue;
      const chosenOpt = q.options.find((o) => o.id === record.choice);
      rows.push({
        mission,
        question: text(q.question, props.locale),
        chosen: chosenOpt ? text(chosenOpt.text, props.locale) : record.choice,
        explanation: text(q.explanation, props.locale),
      });
    }
  }
  return (
    <section className="learn-surprises glass" data-testid="learn-surprises">
      <h2 className="sim-panel__title">{props.t('learn.surprises')}</h2>
      {rows.length === 0 ? (
        <p className="field-description">{props.t('learn.noSurprises')}</p>
      ) : (
        <ul>
          {rows.map((r, i) => (
            <li key={i}>
              <strong>{text(r.mission.title, props.locale)}</strong> — {r.question}
              <div className="field-description">
                «{r.chosen}» — {r.explanation}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MissionPreview(props: {
  readonly scene: string;
  readonly locale: 'en' | 'fa';
  readonly reducedMotion: boolean;
}) {
  const { t, number } = useI18n();
  const mission = getMission('elec-01-first-light') ?? MISSION_CATALOG[0] ?? null;
  const preview = useMemo(() => {
    if (!mission) return null;
    const doc = JSON.parse(JSON.stringify(mission.setup)) as SceneDocument;
    const snapshot = missionSnapshotForLab(mission, doc);
    return { doc, snapshot };
  }, [mission]);
  const runner = useMemo(() => {
    if (!mission) return null;
    const r = new MissionRunner(mission);
    r.resetAttempt();
    return r;
  }, [mission]);
  if (!mission || !runner || !preview) {
    return (
      <main className="learn-stage" data-testid="learn-stage">
        <p>{t('learn.screenshot.previewNote')}</p>
      </main>
    );
  }
  const step = mission.steps[0]!;
  const question = mission.predict[0] ?? null;
  return (
    <main className="learn-stage learn-stage--preview" data-testid="learn-stage">
      <header className="learn-header">
        <div>
          <h1 className="learn-title">{text(mission.title, props.locale)}</h1>
          <p className="learn-subtitle">{t('learn.screenshot.previewNote')}</p>
        </div>
        <span className="grav-chip num">{number(missionCount())}</span>
      </header>
      <div className="learn-preview-stage" data-testid="mission-preview-stage">
        {props.scene === 'mission-goal' ? (
          <MissionGoalCard
            mission={mission}
            step={step}
            stepIndex={0}
            stepsDone={0}
            snapshot={preview.snapshot}
            hintCount={0}
            onHint={() => undefined}
            onShowSolution={() => undefined}
            onToggleCollapse={() => undefined}
          />
        ) : null}
        {props.scene === 'mission-predict' && question ? (
          <MissionPredictCard
            question={question}
            locale={props.locale}
            onAnswer={() => undefined}
            outcome={null}
            onContinue={() => undefined}
          />
        ) : null}
        {props.scene === 'mission-complete' ? (
          <MissionCompletionCard
            mission={mission}
            stars={3}
            locale={props.locale}
            reducedMotion={props.reducedMotion}
            nextMissionId={recommendedNext(mission.id, 'school', MISSION_CATALOG, {
              'elec-01-first-light': { stars: 3 },
            })}
            onNext={() => undefined}
            onBackToLearn={() => undefined}
            onReplay={() => undefined}
          />
        ) : null}
      </div>
      <div className="sr-only" data-testid="mission-preview-ready">
        true
      </div>
    </main>
  );
}

void pathForMission;
