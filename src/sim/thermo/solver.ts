import { THERMO_CONFIG, type GasSpeciesId, type MaterialId } from '../../config/thermo';
import { hashState } from '../hash';
import { normalizeCycleParams, solveCycle, type CycleResult } from './cycles';
import { GasBox, type GasDiagnostics, type GasBoxSpec } from './gas';
import {
  ConductionRod,
  type ConductionSpec,
  newtonCoolingStep,
  phaseStateFromEnergy,
  radiationPowerW,
  wienPeakM,
  wienPeakNm,
  type ConductionDiagnostics,
  type PhaseState,
} from './heat';
import type { SimCommand } from '../commands';
import type { SceneDocument, ThermoEnvIR } from '../ir';
import type { Solver, StepEvents } from '../solvers';

export interface RadiationDiagnostics {
  readonly mode: 'stefan' | 'cooling';
  readonly emissivity: number;
  readonly areaM2: number;
  readonly tempK: number;
  readonly envK: number;
  readonly coolingK: number;
  readonly powerW: number;
  readonly wienPeakM: number;
  readonly wienPeakNm: number;
  readonly falseColor: boolean;
  readonly timeSec: number;
}

export interface ThermoDiagnostics {
  readonly mode: ThermoEnvIR['mode'];
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly nonFinite: boolean;
  readonly stepMs: number;
  readonly gas: GasDiagnostics | null;
  readonly cycle: (CycleResult & { readonly phase: number }) | null;
  readonly conduction: ConductionDiagnostics | null;
  readonly radiation: RadiationDiagnostics | null;
  readonly phase: PhaseState | null;
}

function emptyEvents(nonFinite: boolean): StepEvents {
  return {
    contacts: [],
    jointBreaks: [],
    sleeps: [],
    wakes: [],
    missionSignals: {},
    nonFinite: nonFinite ? ['thermo'] : [],
  };
}

export class ThermoSolver implements Solver {
  readonly id = 'thermo';
  private doc: SceneDocument | null = null;
  private mode: ThermoEnvIR['mode'] = 'gas';
  private gas: GasBox | null = null;
  private rod: ConductionRod | null = null;
  private stepIndex = 0;
  private timeSec = 0;
  private cyclePhase = 0;
  private radTempK: number = THERMO_CONFIG.radiation.defaultTempK;
  private radTime = 0;
  private phaseEnergyJ: number = 0;
  private cached: ThermoDiagnostics | null = null;
  private stepEvents: string[] = [];

  init(doc: SceneDocument): void {
    this.doc = doc;
    this.mode = doc.thermo?.mode ?? 'gas';
    this.stepIndex = 0;
    this.timeSec = 0;
    this.cyclePhase = 0;
    this.gas = null;
    this.rod = null;
    this.cached = null;
    this.stepEvents = [];
    if (this.mode === 'gas') {
      this.gas = new GasBox(this.gasSpec(doc));
    } else if (this.mode === 'conduction') {
      this.rod = new ConductionRod(this.rodSpec(doc));
    } else if (this.mode === 'radiation') {
      const r = doc.thermo?.radiation;
      this.radTempK = r?.tempK ?? THERMO_CONFIG.radiation.defaultTempK;
      this.radTime = 0;
    } else if (this.mode === 'phase') {
      this.phaseEnergyJ = doc.thermo?.phase?.energyJ ?? 0;
    }
    this.cached = this.collect(0);
  }

  private gasSpec(doc: SceneDocument): GasBoxSpec {
    const g = doc.thermo?.gas;
    return {
      particleCount: g?.particleCount,
      species: (g?.species as GasSpeciesId | undefined) ?? THERMO_CONFIG.gas.defaultSpecies,
      temperatureK: g?.temperatureK,
      moles: g?.moles,
      volumeM3: g?.volumeM3,
      pistonMode: g?.pistonMode,
      wallMode: g?.wallMode,
      targetTemperatureK: g?.targetTemperatureK,
      pistonSpeedMps: g?.pistonSpeedMps,
      collisions: g?.collisions,
      seed: g?.seed,
    };
  }

  private rodSpec(doc: SceneDocument): Partial<ConductionSpec> {
    const c = doc.thermo?.conduction;
    return {
      material: c?.material as MaterialId | undefined,
      nodes: c?.nodes,
      lengthM: c?.lengthM,
      areaM2: c?.areaM2,
      hotK: c?.hotK,
      coldK: c?.coldK,
    };
  }

  step(dt: number): StepEvents {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.stepIndex += 1;
    if (this.mode === 'gas' && this.gas) {
      this.gas.step(safeDt);
      this.timeSec = this.gas.diagnostics().timeSec;
    } else if (this.mode === 'cycles') {
      this.timeSec += safeDt;
      const period = THERMO_CONFIG.cycles.cyclePeriodSec;
      this.cyclePhase = (this.timeSec / period) % 1;
    } else if (this.mode === 'conduction' && this.rod) {
      this.rod.step(safeDt);
      this.timeSec = this.rod.diagnostics().timeSec;
    } else if (this.mode === 'radiation') {
      const r = this.doc?.thermo?.radiation;
      const mode = r?.mode ?? 'stefan';
      this.radTime += safeDt;
      if (mode === 'cooling') {
        this.radTempK = newtonCoolingStep(
          this.radTempK,
          r?.envK ?? THERMO_CONFIG.radiation.defaultEnvK,
          r?.coolingK ?? THERMO_CONFIG.radiation.defaultCoolingK,
          safeDt,
        );
      }
      this.timeSec = this.radTime;
    } else if (this.mode === 'phase') {
      const ph = this.doc?.thermo?.phase;
      const power = ph?.heaterPowerW ?? THERMO_CONFIG.phase.defaultPowerW;
      const mass = ph?.massKg ?? THERMO_CONFIG.phase.massKg;
      const max = phaseStateFromEnergy(mass, Number.MAX_VALUE).totalEnergyJ;
      this.phaseEnergyJ = Math.min(
        max,
        this.phaseEnergyJ + power * safeDt * THERMO_CONFIG.phase.timeWarp,
      );
      this.timeSec += safeDt;
    }
    const stepMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
    this.cached = { ...this.collect(stepMs), stepIndex: this.stepIndex };
    return emptyEvents(this.cached.nonFinite);
  }

  private collect(stepMs: number): ThermoDiagnostics {
    const doc = this.doc;
    let gas: GasDiagnostics | null = null;
    let cycle: (CycleResult & { readonly phase: number }) | null = null;
    let conduction: ConductionDiagnostics | null = null;
    let radiation: RadiationDiagnostics | null = null;
    let phase: PhaseState | null = null;
    if (this.mode === 'gas' && this.gas) {
      gas = this.gas.diagnostics(stepMs, this.stepIndex);
    } else if (this.mode === 'cycles') {
      const params = normalizeCycleParams(doc?.thermo?.cycle ?? {});
      cycle = { ...solveCycle(params), phase: this.cyclePhase };
    } else if (this.mode === 'conduction' && this.rod) {
      conduction = this.rod.diagnostics(stepMs);
    } else if (this.mode === 'radiation') {
      const r = doc?.thermo?.radiation;
      const emissivity = Math.max(
        0,
        Math.min(1, r?.emissivity ?? THERMO_CONFIG.radiation.defaultEmissivity),
      );
      const area = r?.areaM2 ?? THERMO_CONFIG.radiation.defaultAreaM2;
      const envK = r?.envK ?? THERMO_CONFIG.radiation.defaultEnvK;
      const tempK = Math.max(1, this.radTempK);
      const powerW = radiationPowerW(emissivity, area, tempK, envK);
      radiation = {
        mode: r?.mode ?? 'stefan',
        emissivity,
        areaM2: area,
        tempK,
        envK,
        coolingK: r?.coolingK ?? THERMO_CONFIG.radiation.defaultCoolingK,
        powerW,
        wienPeakM: wienPeakM(tempK),
        wienPeakNm: wienPeakNm(tempK),
        falseColor: true,
        timeSec: this.radTime,
      };
    } else if (this.mode === 'phase') {
      const mass = doc?.thermo?.phase?.massKg ?? THERMO_CONFIG.phase.massKg;
      phase = phaseStateFromEnergy(mass, this.phaseEnergyJ);
    }
    const nonFinite =
      (gas?.nonFinite ?? false) ||
      (conduction?.nonFinite ?? false) ||
      (cycle?.nonFinite ?? false) ||
      (radiation !== null && !Number.isFinite(radiation.powerW + radiation.tempK)) ||
      (phase !== null && !Number.isFinite(phase.tempC + phase.energyJ));
    return {
      mode: this.mode,
      stepIndex: this.stepIndex,
      timeSec: this.mode === 'gas' && gas ? gas.timeSec : this.timeSec,
      nonFinite,
      stepMs,
      gas,
      cycle,
      conduction,
      radiation,
      phase,
    };
  }

  readState(out: Float64Array): void {
    out.fill(0);
  }
  readPreviousState(out: Float64Array): void {
    out.fill(0);
  }
  stepIndexNow(): number {
    return this.stepIndex;
  }
  rngState(): number {
    return 1;
  }
  snapshot(): Uint8Array {
    if (this.mode === 'gas' && this.gas) {
      const gasBytes = this.gas.snapshotBytes();
      const out = new Uint8Array(16 + gasBytes.length);
      const head = new Float64Array(out.buffer, 0, 2);
      head[0] = this.stepIndex;
      head[1] = this.timeSec;
      out.set(gasBytes, 16);
      return out;
    }
    const state: Record<string, unknown> = {
      stepIndex: this.stepIndex,
      timeSec: this.timeSec,
      cyclePhase: this.cyclePhase,
      radTempK: this.radTempK,
      radTime: this.radTime,
      phaseEnergyJ: this.phaseEnergyJ,
      rod: this.rod?.snapshotState() ?? null,
    };
    return new TextEncoder().encode(JSON.stringify(state));
  }
  restore(bytes: Uint8Array): void {
    if (this.mode === 'gas' && this.gas) {
      if (bytes.length > 16) {
        const copy = bytes.slice();
        const head = new Float64Array(copy.buffer, 0, 2);
        this.stepIndex = Math.round(head[0] ?? 0);
        this.timeSec = head[1] ?? 0;
        this.gas.restoreBytes(copy.subarray(16));
      } else {
        this.gas.restoreBytes(bytes);
      }
      this.cached = { ...this.collect(0), stepIndex: this.stepIndex };
      return;
    }
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
        stepIndex?: number;
        timeSec?: number;
        cyclePhase?: number;
        radTempK?: number;
        radTime?: number;
        phaseEnergyJ?: number;
        rod?: { profile?: number[]; timeSec?: number; energyInJ?: number; energyOutJ?: number };
      };
      if (typeof parsed.stepIndex === 'number') this.stepIndex = parsed.stepIndex;
      if (typeof parsed.timeSec === 'number') this.timeSec = parsed.timeSec;
      if (typeof parsed.cyclePhase === 'number') this.cyclePhase = parsed.cyclePhase;
      if (typeof parsed.radTempK === 'number') this.radTempK = parsed.radTempK;
      if (typeof parsed.radTime === 'number') this.radTime = parsed.radTime;
      if (typeof parsed.phaseEnergyJ === 'number') this.phaseEnergyJ = parsed.phaseEnergyJ;
      if (parsed.rod && this.rod) this.rod.restoreState(parsed.rod);
      this.cached = { ...this.collect(0), stepIndex: this.stepIndex };
    } catch {
      // ignore corrupt snapshot
    }
  }
  hash(): string {
    if (this.mode === 'gas' && this.gas) return this.gas.hash(this.stepIndex);
    const vals = [
      this.stepIndex,
      this.timeSec,
      this.cyclePhase,
      this.radTempK,
      this.phaseEnergyJ,
      ...(this.rod ? Array.from(this.rod.profile()).slice(0, 8) : []),
    ];
    return hashState(vals, this.stepIndex);
  }
  dispose(): void {
    this.gas = null;
    this.rod = null;
    this.doc = null;
    this.cached = null;
  }
  readThermoDiagnostics(): ThermoDiagnostics | null {
    return this.cached ?? this.collect(0);
  }
  drainEvents(): string[] {
    const e = this.stepEvents;
    this.stepEvents = [];
    return e;
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    const prevMode = this.mode;
    this.doc = doc;
    this.mode = doc.thermo?.mode ?? 'gas';
    if (prevMode !== this.mode) {
      this.init(doc);
      return;
    }
    if (this.mode === 'gas' && this.gas) {
      if (command?.type === 'thermoSetting' && command.key === 'gasReset') {
        this.gas.setSpec(this.gasSpec(doc));
        this.gas.reset();
      } else if (command?.type === 'thermoSetting' && command.key === 'gasFreeExpansion') {
        this.gas.expandTo(true);
      } else {
        this.gas.setSpec(this.gasSpec(doc));
      }
    } else if (this.mode === 'conduction' && this.rod) {
      if (command?.type === 'thermoSetting' && command.key === 'conductionReset') {
        this.rod.setSpec(this.rodSpec(doc));
        this.rod.resetProfile();
      } else {
        this.rod.setSpec(this.rodSpec(doc));
      }
    } else if (this.mode === 'radiation') {
      const r = doc.thermo?.radiation;
      if (command?.type === 'thermoSetting' && command.key === 'radiationTempK') {
        this.radTempK = r?.tempK ?? this.radTempK;
        this.radTime = 0;
      }
    } else if (this.mode === 'phase') {
      const ph = doc.thermo?.phase;
      if (command?.type === 'thermoSetting' && command.key === 'phaseReset') {
        this.phaseEnergyJ = 0;
      } else if (command?.type === 'thermoSetting' && command.key === 'phaseEnergyJ') {
        this.phaseEnergyJ = ph?.energyJ ?? this.phaseEnergyJ;
      }
    } else if (this.mode === 'cycles') {
      this.timeSec = 0;
      this.cyclePhase = 0;
    }
    this.cached = { ...this.collect(0), stepIndex: this.stepIndex };
  }
}
