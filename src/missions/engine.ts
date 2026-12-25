import { CheckRuntime, parseCheckExpr, type CheckNode } from './check-expr';
import { computeStars, type MissionProgressEntry } from './progress';
import type { MissionDef, MissionSnapshot, MissionStep, PredictQuestion } from './types';

export interface MissionRunnerEvents {
  readonly stepCompleted: readonly MissionStep[];
  readonly missionCompleted: boolean;
  readonly stars: 0 | 1 | 2 | 3;
  readonly blockedByPrediction: boolean;
}

export interface PredictAnswerResult {
  readonly correct: boolean;
  readonly feedback: string;
  readonly explanation: string;
}

export class MissionRunner {
  readonly mission: MissionDef;
  private readonly asts = new Map<string, CheckNode>();
  private readonly parseErrors = new Map<string, string>();
  private runtime = new CheckRuntime();
  private stepIdx = 0;
  private hintsByStep: Record<string, number> = {};
  private hintsTotal = 0;
  private predictions: Record<string, { choice: string; correct: boolean }> = {};
  private showedSolution = false;
  private done = false;
  private stars: 0 | 1 | 2 | 3 = 0;
  private completedAt: string | null = null;
  private attempts = 0;

  constructor(mission: MissionDef, entry?: MissionProgressEntry) {
    this.mission = mission;
    for (const step of mission.steps) {
      const parsed = parseCheckExpr(step.check);
      if (parsed.ok) this.asts.set(step.id, parsed.ast);
      else this.parseErrors.set(step.id, `${parsed.error} at ${parsed.pos}`);
    }
    if (entry) {
      this.attempts = entry.attempts;
      this.hintsTotal = entry.hintsUsed;
      this.predictions = { ...entry.predictions };
    }
  }

  resetAttempt(): void {
    this.runtime.reset();
    this.stepIdx = 0;
    this.hintsByStep = {};
    this.hintsTotal = 0;
    this.predictions = {};
    this.showedSolution = false;
    this.done = false;
    this.stars = 0;
    this.completedAt = null;
    this.attempts += 1;
  }

  restoreSession(session: {
    readonly stepIndex: number;
    readonly hintsUsed: number;
    readonly hintsByStep?: Readonly<Record<string, number>>;
    readonly predictions: Readonly<
      Record<string, { readonly choice: string; readonly correct: boolean }>
    >;
  }): void {
    this.runtime.reset();
    this.stepIdx = Math.max(0, Math.min(this.mission.steps.length, session.stepIndex));
    this.hintsTotal = session.hintsUsed;
    this.hintsByStep = { ...(session.hintsByStep ?? {}) };
    this.predictions = { ...session.predictions };
    this.showedSolution = false;
    this.done = this.stepIdx >= this.mission.steps.length;
    this.stars = this.done
      ? computeStars({ completed: true, hintsUsed: this.hintsTotal, showedSolution: false })
      : 0;
    this.attempts += 1;
  }

  get index(): number {
    return this.stepIdx;
  }
  get isDone(): boolean {
    return this.done;
  }
  get starsNow(): 0 | 1 | 2 | 3 {
    return this.stars;
  }
  get hintsUsed(): number {
    return this.hintsTotal;
  }
  get attemptCount(): number {
    return this.attempts;
  }
  get solutionShown(): boolean {
    return this.showedSolution;
  }
  get predictionRecord(): Readonly<
    Record<string, { readonly choice: string; readonly correct: boolean }>
  > {
    return this.predictions;
  }
  get hintsState(): Readonly<Record<string, number>> {
    return this.hintsByStep;
  }

  currentStep(): MissionStep | null {
    return this.mission.steps[this.stepIdx] ?? null;
  }

  checkFor(step: MissionStep): CheckNode | null {
    return this.asts.get(step.id) ?? null;
  }

  parseErrorFor(stepId: string): string | null {
    return this.parseErrors.get(stepId) ?? null;
  }

  pendingPrediction(): PredictQuestion | null {
    const step = this.currentStep();
    if (!step || this.done) return null;
    const found = this.mission.predict.find(
      (q) => q.atStep === step.id && !(q.id in this.predictions),
    );
    return found ?? null;
  }

  answerPrediction(
    questionId: string,
    choiceId: string,
    locale: 'fa' | 'en',
  ): PredictAnswerResult | null {
    const question = this.mission.predict.find((q) => q.id === questionId);
    if (!question) return null;
    const option = question.options.find((o) => o.id === choiceId);
    if (!option) return null;
    const correct = option.correct === true;
    this.predictions = { ...this.predictions, [questionId]: { choice: choiceId, correct } };
    const pick = (t: { readonly en: string; readonly fa: string }) =>
      locale === 'fa' ? t.fa : t.en;
    return {
      correct,
      feedback: option.feedback ? pick(option.feedback) : correct ? pick(question.explanation) : '',
      explanation: pick(question.explanation),
    };
  }

  predictionResult(questionId: string): PredictAnswerResult | null {
    const question = this.mission.predict.find((q) => q.id === questionId);
    const recorded = this.predictions[questionId];
    if (!question || !recorded) return null;
    const option = question.options.find((o) => o.id === recorded.choice);
    const pick = (t: { readonly en: string; readonly fa: string }) => (t.fa ? t.fa : t.en);
    // Note: mission language is resolved at render; feedback localization happens in UI.
    const feedback = option?.feedback ?? question.explanation;
    return {
      correct: recorded.correct,
      feedback: pick(feedback),
      explanation: pick(question.explanation),
    };
  }

  predictionOutcome(questionId: string): {
    readonly correct: boolean;
    readonly feedback: { en: string; fa: string };
    readonly explanation: { en: string; fa: string };
  } | null {
    const question = this.mission.predict.find((q) => q.id === questionId);
    const recorded = this.predictions[questionId];
    if (!question || !recorded) return null;
    const option = question.options.find((o) => o.id === recorded.choice);
    return {
      correct: recorded.correct,
      feedback: option?.feedback ?? question.explanation,
      explanation: question.explanation,
    };
  }

  unlockHint(stepId: string): {
    readonly level: number;
    readonly total: number;
    readonly done: boolean;
  } {
    const cur = this.hintsByStep[stepId] ?? 0;
    if (cur >= 3) {
      return { level: 3, total: this.hintsTotal, done: true };
    }
    const next = cur + 1;
    this.hintsByStep = { ...this.hintsByStep, [stepId]: next };
    this.hintsTotal += 1;
    return { level: next, total: this.hintsTotal, done: next >= 3 };
  }

  useSolution(): void {
    this.showedSolution = true;
  }

  // keep legacy helper simple
  _localeUnused(_locale: 'fa' | 'en'): void {
    void _locale;
  }

  update(snapshot: MissionSnapshot): MissionRunnerEvents {
    const stepCompleted: MissionStep[] = [];
    let blockedByPrediction = false;
    if (this.done) {
      return { stepCompleted, missionCompleted: false, stars: this.stars, blockedByPrediction };
    }
    if (snapshot.lab !== this.mission.lab) {
      return { stepCompleted, missionCompleted: false, stars: 0, blockedByPrediction };
    }
    for (let guard = 0; guard < this.mission.steps.length + 1; guard += 1) {
      const step = this.currentStep();
      if (!step) break;
      if (this.pendingPrediction()) {
        blockedByPrediction = true;
        break;
      }
      const ast = this.asts.get(step.id);
      if (!ast) break;
      const res = this.runtime.evaluate(ast, snapshot);
      if (!res.ok) break;
      stepCompleted.push(step);
      this.stepIdx += 1;
      if (this.stepIdx >= this.mission.steps.length) {
        this.done = true;
        this.completedAt = new Date().toISOString();
        this.stars = computeStars({
          completed: true,
          hintsUsed: this.hintsTotal,
          showedSolution: this.showedSolution,
        });
        break;
      }
    }
    return {
      stepCompleted,
      missionCompleted: this.done && stepCompleted.length > 0,
      stars: this.stars,
      blockedByPrediction,
    };
  }

  toEntry(): MissionProgressEntry {
    return {
      stars: this.stars,
      attempts: Math.max(1, this.attempts),
      hintsUsed: this.hintsTotal,
      bestMetrics: { hintsUsed: this.hintsTotal },
      predictions: { ...this.predictions },
      ...(this.completedAt ? { completedAt: this.completedAt } : {}),
      ...(this.showedSolution ? { showedSolution: true } : {}),
    };
  }

  completedAtIso(): string | null {
    return this.completedAt;
  }
  updateEntryFromExisting(entry: MissionProgressEntry): MissionProgressEntry {
    const cur = this.toEntry();
    if (entry.stars >= cur.stars) {
      return {
        ...entry,
        attempts: Math.max(entry.attempts, cur.attempts),
        predictions: { ...entry.predictions, ...cur.predictions },
        bestMetrics: { ...entry.bestMetrics, ...cur.bestMetrics },
      };
    }
    return {
      ...cur,
      attempts: Math.max(entry.attempts, cur.attempts) + (entry.stars > 0 ? 0 : 0),
    };
  }
  states(): { readonly done: boolean; readonly stars: 0 | 1 | 2 | 3; readonly stepIndex: number } {
    return { done: this.done, stars: this.stars, stepIndex: this.stepIdx };
  }
}
