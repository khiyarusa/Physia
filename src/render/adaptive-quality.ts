import {
  ADAPTIVE_QUALITY,
  QUALITY_TIERS,
  TIER_CONFIG,
  type QualitySetting,
  type QualityTier,
} from '../config/quality';
import { RENDER_CONFIG } from '../config/render';

export type LadderAction =
  | 'dprMinusQuarter'
  | 'ssaoOff'
  | 'bloomHalfRes'
  | 'bloomQuarterRes'
  | 'shadowThrottle';

export interface SacrificeState {
  readonly dprOffset: number;
  readonly ssaoEnabled: boolean;
  readonly bloomScaleFactor: number;
  readonly shadowThrottle: boolean;
}

export interface BatteryInfo {
  readonly charging: boolean;
  readonly level: number; // 0..1
}

export type QualityDecisionType =
  | 'ladder'
  | 'ladder-restore'
  | 'tier-down'
  | 'tier-up'
  | 'battery-cap';

export interface QualityDecision {
  readonly type: QualityDecisionType;
  readonly action: LadderAction | null;
  readonly fromTier: QualityTier;
  readonly toTier: QualityTier;
  readonly atMs: number;
  readonly reason: string;
  readonly sacrifice: SacrificeState;
}

export interface AdaptiveQualityOptions {
  readonly initialTier: QualityTier;
  readonly override: QualitySetting;
  readonly battery?: BatteryInfo | null;
}

function tierIndex(tier: QualityTier): number {
  return QUALITY_TIERS.indexOf(tier);
}

/** Ordered list of sub-tier sacrifices available at a tier (deep/01 §10). */
export function ladderActionsForTier(tier: QualityTier): readonly LadderAction[] {
  const config = TIER_CONFIG[tier];
  const actions: LadderAction[] = [];
  const dprSteps = Math.floor(
    (config.dprCap - ADAPTIVE_QUALITY.dprFloor) / ADAPTIVE_QUALITY.dprLadderStep +
      ADAPTIVE_QUALITY.ratioEpsilon,
  );
  for (let i = 0; i < dprSteps; i += 1) {
    actions.push('dprMinusQuarter');
  }
  if (config.ssao) {
    actions.push('ssaoOff');
  }
  if (config.bloom) {
    actions.push('bloomHalfRes');
    actions.push('bloomQuarterRes');
  }
  actions.push('shadowThrottle');
  return actions;
}

export function sacrificeStateFor(tier: QualityTier, ladderStep: number): SacrificeState {
  const actions = ladderActionsForTier(tier);
  const applied = actions.slice(0, Math.max(0, ladderStep));
  const config = TIER_CONFIG[tier];
  const dprOffset =
    applied.filter((action) => action === 'dprMinusQuarter').length *
    ADAPTIVE_QUALITY.dprLadderStep;
  const ssaoEnabled = config.ssao && !applied.includes('ssaoOff');
  const bloomSacrifices = applied.filter(
    (action) => action === 'bloomHalfRes' || action === 'bloomQuarterRes',
  ).length;
  const bloomScaleFactor = ADAPTIVE_QUALITY.bloomSacrificeFactor ** bloomSacrifices;
  const shadowThrottle = applied.includes('shadowThrottle');
  return { dprOffset, ssaoEnabled, bloomScaleFactor, shadowThrottle };
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / RENDER_CONFIG.math.percentageScale) * sorted.length) - 1),
  );
  return sorted[index] ?? 0;
}

/**
 * Adaptive quality controller (deep/01 §10, stage 01 §6.7).
 * Pure/headless: feed frame times with a monotonic clock; decisions are logged.
 */
export class AdaptiveQualityController {
  private tier: QualityTier;
  private override: QualitySetting;
  private battery: BatteryInfo | null;

  private readonly ring: number[] = [];
  private ringCursor = 0;
  private emaMs = ADAPTIVE_QUALITY.nominalFrameMs;
  private firstFrameMs: number | null = null;
  private lastEvalMs: number | null = null;
  private lastChangeMs: number | null = null;
  private stepDownStreak = 0;
  private stepUpStreak = 0;
  private ladderStep = 0;
  private readonly decisions: QualityDecision[] = [];

  constructor(options: AdaptiveQualityOptions) {
    this.override = options.override;
    this.battery = options.battery ?? null;
    this.tier =
      options.override === 'auto' ? options.initialTier : (options.override as QualityTier);
  }

  setOverride(override: QualitySetting): void {
    this.override = override;
    if (override !== 'auto') {
      this.tier = override;
      this.ladderStep = 0;
    }
    // Auto resumes from the current tier, never from a guess.
    this.stepDownStreak = 0;
    this.stepUpStreak = 0;
  }

  setBattery(battery: BatteryInfo | null): void {
    this.battery = battery;
  }

  tierNow(): QualityTier {
    return this.tier;
  }

  ladderStepNow(): number {
    return this.ladderStep;
  }

  sacrifice(): SacrificeState {
    return sacrificeStateFor(this.tier, this.ladderStep);
  }

  ema(): number {
    return this.emaMs;
  }

  /** Battery-saver render cap (30 fps) when Auto is on a low discharging battery. */
  fpsCapNow(): number | null {
    return this.batteryLow() && this.override === 'auto' ? ADAPTIVE_QUALITY.batteryCapFps : null;
  }

  decisionLog(): readonly QualityDecision[] {
    return this.decisions;
  }

  private log(decision: QualityDecision): QualityDecision {
    this.decisions.push(decision);
    if (this.decisions.length > ADAPTIVE_QUALITY.decisionLogSize) {
      this.decisions.splice(0, this.decisions.length - ADAPTIVE_QUALITY.decisionLogSize);
    }
    return decision;
  }

  private batteryLow(): boolean {
    return (
      this.battery !== null &&
      !this.battery.charging &&
      this.battery.level * ADAPTIVE_QUALITY.percentScale < ADAPTIVE_QUALITY.batteryLowPercent
    );
  }

  private applyBatteryCap(nowMs: number): QualityDecision | null {
    if (!this.batteryLow() || this.override !== 'auto') {
      return null;
    }
    if (tierIndex(this.tier) <= tierIndex(ADAPTIVE_QUALITY.batteryCapTier)) {
      return null;
    }
    const fromTier = this.tier;
    this.tier = ADAPTIVE_QUALITY.batteryCapTier;
    this.ladderStep = 0;
    this.lastChangeMs = nowMs;
    this.stepDownStreak = 0;
    this.stepUpStreak = 0;
    return this.log({
      type: 'battery-cap',
      action: null,
      fromTier,
      toTier: this.tier,
      atMs: nowMs,
      reason: 'battery-low',
      sacrifice: this.sacrifice(),
    });
  }

  private stepDown(nowMs: number, p95: number): QualityDecision | null {
    const actions = ladderActionsForTier(this.tier);
    if (this.ladderStep < actions.length) {
      const action = actions[this.ladderStep] ?? null;
      this.ladderStep += 1;
      this.stepDownStreak = 0;
      return this.log({
        type: 'ladder',
        action,
        fromTier: this.tier,
        toTier: this.tier,
        atMs: nowMs,
        reason: `p95 ${p95.toFixed(1)} ms > ${ADAPTIVE_QUALITY.stepDownP95Ms} ms`,
        sacrifice: this.sacrifice(),
      });
    }
    const index = tierIndex(this.tier);
    if (index <= 0) {
      this.stepDownStreak = 0;
      return null;
    }
    const fromTier = this.tier;
    const next = QUALITY_TIERS[index - 1];
    if (!next) {
      return null;
    }
    this.tier = next;
    this.ladderStep = 0;
    this.stepDownStreak = 0;
    this.stepUpStreak = 0;
    this.lastChangeMs = nowMs;
    return this.log({
      type: 'tier-down',
      action: null,
      fromTier,
      toTier: this.tier,
      atMs: nowMs,
      reason: `p95 ${p95.toFixed(1)} ms > ${ADAPTIVE_QUALITY.stepDownP95Ms} ms`,
      sacrifice: this.sacrifice(),
    });
  }

  private stepUp(nowMs: number, p95: number): QualityDecision | null {
    if (this.ladderStep > 0) {
      this.ladderStep -= 1;
      this.stepUpStreak = 0;
      return this.log({
        type: 'ladder-restore',
        action: null,
        fromTier: this.tier,
        toTier: this.tier,
        atMs: nowMs,
        reason: `p95 ${p95.toFixed(1)} ms < ${ADAPTIVE_QUALITY.stepUpP95Ms} ms`,
        sacrifice: this.sacrifice(),
      });
    }
    const index = tierIndex(this.tier);
    const maxIndex = tierIndex(ADAPTIVE_QUALITY.maxAutoTier);
    if (index < 0 || index >= maxIndex) {
      this.stepUpStreak = 0;
      return null;
    }
    const fromTier = this.tier;
    const next = QUALITY_TIERS[index + 1];
    if (!next) {
      return null;
    }
    this.tier = next;
    this.ladderStep = 0;
    this.stepUpStreak = 0;
    this.stepDownStreak = 0;
    this.lastChangeMs = nowMs;
    return this.log({
      type: 'tier-up',
      action: null,
      fromTier,
      toTier: this.tier,
      atMs: nowMs,
      reason: `p95 ${p95.toFixed(1)} ms < ${ADAPTIVE_QUALITY.stepUpP95Ms} ms`,
      sacrifice: this.sacrifice(),
    });
  }

  /**
   * Record one frame time (ms). Returns a decision only on controller-driven
   * changes; ignores >250 ms spikes (tab switch/debugger) and warmup.
   */
  recordFrame(nowMs: number, frameMs: number): QualityDecision | null {
    if (!Number.isFinite(frameMs) || frameMs <= 0) {
      return null;
    }
    if (frameMs > ADAPTIVE_QUALITY.ignoreFrameAboveMs) {
      return null;
    }
    if (this.ring.length < ADAPTIVE_QUALITY.rollingFrames) {
      this.ring.push(frameMs);
    } else {
      this.ring[this.ringCursor] = frameMs;
      this.ringCursor = (this.ringCursor + 1) % ADAPTIVE_QUALITY.rollingFrames;
    }
    this.emaMs += ADAPTIVE_QUALITY.emaAlpha * (frameMs - this.emaMs);

    if (this.firstFrameMs === null) {
      this.firstFrameMs = nowMs;
    }
    if (this.override !== 'auto') {
      return null;
    }
    if (nowMs - this.firstFrameMs < ADAPTIVE_QUALITY.warmupMs) {
      return null;
    }
    if (this.lastEvalMs !== null && nowMs - this.lastEvalMs < ADAPTIVE_QUALITY.evaluateEveryMs) {
      return null;
    }
    this.lastEvalMs = nowMs;

    const capped = this.applyBatteryCap(nowMs);
    if (capped) {
      return capped;
    }

    const p95 = percentile(this.ring, RENDER_CONFIG.math.p95Percentile);
    if (p95 > ADAPTIVE_QUALITY.stepDownP95Ms) {
      this.stepUpStreak = 0;
      this.stepDownStreak += 1;
      if (this.stepDownStreak >= ADAPTIVE_QUALITY.stepDownSustainedEvaluations) {
        return this.stepDown(nowMs, p95);
      }
      return null;
    }
    if (p95 < ADAPTIVE_QUALITY.stepUpP95Ms) {
      this.stepDownStreak = 0;
      this.stepUpStreak += 1;
      const cooldownElapsed =
        this.lastChangeMs === null ||
        nowMs - this.lastChangeMs >= ADAPTIVE_QUALITY.stepUpCooldownMs;
      if (
        this.stepUpStreak >= ADAPTIVE_QUALITY.stepUpSustainedEvaluations &&
        cooldownElapsed &&
        !this.batteryLow()
      ) {
        return this.stepUp(nowMs, p95);
      }
      return null;
    }
    this.stepDownStreak = 0;
    this.stepUpStreak = 0;
    return null;
  }
}
