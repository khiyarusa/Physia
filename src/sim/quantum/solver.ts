import { RQ_CONFIG, type RQMetal } from '../../config/relativity-quantum';
import { hashState } from '../hash';
import {
  aberrationCosTheta,
  dopplerFactor,
  dopplerWavelengthNm,
  gammaFromBeta,
  invariantInterval,
  lengthContraction,
  lightClockPeriodSec,
  massEnergyJules,
  momentumEnergy,
  smoothTwinJourney,
  smoothTwinProperAtFraction,
  timeDilation,
  twinJourney,
  velocityAddScaled,
} from '../relativity/sr';
import { createSimRng, type SimRng } from '../rng';
import {
  createSlitSampler,
  fringeSpacingFromHistogram,
  radialProfile,
  sampleMomentumHistogram,
  sampleOrbitalCloud,
  sampleSlitY,
  type OrbitalCloud,
  type SlitSampler,
} from './sample';
import {
  balmerWavelengthNm,
  boxEnergyEv,
  boxNodes,
  boxSuperpositionPeriodSec,
  doubleSlitFringeSpacingM,
  electronWavelengthM,
  hydrogenEnergyEv,
  maxPhotoelectronEv,
  photonEnergyEv,
  stoppingPotentialV,
  thresholdWavelengthNm,
  tunnelingApprox,
  tunnelingExact,
  tunnelingKappaPerM,
} from './wave';
import type { SimCommand } from '../commands';
import type { SceneDocument, QuantumIR, RelativityIR } from '../ir';
import type { Solver, StepEvents } from '../solvers';

const C = RQ_CONFIG.constants.c;

export interface RqRelDiagnostics {
  readonly beta: number;
  readonly gamma: number;
  readonly clockRate: number;
  readonly restPeriodSec: number;
  readonly labPeriodSec: number;
  readonly properTimeSec: number;
  readonly labTimeSec: number;
  readonly properLengthM: number;
  readonly labLengthM: number;
  readonly transverseLengthM: number;
  readonly probeBeta: number;
  readonly probeLabBeta: number;
  readonly dopplerFactor: number;
  readonly shiftedLineNm: number;
  readonly restLineNm: number;
  readonly momentumKgMps: number;
  readonly totalEnergyJ: number;
  readonly kineticEnergyJ: number;
  readonly restEnergyJ: number;
  readonly massEnergyJ: number;
  readonly tntKg: number;
  readonly intervalLab: number;
  readonly intervalShip: number;
  readonly aberrationCos: number;
  readonly phase: number;
  readonly twinEarthYears: number;
  readonly twinTravelerYears: number;
  readonly twinTravelerPositionLy: number;
  readonly twinEarthSimultaneousY: number;
  readonly twinSimJumpYears: number;
  readonly twinSmoothTravelerYears: number;
  readonly twinSmoothLabYears: number;
  readonly twinLabTotalYears: number;
  readonly twinStarLy: number;
}

export interface RqSlitDiagnostics {
  readonly lambdaNm: number;
  readonly dMm: number;
  readonly Lm: number;
  readonly slitWidthUm: number;
  readonly detector: boolean;
  readonly visibility: number;
  readonly speedHz: number;
  readonly seed: number;
  readonly fringeSpacingM: number;
  readonly totalHits: number;
  readonly dotCount: number;
  readonly dots: Float32Array;
  readonly histogramCounts: Uint32Array;
  readonly histogramCenters: Float64Array;
  readonly yMaxM: number;
  readonly measuredVisibility: number;
  readonly measuredFringeSpacingM: number;
  readonly validFringeRegime: boolean;
  readonly deBroglieNm: number | null;
}

export interface RqBoxDiagnostics {
  readonly lengthNm: number;
  readonly n: number;
  readonly energiesEv: readonly number[];
  readonly nodesM: readonly number[];
  readonly superpose: boolean;
  readonly phaseRad: number;
  readonly beatPeriodSec: number;
  readonly timeSlowFactor: number;
  readonly photon21Ev: number;
  readonly photon21Nm: number;
}

export interface RqTunnelDiagnostics {
  readonly energyEv: number;
  readonly barrierEv: number;
  readonly widthNm: number;
  readonly kappaPerM: number;
  readonly transmissionApprox: number;
  readonly transmissionExact: number;
}

export interface RqOrbitalDiagnostics {
  readonly n: number;
  readonly l: number;
  readonly m: number;
  readonly label: string;
  readonly seed: number;
  readonly cloud: OrbitalCloud | null;
  readonly meanRA0: number;
  readonly fractionInsideA0: number;
  readonly peakRA0: number;
  readonly energyEv: number;
  readonly generationMs: number;
  readonly cacheHit: boolean;
}

export interface RqBalmerDiagnostics {
  readonly nUpper: number;
  readonly nLower: number;
  readonly lines: readonly {
    readonly nUpper: number;
    readonly nLower: number;
    readonly wavelengthNm: number;
    readonly energyEv: number;
    readonly visible: boolean;
  }[];
  readonly selectedNm: number;
  readonly selectedEnergyEv: number;
}

export interface RqPhotoDiagnostics {
  readonly metal: RQMetal;
  readonly workFunctionEv: number;
  readonly lambdaNm: number;
  readonly intensity: number;
  readonly photonEnergyEv: number;
  readonly kMaxEv: number;
  readonly stoppingV: number;
  readonly thresholdWavelengthNm: number;
  readonly emitting: boolean;
  readonly countRate: number;
}

export interface RqUncertaintyDiagnostics {
  readonly sigmaXPm: number;
  readonly deltaXM: number;
  readonly deltaPM: number;
  readonly productJ: number;
  readonly minProductJ: number;
  readonly aboveMinimum: boolean;
  readonly sigmaMeasuredPM: number;
  readonly momentumCounts: Uint32Array;
  readonly momentumCenters: Float64Array;
  readonly momentumBinWidth: number;
}

export interface RqDiagnostics {
  readonly mode: 'relativity' | 'quantum';
  readonly topic: string;
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly nonFinite: boolean;
  readonly rel: RqRelDiagnostics | null;
  readonly slit: RqSlitDiagnostics | null;
  readonly box: RqBoxDiagnostics | null;
  readonly tunneling: RqTunnelDiagnostics | null;
  readonly orbital: RqOrbitalDiagnostics | null;
  readonly balmer: RqBalmerDiagnostics | null;
  readonly photo: RqPhotoDiagnostics | null;
  readonly uncertainty: RqUncertaintyDiagnostics | null;
}

function emptyEvents(nonFinite: boolean): StepEvents {
  return {
    contacts: [],
    jointBreaks: [],
    sleeps: [],
    wakes: [],
    missionSignals: {},
    nonFinite: nonFinite ? ['rq'] : [],
  };
}

export class RqSolver implements Solver {
  readonly id = 'relativity-quantum';
  private doc: SceneDocument | null = null;
  private mode: 'relativity' | 'quantum' = 'relativity';
  private topic = 'light-clock';
  private stepIndex = 0;
  private timeSec = 0;
  private nonFinite = false;
  private cached: RqDiagnostics | null = null;
  // slit
  private rng: SimRng = createSimRng(1);
  private slitSeed = 1;
  private sampler: SlitSampler | null = null;
  private dots: Float32Array = new Float32Array(RQ_CONFIG.quantum.doubleSlit.maxDots);
  private dotCount = 0;
  private totalHits = 0;
  private hitAccumulator = 0;
  private histCounts: Uint32Array = new Uint32Array(RQ_CONFIG.quantum.doubleSlit.histogramBins);
  private histYMax = 0.01;
  private cosSum = 0;
  private slitKey = '';
  // orbital cache info
  private orbitalCloud: OrbitalCloud | null = null;
  private orbitalGenerationMs = 0;
  private orbitalCacheHit = false;
  private orbitalKey = '';

  init(doc: SceneDocument): void {
    this.doc = doc;
    this.stepIndex = 0;
    this.timeSec = 0;
    this.nonFinite = false;
    this.cached = null;
    this.orbitalCloud = null;
    this.orbitalCacheHit = false;
    this.orbitalGenerationMs = 0;
    this.orbitalKey = '';
    if (doc.quantum) {
      this.mode = 'quantum';
      this.topic = doc.quantum.topic;
      this.setupQuantum(doc.quantum, true);
    } else if (doc.relativity) {
      this.mode = 'relativity';
      this.topic = doc.relativity.topic;
    } else {
      this.mode = 'relativity';
      this.topic = 'light-clock';
    }
    this.cached = this.collect();
  }

  private slitSpec(q: QuantumIR) {
    const sl = q.slit ?? {};
    const D = RQ_CONFIG.quantum.doubleSlit;
    return {
      lambdaNm: sl.lambdaNm ?? D.defaultLambdaNm,
      dMm: sl.dMm ?? D.defaultDmm,
      Lm: sl.Lm ?? D.defaultLm,
      slitWidthUm: sl.slitWidthUm ?? D.defaultSlitUm,
      detector: sl.detector === true,
      visibility:
        sl.detector === true
          ? sl.visibility !== undefined && sl.visibility < 1
            ? sl.visibility
            : 0
          : (sl.visibility ?? D.visibilityDefault),
      speedHz: sl.speedHz ?? D.speedDefaultHz,
      seed: sl.seed ?? 1,
    };
  }

  private setupQuantum(q: QuantumIR, force: boolean): void {
    if (q.topic === 'slit') {
      const spec = this.slitSpec(q);
      const key = [
        spec.lambdaNm,
        spec.dMm,
        spec.Lm,
        spec.slitWidthUm,
        spec.visibility,
        spec.seed,
      ].join('|');
      if (force || key !== this.slitKey) {
        this.slitKey = key;
        const lambdaM = spec.lambdaNm * 1e-9;
        const dM = spec.dMm * 1e-3;
        const slitWidthM = spec.slitWidthUm * 1e-6;
        this.sampler = createSlitSampler({
          lambdaM,
          dM,
          Lm: spec.Lm,
          slitWidthM,
          visibility: spec.visibility,
        });
        this.histYMax = this.sampler.yMaxM;
        this.histCounts = new Uint32Array(RQ_CONFIG.quantum.doubleSlit.histogramBins);
        this.rng = createSimRng(spec.seed || 1);
        this.slitSeed = spec.seed || 1;
        this.dots = new Float32Array(RQ_CONFIG.quantum.doubleSlit.maxDots);
        this.dotCount = 0;
        this.totalHits = 0;
        this.hitAccumulator = 0;
        this.cosSum = 0;
      }
    } else if (q.topic === 'orbital') {
      const o = q.orbital ?? {};
      const D = RQ_CONFIG.quantum.hydrogen;
      const n = o.n ?? D.defaultN;
      const l = o.l ?? D.defaultL;
      const m = o.m ?? D.defaultM;
      const seed = o.seed ?? D.seed;
      const count = D.cloudPointsByTier.medium;
      const key = `${n}:${l}:${m}:${seed}`;
      if (force || key !== this.orbitalKey) {
        this.orbitalKey = key;
        const t0 = nowMs();
        const existing =
          this.orbitalCloud && this.orbitalCloud.key === `orb:${n}:${l}:${m}:${count}:${seed}`;
        this.orbitalCloud = sampleOrbitalCloud(n, l, m, count, seed, true);
        this.orbitalCacheHit = existing || false;
        this.orbitalGenerationMs = nowMs() - t0;
      }
    }
  }

  step(dt: number, inputs?: { readonly rng?: SimRng }): StepEvents {
    void inputs;
    this.stepIndex += 1;
    this.timeSec += dt;
    if (!Number.isFinite(dt) || !Number.isFinite(this.timeSec) || this.timeSec > 1e12) {
      this.nonFinite = true;
      return emptyEvents(true);
    }
    if (this.mode === 'quantum' && this.topic === 'slit' && this.doc?.quantum && this.sampler) {
      const spec = this.slitSpec(this.doc.quantum);
      this.hitAccumulator += spec.speedHz * dt;
      let toEmit = Math.floor(this.hitAccumulator);
      this.hitAccumulator -= toEmit;
      // cap per step to avoid long frames at huge rates
      toEmit = Math.min(toEmit, 4000);
      for (let i = 0; i < toEmit; i += 1) {
        const y = sampleSlitY(this.sampler, this.rng);
        this.totalHits += 1;
        const idx = Math.floor(
          (y + this.histYMax) / ((2 * this.histYMax) / this.histCounts.length),
        );
        if (idx >= 0 && idx < this.histCounts.length) {
          this.histCounts[idx] = (this.histCounts[idx] ?? 0) + 1;
        }
        this.cosSum += Math.cos((2 * Math.PI * y) / this.sampler.fringeSpacingM);
        if (this.dotCount < this.dots.length) {
          this.dots[this.dotCount] = y;
          this.dotCount += 1;
        }
      }
    }
    this.cached = this.collect();
    return emptyEvents(this.nonFinite);
  }

  readState(): void {
    // No renderer entity transforms for RQ lab.
  }
  readPreviousState(): void {
    // No renderer entity transforms for RQ lab.
  }
  stepIndexNow(): number {
    return this.stepIndex;
  }
  rngState(): number {
    return this.rng.state();
  }
  snapshot(): Uint8Array {
    const payload: Record<string, unknown> = {
      mode: this.mode,
      topic: this.topic,
      stepIndex: this.stepIndex,
      timeSec: this.timeSec,
      nonFinite: this.nonFinite,
    };
    if (this.mode === 'quantum' && this.topic === 'slit') {
      payload.slit = {
        rngState: this.rng.state(),
        seed: this.slitSeed,
        slitKey: this.slitKey,
        totalHits: this.totalHits,
        dotCount: this.dotCount,
        dots: Array.from(this.dots.subarray(0, this.dotCount)),
        histCounts: Array.from(this.histCounts),
        histYMax: this.histYMax,
        hitAccumulator: this.hitAccumulator,
        cosSum: this.cosSum,
      };
    }
    return new TextEncoder().encode(JSON.stringify(payload));
  }
  restore(bytes: Uint8Array): void {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
      if (typeof parsed.stepIndex === 'number') this.stepIndex = parsed.stepIndex;
      if (typeof parsed.timeSec === 'number') this.timeSec = parsed.timeSec;
      if (typeof parsed.nonFinite === 'boolean') this.nonFinite = parsed.nonFinite;
      if (
        parsed.slit &&
        typeof parsed.slit === 'object' &&
        this.mode === 'quantum' &&
        this.topic === 'slit'
      ) {
        const s = parsed.slit as Record<string, unknown>;
        if (typeof s.rngState === 'number' && typeof s.seed === 'number') {
          this.slitSeed = s.seed;
          this.rng = createSimRng(s.seed);
          this.rng.setState(s.rngState);
        }
        if (typeof s.slitKey === 'string') this.slitKey = s.slitKey;
        if (typeof s.totalHits === 'number') this.totalHits = s.totalHits;
        if (typeof s.histYMax === 'number') this.histYMax = s.histYMax;
        if (typeof s.hitAccumulator === 'number') this.hitAccumulator = s.hitAccumulator;
        if (typeof s.cosSum === 'number') this.cosSum = s.cosSum;
        if (Array.isArray(s.dots)) {
          this.dots = new Float32Array(RQ_CONFIG.quantum.doubleSlit.maxDots);
          const arr = s.dots as number[];
          this.dotCount = Math.min(arr.length, this.dots.length);
          for (let i = 0; i < this.dotCount; i += 1) this.dots[i] = arr[i]!;
        }
        if (Array.isArray(s.histCounts)) {
          const arr = s.histCounts as number[];
          this.histCounts = new Uint32Array(arr.length);
          for (let i = 0; i < arr.length; i += 1) this.histCounts[i] = arr[i]!;
        }
      }
      this.cached = this.collect();
    } catch {
      // ignore corrupt snapshot
    }
  }
  hash(): string {
    const vals: number[] = [this.stepIndex, this.timeSec, this.rng.state()];
    if (this.mode === 'quantum' && this.topic === 'slit') {
      vals.push(this.totalHits, this.dotCount, this.cosSum, this.hitAccumulator);
      for (let i = 0; i < Math.min(16, this.dotCount); i += 1) vals.push(this.dots[i]!);
      for (let i = 0; i < Math.min(16, this.histCounts.length); i += 1)
        vals.push(this.histCounts[i]!);
    }
    return hashState(vals, this.stepIndex);
  }
  dispose(): void {
    this.doc = null;
    this.cached = null;
    this.sampler = null;
    this.orbitalCloud = null;
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    this.doc = doc;
    const nextMode = doc.quantum ? 'quantum' : 'relativity';
    const nextTopic = doc.quantum?.topic ?? doc.relativity?.topic ?? 'light-clock';
    if (nextMode !== this.mode || nextTopic !== this.topic) {
      this.init(doc);
      return;
    }
    if (doc.quantum) {
      if (command?.type === 'rqSetting' && command.key === 'slitReset') {
        if (this.sampler) {
          this.histCounts = new Uint32Array(RQ_CONFIG.quantum.doubleSlit.histogramBins);
          this.rng = createSimRng(this.slitSeed);
          this.dotCount = 0;
          this.totalHits = 0;
          this.hitAccumulator = 0;
          this.cosSum = 0;
        }
      } else if (command?.type === 'rqSetting' && command.key === 'slitSpeedHz') {
        // keep hits, speed only changes emission rate
      } else {
        this.setupQuantum(doc.quantum, false);
      }
    }
    this.cached = this.collect();
  }

  readRqDiagnostics(): RqDiagnostics {
    return this.cached ?? this.collect();
  }

  private collect(): RqDiagnostics {
    const doc = this.doc;
    const base = {
      mode: this.mode,
      topic: this.topic,
      stepIndex: this.stepIndex,
      timeSec: this.timeSec,
      nonFinite: this.nonFinite,
    };
    let rel: RqRelDiagnostics | null = null;
    let slit: RqSlitDiagnostics | null = null;
    let box: RqBoxDiagnostics | null = null;
    let tunneling: RqTunnelDiagnostics | null = null;
    let orbital: RqOrbitalDiagnostics | null = null;
    let balmer: RqBalmerDiagnostics | null = null;
    let photo: RqPhotoDiagnostics | null = null;
    let uncertainty: RqUncertaintyDiagnostics | null = null;
    const relDoc = doc?.relativity;
    const qDoc = doc?.quantum;
    if (relDoc) rel = this.collectRel(relDoc);
    if (qDoc) {
      if (qDoc.topic === 'slit') slit = this.collectSlit(qDoc);
      else if (qDoc.topic === 'box') box = this.collectBox(qDoc);
      else if (qDoc.topic === 'tunneling') tunneling = this.collectTunnel(qDoc);
      else if (qDoc.topic === 'orbital') orbital = this.collectOrbital(qDoc);
      else if (qDoc.topic === 'balmer') balmer = this.collectBalmer(qDoc);
      else if (qDoc.topic === 'photoelectric') photo = this.collectPhoto(qDoc);
      else if (qDoc.topic === 'uncertainty') uncertainty = this.collectUncertainty(qDoc);
    }
    return { ...base, rel, slit, box, tunneling, orbital, balmer, photo, uncertainty };
  }

  private collectRel(r: RelativityIR): RqRelDiagnostics {
    const R = RQ_CONFIG.relativity;
    const beta = Math.max(0, Math.min(R.maxBeta, r.beta ?? R.defaultBeta));
    const gamma = gammaFromBeta(beta);
    const restPeriodSec = lightClockPeriodSec(R.lightClockDm, 0);
    const labPeriodSec = lightClockPeriodSec(R.lightClockDm, beta);
    const period = RQ_CONFIG.relativity.phaseCycleSec;
    const phase = r.phase !== undefined ? r.phase : (((this.timeSec / period) % 1) + 1) % 1;
    const labTimeSec = phase * 10;
    const td = timeDilation(6, beta);
    void td;
    const properTimeSec = labTimeSec / gamma;
    const lc = lengthContraction(R.shipLengthM, beta);
    const probeBeta = Math.max(0, Math.min(R.maxBeta, r.probeBeta ?? R.probeBetaDefault));
    const probeLabBeta = Math.abs(velocityAddScaled(probeBeta, beta));
    const approaching = r.approach !== false;
    const df = dopplerFactor(beta, approaching);
    const restLineNm = RQ_CONFIG.quantum.render.dopplerLineNm;
    const shiftedLineNm = dopplerWavelengthNm(restLineNm, beta, approaching);
    const massKg = r.massKg ?? RQ_CONFIG.constants.mElectron;
    const isElectron = Math.abs(massKg - RQ_CONFIG.constants.mElectron) < 1e-35;
    const pe = momentumEnergy(massKg, beta);
    const me = massEnergyJules(0.001);
    const starLy = r.distanceLy ?? R.twinStarLy;
    const twin = twinJourney(starLy, beta);
    const smooth = smoothTwinJourney(starLy, beta, RQ_CONFIG.relativity.smoothTurnFraction, 400);
    const labElapsed = phase * twin.labYears;
    const smoothPhase = Math.max(0, Math.min(1, phase));
    const smoothElapsed = smoothPhase * smooth.labYears;
    const smoothTraveler = smoothTwinProperAtFraction(
      starLy,
      beta,
      RQ_CONFIG.relativity.smoothTurnFraction,
      smoothPhase,
      RQ_CONFIG.relativity.smoothSteps,
    );
    const twinSimY =
      phase <= 0.5
        ? twin.turnaroundEarthSimultaneousOutboundY
        : twin.turnaroundEarthSimultaneousInboundY;
    const eventT = labElapsed;
    const eventX = twin.travelerPositionLy(eventT);
    const evLab = invariantInterval(eventT / C, eventX) * C * C;
    const evShip = evLab / (gamma * gamma);
    void isElectron;
    return {
      beta,
      gamma,
      clockRate: 1 / gamma,
      restPeriodSec,
      labPeriodSec,
      properTimeSec,
      labTimeSec,
      properLengthM: R.shipLengthM,
      labLengthM: lc.labLengthM,
      transverseLengthM: lc.transverseLengthM,
      probeBeta,
      probeLabBeta,
      dopplerFactor: df,
      shiftedLineNm,
      restLineNm,
      momentumKgMps: pe.momentumKgMps,
      totalEnergyJ: pe.totalEnergyJ,
      kineticEnergyJ: pe.kineticEnergyJ,
      restEnergyJ: pe.restEnergyJ,
      massEnergyJ: me.energyJ,
      tntKg: me.tntKg,
      intervalLab: evLab,
      intervalShip: evShip,
      aberrationCos: aberrationCosTheta(0, beta),
      phase,
      twinEarthYears: labElapsed,
      twinTravelerYears: twin.properTimeAt(labElapsed),
      twinTravelerPositionLy: eventX,
      twinEarthSimultaneousY: twinSimY,
      twinSimJumpYears: twin.simultaneousJumpYears,
      twinSmoothTravelerYears: smoothTraveler,
      twinSmoothLabYears: smoothElapsed,
      twinLabTotalYears: twin.labYears,
      twinStarLy: starLy,
    };
  }

  private collectSlit(q: QuantumIR): RqSlitDiagnostics {
    const spec = this.slitSpec(q);
    const lambdaM = spec.lambdaNm * 1e-9;
    const dM = spec.dMm * 1e-3;
    const fringeSpacingM = doubleSlitFringeSpacingM(lambdaM, dM, spec.Lm);
    const counts = this.histCounts;
    const binWidth = (2 * this.histYMax) / counts.length;
    const centers = new Float64Array(counts.length);
    for (let i = 0; i < counts.length; i += 1) centers[i] = -this.histYMax + (i + 0.5) * binWidth;
    const measuredVis =
      this.totalHits > 0 ? Math.min(1, Math.abs((2 * this.cosSum) / this.totalHits)) : 0;
    return {
      lambdaNm: spec.lambdaNm,
      dMm: spec.dMm,
      Lm: spec.Lm,
      slitWidthUm: spec.slitWidthUm,
      detector: spec.detector,
      visibility: spec.visibility,
      speedHz: spec.speedHz,
      seed: spec.seed,
      fringeSpacingM,
      totalHits: this.totalHits,
      dotCount: this.dotCount,
      dots: this.dots.subarray(0, this.dotCount),
      histogramCounts: counts,
      histogramCenters: centers,
      yMaxM: this.histYMax,
      measuredVisibility: measuredVis,
      measuredFringeSpacingM: fringeSpacingFromHistogram(counts, binWidth),
      validFringeRegime: dM > lambdaM * 2,
      deBroglieNm: electronWavelengthM(100) * 1e9,
    };
  }

  private collectBox(q: QuantumIR): RqBoxDiagnostics {
    const B = RQ_CONFIG.quantum.box;
    const b = q.box ?? {};
    const lengthNm = b.lengthNm ?? B.defaultLnm;
    const lengthM = lengthNm * 1e-9;
    const n = Math.max(B.minN, Math.min(B.maxN, Math.round(b.n ?? B.defaultN)));
    const energiesEv: number[] = [];
    for (let k = 1; k <= B.maxN; k += 1) energiesEv.push(boxEnergyEv(k, lengthM));
    const phaseRad =
      (b.phase ?? 0) +
      (this.timeSec * (2 * Math.PI)) /
        Math.max(1e-6, boxSuperpositionPeriodSec(1, 2, lengthM) * 1e15);
    const beat = boxSuperpositionPeriodSec(1, 2, lengthM);
    return {
      lengthNm,
      n,
      energiesEv,
      nodesM: boxNodes(n, lengthM),
      superpose: b.superpose === true,
      phaseRad,
      beatPeriodSec: beat,
      timeSlowFactor: B.timeSlowFactor,
      photon21Ev: energiesEv[1]! - energiesEv[0]!,
      photon21Nm:
        ((RQ_CONFIG.constants.h * C) /
          ((energiesEv[1]! - energiesEv[0]!) * RQ_CONFIG.constants.e)) *
        1e9,
    };
  }

  private collectTunnel(q: QuantumIR): RqTunnelDiagnostics {
    const T = RQ_CONFIG.quantum.tunneling;
    const t = q.tunneling ?? {};
    const energyEv = t.energyEv ?? T.defaultEev;
    const barrierEv = t.barrierEv ?? T.defaultV0ev;
    const widthNm = t.widthNm ?? T.defaultAnm;
    return {
      energyEv,
      barrierEv,
      widthNm,
      kappaPerM: tunnelingKappaPerM(barrierEv, energyEv),
      transmissionApprox: tunnelingApprox(barrierEv, energyEv, widthNm * 1e-9),
      transmissionExact: tunnelingExact(barrierEv, energyEv, widthNm * 1e-9),
    };
  }

  private collectOrbital(q: QuantumIR): RqOrbitalDiagnostics {
    const H = RQ_CONFIG.quantum.hydrogen;
    const o = q.orbital ?? {};
    const n = o.n ?? H.defaultN;
    const l = o.l ?? H.defaultL;
    const m = o.m ?? H.defaultM;
    const seed = o.seed ?? H.seed;
    const key = `${n}:${l}:${m}:${seed}`;
    const label =
      H.states.find((st) => st.n === n && st.l === l && st.m === m)?.label ??
      `${String(n)}${['s', 'p', 'd'][l] ?? '?'}${m !== 0 ? ` m=${m}` : ''}`;
    let cloud = this.orbitalCloud;
    // ensure cloud matches current doc (e.g. after command update)
    if (!cloud || this.orbitalKey !== key) {
      const t0 = nowMs();
      const expectedKey = `orb:${n}:${l}:${m}:${H.cloudPointsByTier.medium}:${seed}`;
      const wasCached = cloud?.key === expectedKey;
      cloud = sampleOrbitalCloud(n, l, m, H.cloudPointsByTier.medium, seed, true);
      this.orbitalCloud = cloud;
      this.orbitalKey = key;
      this.orbitalCacheHit = wasCached;
      this.orbitalGenerationMs = nowMs() - t0;
    }
    const profile = radialProfile(n, l);
    return {
      n,
      l,
      m,
      label,
      seed,
      cloud,
      meanRA0: cloud.meanRA0,
      fractionInsideA0: cloud.fractionInsideA0,
      peakRA0: profile.peakRA0,
      energyEv: hydrogenEnergyEv(n),
      generationMs: this.orbitalGenerationMs,
      cacheHit: this.orbitalCacheHit,
    };
  }

  private collectBalmer(q: QuantumIR): RqBalmerDiagnostics {
    const b = q.balmer ?? {};
    const nLower = b.nLower ?? 2;
    const nUpper = b.nUpper ?? 3;
    const lines: {
      nUpper: number;
      nLower: number;
      wavelengthNm: number;
      energyEv: number;
      visible: boolean;
    }[] = [];
    for (const upper of [3, 4, 5, 6]) {
      const wl = balmerWavelengthNm(upper, 2);
      lines.push({
        nUpper: upper,
        nLower: 2,
        wavelengthNm: wl,
        energyEv: photonEnergyEv(wl),
        visible: wl >= 380 && wl <= 750,
      });
    }
    const selectedNm = balmerWavelengthNm(Math.max(nUpper, nLower + 1), nLower);
    return {
      nUpper,
      nLower,
      lines,
      selectedNm,
      selectedEnergyEv: photonEnergyEv(selectedNm),
    };
  }

  private collectPhoto(q: QuantumIR): RqPhotoDiagnostics {
    const P = RQ_CONFIG.quantum.photoelectric;
    const ph = q.photoelectric ?? {};
    const metal = (ph.metal ?? P.defaultMetal) as RQMetal;
    const workFunctionEv = P.metals[metal];
    const lambdaNm = ph.lambdaNm ?? P.defaultLambdaNm;
    const intensity = ph.intensity ?? P.defaultIntensity;
    const hf = photonEnergyEv(lambdaNm);
    const kMax = maxPhotoelectronEv(workFunctionEv, lambdaNm);
    const emitting = kMax > 0;
    return {
      metal,
      workFunctionEv,
      lambdaNm,
      intensity,
      photonEnergyEv: hf,
      kMaxEv: kMax,
      stoppingV: stoppingPotentialV(workFunctionEv, lambdaNm),
      thresholdWavelengthNm: thresholdWavelengthNm(workFunctionEv),
      emitting,
      countRate: emitting ? intensity * P.intensityToCountScale : 0,
    };
  }

  private collectUncertainty(q: QuantumIR): RqUncertaintyDiagnostics {
    const U = RQ_CONFIG.quantum.uncertainty;
    const u = q.uncertainty ?? {};
    const sigmaXPm = u.sigmaXPm ?? U.defaultSigmaPm;
    const sigmaXM = sigmaXPm * 1e-12;
    const hist = sampleMomentumHistogram(sigmaXM, 2025);
    return {
      sigmaXPm,
      deltaXM: hist.analytic.deltaXM,
      deltaPM: hist.analytic.deltaPM,
      productJ: hist.productJ,
      minProductJ: hist.analytic.minProductJ,
      aboveMinimum: hist.analytic.aboveMinimum,
      sigmaMeasuredPM: hist.sigmaMeasuredPM,
      momentumCounts: hist.counts,
      momentumCenters: hist.centers,
      momentumBinWidth: hist.binWidth,
    };
  }
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
