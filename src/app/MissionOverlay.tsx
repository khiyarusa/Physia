import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { readScreenshotParams } from '../app/screenshot-mode';
import { MISSIONS_CONFIG } from '../config/missions';
import { Button, Dialog, useDialogLabels } from '../design/components';
import { useI18n } from '../i18n';
import { getMission } from '../missions/catalog';
import { MissionRunner, type MissionRunnerEvents } from '../missions/engine';
import { recommendedNext, pathForMission } from '../missions/graph';
import { fnvHash, makeSessionSave, validateSession } from '../missions/progress';
import { acquireAttractBlock } from '../state/activity';
import {
  getMissionAdapter,
  setMissionInputLocked,
  useMissionLiveStore,
  forcePublishMissionSnapshot,
} from '../state/mission-live';
import { useMissionProgressStore } from '../state/mission-progress';
import { useSettingsStore } from '../state/settings';
import type { MissionLabId } from '../config/missions';
import type { MissionDef, MissionSnapshot, MissionStep, PredictQuestion } from '../missions/types';

function text(value: { readonly en: string; readonly fa: string }, locale: 'en' | 'fa'): string {
  return locale === 'fa' ? value.fa : value.en;
}

function watchValueText(
  watch: NonNullable<MissionStep['watch']>,
  snapshot: MissionSnapshot | null,
): string {
  if (!snapshot) return '—';
  const v = snapshot.quantities[watch.quantity];
  if (v === undefined || !Number.isFinite(v)) return '—';
  const fmt =
    Math.abs(v) >= 100 ? v.toFixed(1) : Math.abs(v) >= 1 ? v.toFixed(2) : v.toPrecision(3);
  return `${fmt}${watch.unit ? ` ${watch.unit}` : ''}`;
}

export function MissionGoalCard(props: {
  readonly mission: MissionDef;
  readonly step: MissionStep;
  readonly stepIndex: number;
  readonly snapshot: MissionSnapshot | null;
  readonly stepsDone: number;
  readonly hintCount: number;
  readonly onHint: () => void;
  readonly onShowSolution: () => void;
  readonly onToggleCollapse: () => void;
  readonly collapsed?: boolean;
}) {
  const { t, language, number } = useI18n();
  const locale = language === 'fa' ? 'fa' : 'en';
  const { mission, step } = props;
  const watch = step.watch;
  const missing =
    watch && props.snapshot && props.snapshot.quantities[watch.quantity] === undefined;
  return (
    <section
      className="mission-goal glass"
      data-testid="mission-goal-card"
      aria-live="polite"
      aria-label={text(mission.title, locale)}
    >
      <header className="mission-goal__head">
        <div>
          <span className="mission-goal__eyebrow">{text(mission.title, locale)}</span>
          <div className="mission-goal__steps" aria-label={t('learn.steps.label')}>
            {mission.steps.map((s, i) => (
              <span
                key={s.id}
                className={`mission-step-dot${i < props.stepIndex ? ' mission-step-dot--done' : ''}${i === props.stepIndex ? ' mission-step-dot--current' : ''}`}
                data-testid={`mission-step-dot-${i}`}
              >
                {number(i + 1)}
              </span>
            ))}
            <span className="mission-goal__count num">
              {t('learn.stepProgress', {
                step: number(Math.min(mission.steps.length, props.stepIndex + 1)),
                total: number(mission.steps.length),
              })}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="sim-chip-btn"
          data-testid="mission-collapse"
          aria-expanded={!props.collapsed}
          onClick={props.onToggleCollapse}
        >
          {props.collapsed ? t('learn.expand') : t('learn.collapse')}
        </button>
      </header>
      {props.collapsed ? (
        <p className="mission-goal__compact" data-testid="mission-goal-compact">
          {text(step.goalText, locale)}
        </p>
      ) : (
        <>
          <p className="mission-goal__goal" data-testid="mission-goal-text">
            {text(step.goalText, locale)}
          </p>
          {watch ? (
            <div className="mission-progress-row">
              <span className="mission-progress-label">
                {missing
                  ? text(step.missingText ?? step.goalText, locale)
                  : t('learn.progressNow', { value: watchValueText(watch, props.snapshot) })}
              </span>
              <span className="mission-progress-target num">
                {t('learn.progressTarget', {
                  op: watch.op,
                  target: `${watch.target}${watch.unit ? ` ${watch.unit}` : ''}`,
                })}
              </span>
            </div>
          ) : null}
          <div className="mission-goal__actions">
            <button
              type="button"
              className="grav-primary-btn"
              data-testid="mission-hint-button"
              onClick={props.onHint}
              disabled={props.hintCount >= 3}
            >
              {props.hintCount >= 3 ? t('learn.hintDone') : t('learn.hintButton')}
              {props.hintCount > 0 && props.hintCount < 3 ? ` (${number(props.hintCount)}/3)` : ''}
            </button>
            <button
              type="button"
              className="sim-chip-btn"
              data-testid="mission-show-solution"
              onClick={props.onShowSolution}
            >
              {t('learn.showSolution')}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function MissionPredictCard(props: {
  readonly question: PredictQuestion;
  readonly locale: 'en' | 'fa';
  readonly onAnswer: (choiceId: string) => void;
  readonly outcome: {
    readonly correct: boolean;
    readonly feedback: { readonly en: string; readonly fa: string };
    readonly explanation: { readonly en: string; readonly fa: string };
  } | null;
  readonly onContinue: () => void;
}) {
  const { t } = useI18n();
  const firstRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!props.outcome) firstRef.current?.focus();
  }, [props.outcome]);
  return (
    <div className="mission-modal-backdrop" role="presentation" data-testid="mission-predict-modal">
      <div
        className="mission-modal glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mission-predict-title"
        data-testid="mission-predict-card"
        onKeyDown={(event: ReactKeyboardEvent<HTMLDivElement>) => {
          if (event.key === 'Escape') event.preventDefault();
        }}
      >
        <h2 id="mission-predict-title" className="mission-modal__title">
          {t('learn.predict.title')}
        </h2>
        <p className="mission-modal__question" data-testid="mission-predict-question">
          {text(props.question.question, props.locale)}
        </p>
        {!props.outcome ? (
          <>
            <p className="field-description">{t('learn.predict.lockNote')}</p>
            <div className="mission-predict-options" role="group">
              {props.question.options.map((opt, i) => (
                <button
                  key={opt.id}
                  ref={i === 0 ? firstRef : null}
                  type="button"
                  className="mission-option-btn"
                  data-testid={`mission-predict-option-${opt.id}`}
                  onClick={() => props.onAnswer(opt.id)}
                >
                  {text(opt.text, props.locale)}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <p
              className={`mission-predict-result ${props.outcome.correct ? 'mission-predict-result--correct' : ''}`}
              role="status"
              data-testid="mission-predict-result"
              data-correct={props.outcome.correct ? 'true' : 'false'}
            >
              {props.outcome.correct ? t('learn.predict.correct') : t('learn.predict.curious')}
            </p>
            {text(props.outcome.feedback, props.locale) ? (
              <p className="field-description" data-testid="mission-predict-feedback">
                {text(props.outcome.feedback, props.locale)}
              </p>
            ) : null}
            <p className="field-description" data-testid="mission-predict-explanation">
              {text(props.outcome.explanation, props.locale)}
            </p>
            <div className="mission-goal__actions">
              <Button
                variant="primary"
                data-testid="mission-predict-continue"
                onClick={props.onContinue}
              >
                {t('learn.predict.continue')}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function MissionCompletionCard(props: {
  readonly mission: MissionDef;
  readonly stars: 0 | 1 | 2 | 3;
  readonly locale: 'en' | 'fa';
  readonly reducedMotion: boolean;
  readonly nextMissionId: string | null;
  readonly onNext: () => void;
  readonly onBackToLearn: () => void;
  readonly onReplay: () => void;
}) {
  const { t, number } = useI18n();
  const lastStep = props.mission.steps[props.mission.steps.length - 1];
  return (
    <div
      className="mission-modal-backdrop"
      role="presentation"
      data-testid="mission-complete-modal"
    >
      <div
        className="mission-modal glass mission-complete"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mission-complete-title"
        data-testid="mission-complete-card"
      >
        {!props.reducedMotion ? (
          <div className="mission-confetti" aria-hidden="true">
            {Array.from({ length: 14 }, (_, i) => (
              <span key={i} style={{ ['--i' as string]: i }} />
            ))}
          </div>
        ) : null}
        <h2 id="mission-complete-title" className="mission-modal__title">
          {t('learn.complete.title')}
        </h2>
        <p className="mission-complete__mission">{text(props.mission.title, props.locale)}</p>
        <div
          className="mission-stars"
          data-testid="mission-complete-stars"
          aria-label={t('learn.starsLabel', { stars: number(props.stars) })}
        >
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={`mission-star${props.stars >= n ? ' mission-star--on' : ''}`}
              data-testid={`mission-star-${n}`}
            >
              ★
            </span>
          ))}
        </div>
        <p className="mission-complete__stars-text" data-testid="mission-complete-stars-text">
          {t(`learn.stars.${props.stars}` as Parameters<typeof t>[0])}
        </p>
        <p className="field-description" data-testid="mission-complete-learned">
          {text(lastStep?.onComplete ?? props.mission.law, props.locale)}
        </p>
        <p className="field-description">
          <strong>{t('learn.lawLabel')}:</strong> {text(props.mission.law, props.locale)}
        </p>
        <div className="mission-goal__actions">
          {props.nextMissionId ? (
            <Button variant="primary" data-testid="mission-complete-next" onClick={props.onNext}>
              {t('learn.nextMission')}
            </Button>
          ) : null}
          <Button
            variant="secondary"
            data-testid="mission-complete-paths"
            onClick={props.onBackToLearn}
          >
            {t('learn.backToPaths')}
          </Button>
          <Button variant="ghost" data-testid="mission-complete-replay" onClick={props.onReplay}>
            {t('learn.replay')}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function MissionOverlay({ lab }: { readonly lab: MissionLabId }) {
  const { t, language, number } = useI18n();
  const locale = language === 'fa' ? 'fa' : 'en';
  const labels = useDialogLabels();
  const settings = useSettingsStore((s) => s.settings);
  const reducedMotion = settings.reducedMotion;
  const live = useMissionLiveStore((s) => s.snapshot);
  const tick = useMissionLiveStore((s) => s.tick);
  const sceneDoc = useMissionLiveStore((s) => s.sceneDoc);
  const hydrated = useMissionProgressStore((s) => s.hydrated);
  const hydrate = useMissionProgressStore((s) => s.hydrate);
  const progress = useMissionProgressStore((s) => s.progress);
  const saveMissionEntry = useMissionProgressStore((s) => s.saveMissionEntry);
  const saveSessionStore = useMissionProgressStore((s) => s.saveSession);
  const setPathCurrent = useMissionProgressStore((s) => s.setPathCurrent);
  const screenshot = useMemo(() => readScreenshotParams(window.location.search), []);
  const [missionId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('mission');
  });
  const mission = missionId ? getMission(missionId) : null;
  const active = Boolean(mission && mission.lab === lab);

  useEffect(() => {
    if (!active) return;
    return acquireAttractBlock('mission');
  }, [active]);
  const screenshotPreview = screenshot.active && (screenshot.scene ?? '').startsWith('mission-');

  useEffect(() => {
    if (!hydrated) hydrate();
  }, [hydrated, hydrate]);

  const runnerRef = useRef<MissionRunner | null>(null);
  if (active && mission && !runnerRef.current) {
    runnerRef.current = new MissionRunner(mission, progress.missions[mission.id]);
  }
  if (!active && runnerRef.current) runnerRef.current = null;

  const [stepIdx, setStepIdx] = useState(0);
  const [hintsTotal, setHintsTotal] = useState(0);
  const [hintLevel, setHintLevel] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [predictOpenId, setPredictOpenId] = useState<string | null>(null);
  const [bannerQueue, setBannerQueue] = useState<readonly string[]>([]);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [savedSceneForSolution, setSavedSceneForSolution] = useState<unknown>(null);
  const [stuckOffer, setStuckOffer] = useState(false);
  const modifiedRef = useRef(false);
  const resetCountRef = useRef(0);
  const offeredStepRef = useRef<string | null>(null);
  const lastProgressAtRef = useRef(Date.now());
  const initializedRef = useRef<string | null>(null);
  const lastSessionSaveRef = useRef(0);
  const completedSavedRef = useRef(false);

  const writeSessionNow = useCallback(() => {
    const runnerNow = runnerRef.current;
    if (!runnerNow || !mission || runnerNow.isDone) return;
    const doc = useMissionLiveStore.getState().sceneDoc;
    if (!doc) return;
    saveSessionStore(
      makeSessionSave(
        mission.id,
        runnerNow.index,
        runnerNow.hintsUsed,
        { ...runnerNow.predictionRecord },
        JSON.stringify(doc),
        new Date().toISOString(),
      ),
    );
  }, [mission, saveSessionStore]);

  const applyRunnerEvent = useCallback(
    (events: MissionRunnerEvents) => {
      const runner = runnerRef.current;
      if (!runner || !mission) return;
      if (events.stepCompleted.length > 0) {
        const texts = events.stepCompleted.map((s) => text(s.onComplete, locale));
        setBannerQueue((q) => [...q, ...texts]);
        setStepIdx(runner.index);
        setStuckOffer(false);
        lastProgressAtRef.current = Date.now();
        setHintLevel(runner.hintsState[runner.currentStep()?.id ?? ''] ?? 0);
        window.setTimeout(() => writeSessionNow(), 0);
        const path = pathForMission(mission.id);
        if (path) setPathCurrent(path.id, mission.id);
      }
      if (events.missionCompleted) {
        completedSavedRef.current = true;
        const entry = runner.updateEntryFromExisting(
          progress.missions[mission.id] ?? {
            stars: 0,
            attempts: 1,
            hintsUsed: 0,
            bestMetrics: {},
            predictions: {},
          },
        );
        saveMissionEntry(mission.id, entry);
        saveSessionStore(null);
        setCompleteOpen(true);
        setStepIdx(mission.steps.length);
      }
    },
    [
      locale,
      mission,
      progress.missions,
      saveMissionEntry,
      saveSessionStore,
      setPathCurrent,
      writeSessionNow,
    ],
  );

  // Initialize/resume once progress store is hydrated.
  useEffect(() => {
    if (!active || !mission || !hydrated) return;
    if (initializedRef.current === mission.id) return;
    const runner = runnerRef.current;
    if (!runner) return;
    initializedRef.current = mission.id;
    if (!screenshotPreview) {
      const stored = useMissionProgressStore.getState().progress.session ?? null;
      if (stored && stored.missionId === mission.id && validateSession(stored).ok) {
        runner.restoreSession({
          stepIndex: stored.stepIndex,
          hintsUsed: stored.hintsUsed,
          predictions: stored.predictions,
        });
        setStepIdx(runner.index);
        setHintsTotal(runner.hintsUsed);
        setHintLevel(runner.hintsState[runner.currentStep()?.id ?? ''] ?? 0);
        return;
      }
      runner.resetAttempt();
      setStepIdx(0);
      setHintsTotal(0);
      setPredictOpenId(null);
      setBannerQueue([]);
      setCompleteOpen(false);
      setStuckOffer(false);
      modifiedRef.current = false;
      resetCountRef.current = 0;
      offeredStepRef.current = null;
      lastProgressAtRef.current = Date.now();
      completedSavedRef.current = false;
      const base = progress.missions[mission.id];
      if (pathForMission(mission.id)) setPathCurrent(pathForMission(mission.id)!.id, mission.id);
      saveMissionEntry(mission.id, {
        stars: base?.stars ?? 0,
        attempts: (base?.attempts ?? 0) + 1,
        hintsUsed: 0,
        bestMetrics: base?.bestMetrics ?? {},
        predictions: base?.predictions ?? {},
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, mission, hydrated, screenshotPreview]);

  // Feed live snapshots to the runner.
  useEffect(() => {
    if (!active || !mission || screenshotPreview) return;
    const runner = runnerRef.current;
    if (!runner || !live) return;
    if (initializedRef.current !== mission.id) return;
    // Block updates while a prediction is unanswered or its feedback card is open.
    if (predictOpenId !== null) return;
    if (runner.pendingPrediction()) return;
    const events = runner.update(live);
    applyRunnerEvent(events);
    // Throttled mid-mission session save (scene + step + hints).
    const now = Date.now();
    if (!runner.isDone && sceneDoc && now - lastSessionSaveRef.current > 700) {
      lastSessionSaveRef.current = now;
      const sceneJson = JSON.stringify(sceneDoc);
      const session = makeSessionSave(
        mission.id,
        runner.index,
        runner.hintsUsed,
        { ...runner.predictionRecord },
        sceneJson,
        new Date(now).toISOString(),
      );
      saveSessionStore(session);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, tick, active, mission, sceneDoc, predictOpenId]);

  // Save session on page unload.
  useEffect(() => {
    if (!active || !mission) return;
    const onUnload = () => {
      const runner = runnerRef.current;
      if (!runner || runner.isDone || !sceneDoc) return;
      const sceneJson = JSON.stringify(sceneDoc);
      saveSessionStore(
        makeSessionSave(
          mission.id,
          runner.index,
          runner.hintsUsed,
          { ...runner.predictionRecord },
          sceneJson,
          new Date().toISOString(),
        ),
      );
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [active, mission, sceneDoc, saveSessionStore]);

  useEffect(() => {
    if (!active || !mission || screenshotPreview || !initializedRef.current) return;
    const runner = runnerRef.current;
    if (!runner) return;
    if (predictOpenId !== null) return;
    const pending = runner.pendingPrediction();
    if (pending) setPredictOpenId(pending.id);
  }, [tick, live, stepIdx, hintLevel, predictOpenId, active, mission, screenshotPreview]);

  // Prediction lock: keep the lab paused and ignore play/step input while open.
  useEffect(() => {
    setMissionInputLocked(predictOpenId !== null);
    if (!predictOpenId) return;
    const adapter = getMissionAdapter(lab);
    adapter?.pause?.();
    const timer = window.setInterval(() => adapter?.pause?.(), 150);
    return () => window.clearInterval(timer);
  }, [predictOpenId, lab]);

  useEffect(() => () => setMissionInputLocked(false), []);

  // Stuck detection: repeated resets or long idle on one step offer hint level 1 once per step.
  const setupHash = useMemo(
    () => (mission ? fnvHash(JSON.stringify(mission.setup)) : ''),
    [mission],
  );
  useEffect(() => {
    if (!active || !mission || screenshotPreview || !sceneDoc) return;
    const h = fnvHash(JSON.stringify(sceneDoc));
    if (h !== setupHash) {
      modifiedRef.current = true;
      return;
    }
    if (modifiedRef.current) {
      modifiedRef.current = false;
      resetCountRef.current += 1;
      const cur = runnerRef.current?.currentStep();
      if (
        resetCountRef.current >= MISSIONS_CONFIG.runtime.stuckMinResets &&
        cur &&
        offeredStepRef.current !== cur.id
      ) {
        offeredStepRef.current = cur.id;
        setStuckOffer(true);
      }
    }
  }, [sceneDoc, active, mission, screenshotPreview, setupHash]);

  useEffect(() => {
    if (!active || !mission || screenshotPreview) return;
    const timer = window.setInterval(() => {
      const cur = runnerRef.current?.currentStep();
      if (!cur || runnerRef.current?.isDone) return;
      if (
        Date.now() - lastProgressAtRef.current >= MISSIONS_CONFIG.runtime.stuckMinutes * 60_000 &&
        offeredStepRef.current !== cur.id &&
        !stuckOffer
      ) {
        offeredStepRef.current = cur.id;
        setStuckOffer(true);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [active, mission, screenshotPreview, stuckOffer]);

  const runner = runnerRef.current;
  const step = runner?.currentStep() ?? null;
  const openQuestion = predictOpenId
    ? (mission?.predict.find((q) => q.id === predictOpenId) ?? null)
    : null;
  const outcome = predictOpenId && runner ? runner.predictionOutcome(predictOpenId) : null;

  const handleHint = useCallback(() => {
    const runner = runnerRef.current;
    if (!runner) return;
    const cur = runner.currentStep();
    if (!cur) return;
    const res = runner.unlockHint(cur.id);
    setHintLevel(res.level);
    setHintsTotal(res.total);
    if (mission) {
      const base = progress.missions[mission.id];
      saveMissionEntry(mission.id, {
        stars: base?.stars ?? 0,
        attempts: Math.max(1, base?.attempts ?? 1),
        hintsUsed: res.total,
        bestMetrics: base?.bestMetrics ?? {},
        predictions: runner.predictionRecord,
      });
      writeSessionNow();
    }
  }, [mission, progress.missions, saveMissionEntry, writeSessionNow]);

  const handleShowSolution = useCallback(() => {
    const runner = runnerRef.current;
    if (!runner) return;
    runner.useSolution();
    setSolutionOpen(true);
  }, []);

  const applySolutionToLab = useCallback(() => {
    const runner = runnerRef.current;
    if (!runner || !mission) return;
    const adapter = getMissionAdapter(lab);
    if (!adapter) return;
    const idx = Math.min(runner.index, mission.reference.stages.length - 1);
    const stage = mission.reference.stages[Math.max(0, idx)];
    if (!stage) return;
    const current = adapter.docNow();
    if (current) setSavedSceneForSolution(JSON.parse(JSON.stringify(current)));
    if (stage.doc) {
      adapter.loadDoc(JSON.parse(JSON.stringify(stage.doc)));
    } else if (stage.commands) {
      for (const cmd of stage.commands) adapter.applyCommand(cmd);
    }
  }, [lab, mission]);

  const restoreMyScene = useCallback(() => {
    if (!savedSceneForSolution) return;
    const adapter = getMissionAdapter(lab);
    if (adapter) adapter.loadDoc(JSON.parse(JSON.stringify(savedSceneForSolution)) as never);
    setSavedSceneForSolution(null);
  }, [lab, savedSceneForSolution]);

  const onPredictAnswer = useCallback(
    (choiceId: string) => {
      const runner = runnerRef.current;
      const q = runner?.pendingPrediction();
      if (!runner || !q || !mission) return;
      runner.answerPrediction(q.id, choiceId, locale);
      const base = progress.missions[mission.id];
      saveMissionEntry(mission.id, {
        stars: base?.stars ?? 0,
        attempts: Math.max(1, base?.attempts ?? 1),
        hintsUsed: runner.hintsUsed,
        bestMetrics: base?.bestMetrics ?? {},
        predictions: {
          ...(base?.predictions ?? {}),
          [q.id]: {
            choice: choiceId,
            correct: q.options.find((o) => o.id === choiceId)?.correct === true,
          },
        },
      });
      forcePublishMissionSnapshot(lab);
      writeSessionNow();
      setPredictOpenId(q.id);
    },
    [lab, locale, mission, progress.missions, saveMissionEntry, writeSessionNow],
  );

  const onPredictContinue = useCallback(() => {
    setPredictOpenId(null);
    forcePublishMissionSnapshot(lab);
  }, [lab]);

  const gotoMission = useCallback(
    (id: string | null) => {
      if (!id) return;
      const target = getMission(id);
      if (!target) return;
      const search = new URLSearchParams(window.location.search);
      search.set('mission', id);
      if (target.lab !== lab) search.set('lab', target.lab);
      window.location.href = `${window.location.pathname}?${search.toString()}#/play`;
    },
    [lab],
  );

  const backToLearn = useCallback(() => {
    if (typeof window !== 'undefined') window.location.href = `${window.location.pathname}#/learn`;
  }, []);

  const replay = useCallback(() => {
    const runner = runnerRef.current;
    if (!runner) return;
    completedSavedRef.current = false;
    runner.resetAttempt();
    setCompleteOpen(false);
    setStepIdx(0);
    setBannerQueue([]);
    setHintLevel(0);
    setHintsTotal(0);
    setPredictOpenId(null);
    if (mission) {
      saveSessionStore(null);
      const base = progress.missions[mission.id];
      saveMissionEntry(mission.id, {
        stars: base?.stars ?? 0,
        attempts: (base?.attempts ?? 0) + 1,
        hintsUsed: 0,
        bestMetrics: base?.bestMetrics ?? {},
        predictions: base?.predictions ?? {},
      });
      window.location.reload();
    }
  }, [mission, progress.missions, saveMissionEntry, saveSessionStore]);

  if (!active || !mission || !runner) return null;

  const path = pathForMission(mission.id);
  const nextId = path ? recommendedNext(mission.id, path.id, [mission], progress.missions) : null;
  const stepCurrent = step;
  const hintText = stepCurrent?.hints[Math.max(0, hintLevel - 1)];

  return (
    <div className="mission-overlay" data-testid="mission-overlay" data-mission-id={mission.id}>
      {stepCurrent && !completeOpen ? (
        <MissionGoalCard
          mission={mission}
          step={stepCurrent}
          stepIndex={Math.min(stepIdx, mission.steps.length - 1)}
          stepsDone={stepIdx}
          snapshot={live}
          hintCount={hintLevel}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((v) => !v)}
          onHint={handleHint}
          onShowSolution={handleShowSolution}
        />
      ) : null}

      {hintLevel > 0 && hintText && !completeOpen ? (
        <aside className="mission-hint glass" role="status" data-testid="mission-hint-drawer">
          <header className="mission-goal__head">
            <strong>{t('learn.hintLevel', { level: number(hintLevel) })}</strong>
            <button
              type="button"
              className="sim-chip-btn"
              data-testid="mission-hint-close"
              onClick={() => setHintLevel(0)}
            >
              {t('common.close')}
            </button>
          </header>
          <p data-testid="mission-hint-text">{text(hintText, locale)}</p>
          {hintLevel < 3 ? (
            <Button variant="ghost" data-testid="mission-hint-more" onClick={handleHint}>
              {t('learn.hintMore')}
            </Button>
          ) : null}
        </aside>
      ) : null}

      {stuckOffer && stepCurrent && !completeOpen ? (
        <aside className="mission-hint glass" role="status" data-testid="mission-stuck-offer">
          <p>{t('learn.stuckOffer')}</p>
          <div className="mission-goal__actions">
            <Button
              variant="primary"
              data-testid="mission-stuck-accept"
              onClick={() => {
                setStuckOffer(false);
                handleHint();
              }}
            >
              {t('learn.stuckAccept')}
            </Button>
            <Button
              variant="ghost"
              data-testid="mission-stuck-dismiss"
              onClick={() => setStuckOffer(false)}
            >
              {t('learn.stuckDismiss')}
            </Button>
          </div>
        </aside>
      ) : null}

      {bannerQueue.length > 0 && !completeOpen ? (
        <div className="mission-step-banner glass" role="status" data-testid="mission-step-banner">
          <p>{bannerQueue[0]}</p>
          <Button
            variant="secondary"
            data-testid="mission-step-continue"
            onClick={() => setBannerQueue((q) => q.slice(1))}
          >
            {t('learn.continue')}
          </Button>
        </div>
      ) : null}

      {openQuestion ? (
        <MissionPredictCard
          question={openQuestion}
          locale={locale}
          onAnswer={onPredictAnswer}
          outcome={outcome}
          onContinue={onPredictContinue}
        />
      ) : null}

      {completeOpen ? (
        <MissionCompletionCard
          mission={mission}
          stars={runner.starsNow}
          locale={locale}
          reducedMotion={reducedMotion}
          nextMissionId={nextId}
          onNext={() => gotoMission(nextId)}
          onBackToLearn={backToLearn}
          onReplay={replay}
        />
      ) : null}

      <Dialog
        open={solutionOpen}
        title={t('learn.solution.title')}
        onClose={() => setSolutionOpen(false)}
        size="lg"
        closeLabel={labels.closeLabel}
        closeTooltip={labels.closeTooltip}
      >
        <p className="field-description">{t('learn.solution.note')}</p>
        <ol className="mission-solution-list">
          {mission.steps.map((s, i) => (
            <li key={s.id} className={i === stepIdx ? 'mission-solution-current' : ''}>
              <strong>{text(s.goalText, locale)}</strong>
              <p>{text(s.solution ?? s.onComplete, locale)}</p>
            </li>
          ))}
        </ol>
        <div className="mission-goal__actions">
          <Button
            variant="primary"
            data-testid="mission-solution-apply"
            onClick={applySolutionToLab}
          >
            {t('learn.solution.apply')}
          </Button>
          {savedSceneForSolution ? (
            <Button
              variant="secondary"
              data-testid="mission-solution-restore"
              onClick={restoreMyScene}
            >
              {t('learn.solution.restore')}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => setSolutionOpen(false)}>
            {t('common.close')}
          </Button>
        </div>
      </Dialog>

      <span className="sr-only" data-testid="mission-current-step">
        {number(Math.min(stepIdx, mission.steps.length))}
      </span>
      <span className="sr-only" data-testid="mission-hints-used">
        {number(hintsTotal)}
      </span>
      <span className="sr-only" data-testid="mission-done">
        {runner.isDone ? 'true' : 'false'}
      </span>
      <span className="sr-only" data-testid="mission-stars">
        {number(runner.starsNow)}
      </span>
    </div>
  );
}
