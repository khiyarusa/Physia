import { ELECTRICITY_CONFIG } from '../../config/electricity';
import { STATE_STRIDE } from '../solvers';
import { fieldSampleAt } from './fields';
import {
  coilMagnetAt,
  DCMachine,
  defaultMachineParams,
  transformerSolve,
  type CoilMagnetState,
  type DCMachineParams,
  type DCMachineState,
  type TransformerResult,
} from './induction';
import {
  advanceLorentz,
  cyclotronPeriod,
  cyclotronRadius,
  driftVelocityEcrossB,
  hashParticle,
  kineticEnergyJ,
  lorentzParams,
  speedOf,
  velocitySelectorPassSpeed,
  type LorentzFields,
  type LorentzParticle,
} from './lorentz';
import { CircuitSimulator, type CircuitSnapshot } from './mna';
import type { SimCommand } from '../commands';
import type { SceneDocument, Vec3, Vec4 } from '../ir';
import type { ElectricityEnvIR, FieldsIR, MagnetIR } from '../ir';
import type { Solver, StepEvents } from '../solvers';

export interface FieldsDiagnostics {
  readonly count: number;
  readonly probe: {
    readonly xM: number;
    readonly yM: number;
    readonly ex: number;
    readonly ey: number;
    readonly ez: number;
    readonly potentialV: number;
    readonly magnitudeE: number;
    readonly capped: boolean;
    readonly testChargeC: number;
    readonly forceX: number;
    readonly forceY: number;
    readonly forceMagnitude: number;
  };
  readonly showLines: boolean;
  readonly showEquipotentials: boolean;
  readonly showVectors: boolean;
  readonly nonFinite: boolean;
}

export interface LorentzDiagnostics {
  readonly particle: 'proton' | 'electron';
  readonly chargeC: number;
  readonly massKg: number;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly speedMps: number;
  readonly energyJ: number;
  readonly fields: LorentzFields;
  readonly radiusAnalyticM: number;
  readonly radiusMeasuredM: number;
  readonly periodS: number;
  readonly energyDriftRel: number;
  readonly timeWarpFactor: number;
  readonly simTimeSec: number;
  readonly trail: readonly Vec3[];
  readonly steps: number;
  readonly hash: string;
  readonly selectorPassSpeedMps: number;
  readonly helixPitchM: number;
  readonly driftVelocity: Vec3;
  readonly nonFinite: boolean;
}

export interface InductionSample {
  readonly t: number;
  readonly fluxWb: number;
  readonly emfV: number;
  readonly currentA: number;
}

export interface InductionDiagnostics {
  readonly kind: 'coil' | 'transformer';
  readonly timeSec: number;
  readonly coil: CoilMagnetState | null;
  readonly coilParams: {
    readonly turns: number;
    readonly areaM2: number;
    readonly magnetMomentAm2: number;
    readonly speedMps: number;
    readonly loadOhm: number;
    readonly circuitOpen: boolean;
  } | null;
  readonly samples: readonly InductionSample[];
  readonly transformer: TransformerResult | null;
  readonly transformerInput: {
    readonly primaryTurns: number;
    readonly secondaryTurns: number;
    readonly primaryVoltageV: number;
    readonly loadOhm: number;
    readonly lossy: boolean;
    readonly sourceType: 'ac' | 'dc';
    readonly frequencyHz: number;
  } | null;
  readonly instantaneous: {
    readonly primaryV: number;
    readonly secondaryV: number;
  } | null;
  readonly nonFinite: boolean;
}

export interface MachineParamsView {
  readonly kind: 'motor' | 'generator';
  readonly voltageV: number;
  readonly driveSpeed: number;
  readonly loadTorque: number;
  readonly loadResistanceOhm: number;
  readonly ke: number;
  readonly kt: number;
  readonly armatureResistance: number;
  readonly inertiaKgM2: number;
  readonly damping: number;
}

export interface MachineDiagnostics {
  readonly kind: 'motor' | 'generator';
  readonly state: DCMachineState;
  readonly params: MachineParamsView;
  readonly nonFinite: boolean;
}

export interface MagnetDiagnostics {
  readonly sources: number;
  readonly lorentz: LorentzDiagnostics | null;
  readonly hall: {
    readonly currentA: number;
    readonly magneticFieldT: number;
    readonly density: number;
    readonly thicknessM: number;
    readonly voltageV: number;
    readonly carrierSign: 'negative' | 'positive';
  } | null;
  readonly nonFinite: boolean;
}

export interface ElectricityDiagnostics {
  readonly mode: ElectricityEnvIR['mode'];
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly nonFinite: boolean;
  readonly stepMs: number;
  readonly circuit: CircuitSnapshot | null;
  readonly fields: FieldsDiagnostics | null;
  readonly magnet: MagnetDiagnostics | null;
  readonly induction: InductionDiagnostics | null;
  readonly machine: MachineDiagnostics | null;
}

function emptyEvents(nonFinite: boolean): StepEvents {
  return {
    contacts: [],
    jointBreaks: [],
    sleeps: [],
    wakes: [],
    missionSignals: {},
    nonFinite: nonFinite ? ['electricity'] : [],
  };
}

function vec3(value: unknown, fallback: Vec3): Vec3 {
  if (Array.isArray(value) && value.length === 3 && value.every((v) => typeof v === 'number')) {
    return [value[0], value[1], value[2]] as Vec3;
  }
  return fallback;
}

function quatFromAxisX(): Vec4 {
  return [0, 0, 0, 1];
}

export class ElectricitySolver implements Solver {
  readonly id = 'electricity';
  private doc: SceneDocument | null = null;
  private mode: ElectricityEnvIR['mode'] = 'circuit';
  private circuit: CircuitSimulator | null = null;
  private fieldsDiag: FieldsDiagnostics | null = null;
  private lorentzDiag: LorentzDiagnostics | null = null;
  private inductionDiag: InductionDiagnostics | null = null;
  private machineDiag: MachineDiagnostics | null = null;
  private machine: DCMachine | null = null;
  private machineParams: DCMachineParams | null = null;
  private lorentzParticle: LorentzParticle | null = null;
  private lorentzFields: LorentzFields | null = null;
  private lorentzTrail: Vec3[] = [];
  private lorentzSteps = 0;
  private lorentzSimTime = 0;
  private lorentzDtStep = 1e-9;
  private lorentzParticleType: 'proton' | 'electron' = 'proton';
  private energy0 = 0;
  private inductionTime = 0;
  private inductionSamples: InductionSample[] = [];
  private cached: ElectricityDiagnostics | null = null;
  private previous = new Float64Array(0);
  private current = new Float64Array(0);
  private stepIndex = 0;
  private stepEvents: string[] = [];

  init(doc: SceneDocument): void {
    this.doc = doc;
    this.previous = new Float64Array(doc.entities.length * STATE_STRIDE);
    this.current = new Float64Array(doc.entities.length * STATE_STRIDE);
    this.stepIndex = 0;
    this.mode = doc.electricity?.mode ?? 'circuit';
    this.circuit = null;
    this.fieldsDiag = null;
    this.lorentzDiag = null;
    this.inductionDiag = null;
    this.machineDiag = null;
    this.machine = null;
    this.machineParams = null;
    this.lorentzParticle = null;
    this.lorentzFields = null;
    this.lorentzTrail = [];
    this.lorentzSteps = 0;
    this.lorentzSimTime = 0;
    this.inductionTime = 0;
    this.inductionSamples = [];
    this.cached = null;
    if (this.mode === 'circuit') {
      this.circuit = new CircuitSimulator(doc);
    } else if (this.mode === 'fields') {
      this.rebuildFields();
    } else if (this.mode === 'magnet') {
      this.rebuildMagnet();
    } else if (this.mode === 'induction') {
      this.inductionSamples = [];
      this.inductionDiag = this.buildInduction(0);
    } else if (this.mode === 'machine') {
      this.rebuildMachine(true);
    }
    this.cached = this.collectDiagnostics(0);
    this.writeState(this.previous);
    this.writeState(this.current);
  }

  private writeState(out: Float64Array): void {
    // Electricity lab has no physics entities; state lives in diagnostics/state snapshot.
    if (out.length === 0) return;
    out.fill(0);
    if (this.lorentzParticle) {
      const base = 0;
      if (out.length >= 6) {
        out[base] = this.lorentzParticle.position[0];
        out[base + 1] = this.lorentzParticle.position[1];
        out[base + 2] = this.lorentzParticle.position[2];
        out[base + 3] = this.lorentzParticle.velocity[0];
        out[base + 4] = this.lorentzParticle.velocity[1];
        out[base + 5] = this.lorentzParticle.velocity[2];
      }
    }
  }

  private rebuildFields(): void {
    const env = this.doc?.electricity;
    const fields: FieldsIR | undefined = env?.fields;
    if (!fields) {
      this.fieldsDiag = null;
      return;
    }
    const probeX = fields.probe?.xM ?? ELECTRICITY_CONFIG.fields.probeDefault.xM;
    const probeY = fields.probe?.yM ?? ELECTRICITY_CONFIG.fields.probeDefault.yM;
    const sample = fieldSampleAt(fields.sources, probeX, probeY, 0);
    const testCharge = fields.testChargeC ?? ELECTRICITY_CONFIG.fields.testChargeC;
    const magnitudeE = Math.hypot(sample.ex, sample.ey, sample.ez);
    const forceX = sample.ex * testCharge;
    const forceY = sample.ey * testCharge;
    const forceMagnitude = magnitudeE * Math.abs(testCharge);
    const nonFinite = !Number.isFinite(
      sample.ex + sample.ey + sample.ez + sample.potentialV + magnitudeE + forceMagnitude,
    );
    this.fieldsDiag = {
      count: fields.sources.length,
      probe: {
        xM: probeX,
        yM: probeY,
        ex: sample.ex,
        ey: sample.ey,
        ez: sample.ez,
        potentialV: sample.potentialV,
        magnitudeE,
        capped: sample.capped,
        testChargeC: testCharge,
        forceX,
        forceY,
        forceMagnitude,
      },
      showLines: fields.showLines !== false,
      showEquipotentials: fields.showEquipotentials === true,
      showVectors: fields.showVectors !== false,
      nonFinite,
    };
  }

  private rebuildMagnet(): void {
    const env = this.doc?.electricity;
    const magnet: MagnetIR | undefined = env?.magnet;
    const lorentz = magnet?.lorentz;
    if (!lorentz) {
      this.lorentzParticle = null;
      this.lorentzFields = null;
      this.lorentzDiag = null;
      return;
    }
    this.lorentzParticleType = lorentz.particle;
    const { chargeC, massKg } = lorentzParams(lorentz.particle);
    const cfg = ELECTRICITY_CONFIG.lorentz;
    const preset = lorentz.preset ?? 'cyclotron';
    const speed = Math.max(1, lorentz.speedMps ?? cfg.defaultProtonSpeed);
    let magnetic: Vec3 = vec3(lorentz.magneticField, [0, 0, 0]);
    let electric: Vec3 = vec3(lorentz.electricField, [0, 0, 0]);
    const hasExplicitB = magnetic[0] ** 2 + magnetic[1] ** 2 + magnetic[2] ** 2 > 0;
    const hasExplicitE = electric[0] ** 2 + electric[1] ** 2 + electric[2] ** 2 > 0;
    if (preset === 'selector') {
      if (!hasExplicitB) magnetic = [0, 0, cfg.selectorB];
      if (!hasExplicitE) electric = [0, cfg.selectorE, 0];
    } else if (preset === 'helix') {
      if (!hasExplicitB) magnetic = [cfg.defaultProtonB, 0, 0];
    } else {
      if (!hasExplicitB) {
        const bMag = lorentz.particle === 'electron' ? cfg.defaultElectronB : cfg.defaultProtonB;
        magnetic = [0, 0, bMag];
      }
    }
    this.lorentzFields = { electric, magnetic };
    const bMag = Math.hypot(...magnetic);
    const angleDeg = lorentz.angleDeg ?? 0;
    const angle = (angleDeg * Math.PI) / 180;
    let position: Vec3 = [0, 0, 0];
    let velocity: Vec3 = [speed, 0, 0];
    let dtStep: number;
    if (preset === 'selector') {
      position = [-0.2, 0, 0];
      velocity = [speed, 0, 0];
      dtStep = 0.4 / speed / 120;
    } else if (preset === 'helix') {
      const r = cyclotronRadius(chargeC, massKg, speed * Math.sin(angle), bMag);
      const desiredVelocity: Vec3 = [speed * Math.cos(angle), 0, -speed * Math.sin(angle)];
      velocity = desiredVelocity;
      // Place start opposite the initial magnetic force so the orbit centres on the origin.
      const vmB: Vec3 = [
        velocity[1] * magnetic[2] - velocity[2] * magnetic[1],
        velocity[2] * magnetic[0] - velocity[0] * magnetic[2],
        velocity[0] * magnetic[1] - velocity[1] * magnetic[0],
      ];
      const fMag = Math.hypot(vmB[0], vmB[1], vmB[2]);
      if (fMag > 1e-30 && Number.isFinite(r)) {
        const sign = chargeC >= 0 ? 1 : -1;
        position = [
          (-r * sign * vmB[0]) / fMag,
          (-r * sign * vmB[1]) / fMag,
          (-r * sign * vmB[2]) / fMag,
        ];
      } else {
        position = [0, r, 0];
      }
      const period = cyclotronPeriod(chargeC, massKg, bMag);
      dtStep = period / 90;
    } else {
      const r = cyclotronRadius(chargeC, massKg, speed, bMag);
      velocity = [speed, 0, 0];
      const vmB: Vec3 = [
        velocity[1] * magnetic[2] - velocity[2] * magnetic[1],
        velocity[2] * magnetic[0] - velocity[0] * magnetic[2],
        velocity[0] * magnetic[1] - velocity[1] * magnetic[0],
      ];
      const fMag = Math.hypot(vmB[0], vmB[1], vmB[2]);
      if (fMag > 1e-30 && Number.isFinite(r)) {
        const sign = chargeC >= 0 ? 1 : -1;
        position = [
          (-r * sign * vmB[0]) / fMag,
          (-r * sign * vmB[1]) / fMag,
          (-r * sign * vmB[2]) / fMag,
        ];
      } else {
        position = [0, r, 0];
      }
      const period = cyclotronPeriod(chargeC, massKg, bMag);
      dtStep = period / 90;
    }
    this.lorentzParticle = { chargeC, massKg, position, velocity };
    this.lorentzTrail = [[position[0], position[1], position[2]]];
    this.lorentzSteps = 0;
    this.lorentzSimTime = 0;
    this.lorentzDtStep = Number.isFinite(dtStep) && dtStep > 0 ? dtStep : 1e-9;
    this.energy0 = kineticEnergyJ(this.lorentzParticle);
    this.lorentzDiag = this.buildLorentz(0);
  }

  private measureLorentzRadius(): number {
    const trail = this.lorentzTrail;
    if (trail.length < 2 || !this.lorentzFields) return 0;
    const b = this.lorentzFields.magnetic;
    const bMag = Math.hypot(b[0], b[1], b[2]);
    const axis: Vec3 = bMag > 0 ? [b[0] / bMag, b[1] / bMag, b[2] / bMag] : [0, 0, 1];
    // Build two perpendicular basis vectors.
    const helper: Vec3 = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u: Vec3 = [
      axis[1] * helper[2] - axis[2] * helper[1],
      axis[2] * helper[0] - axis[0] * helper[2],
      axis[0] * helper[1] - axis[1] * helper[0],
    ];
    const uLen = Math.hypot(u[0], u[1], u[2]) || 1;
    u[0] /= uLen;
    u[1] /= uLen;
    u[2] /= uLen;
    const v: Vec3 = [
      axis[1] * u[2] - axis[2] * u[1],
      axis[2] * u[0] - axis[0] * u[2],
      axis[0] * u[1] - axis[1] * u[0],
    ];
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    const start = Math.max(0, trail.length - 120);
    for (let i = start; i < trail.length; i += 1) {
      const p = trail[i]!;
      const pu = p[0] * u[0] + p[1] * u[1] + p[2] * u[2];
      const pv = p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
      minU = Math.min(minU, pu);
      maxU = Math.max(maxU, pu);
      minV = Math.min(minV, pv);
      maxV = Math.max(maxV, pv);
    }
    if (!Number.isFinite(minU + maxU + minV + maxV)) return 0;
    return Math.min(maxU - minU, maxV - minV) / 2;
  }

  private buildLorentz(stepMs: number): LorentzDiagnostics | null {
    if (!this.lorentzParticle || !this.lorentzFields) return null;
    const p = this.lorentzParticle;
    const f = this.lorentzFields;
    const bMag = Math.hypot(...f.magnetic);
    const speed = speedOf(p.velocity);
    const speedPerp = (() => {
      if (bMag < 1e-30) return 0;
      const bHat: Vec3 = [f.magnetic[0] / bMag, f.magnetic[1] / bMag, f.magnetic[2] / bMag];
      const vParallel = p.velocity[0] * bHat[0] + p.velocity[1] * bHat[1] + p.velocity[2] * bHat[2];
      return Math.sqrt(Math.max(0, speed * speed - vParallel * vParallel));
    })();
    const radiusAnalytic = cyclotronRadius(p.chargeC, p.massKg, speedPerp, bMag);
    const period = cyclotronPeriod(p.chargeC, p.massKg, bMag);
    const energy = kineticEnergyJ(p);
    const drift = this.energy0 > 0 ? Math.abs(energy - this.energy0) / this.energy0 : 0;
    const nonFinite = !Number.isFinite(
      p.position[0] +
        p.position[1] +
        p.position[2] +
        p.velocity[0] +
        p.velocity[1] +
        p.velocity[2] +
        energy,
    );
    const dtEngine = 1 / 120;
    void stepMs;
    return {
      particle: this.lorentzParticleType,
      chargeC: p.chargeC,
      massKg: p.massKg,
      position: [p.position[0], p.position[1], p.position[2]],
      velocity: [p.velocity[0], p.velocity[1], p.velocity[2]],
      speedMps: speed,
      energyJ: energy,
      fields: { electric: [...f.electric] as Vec3, magnetic: [...f.magnetic] as Vec3 },
      radiusAnalyticM: radiusAnalytic,
      radiusMeasuredM: this.measureLorentzRadius(),
      periodS: period,
      energyDriftRel: drift,
      timeWarpFactor: this.lorentzDtStep / dtEngine,
      simTimeSec: this.lorentzSimTime,
      trail: this.lorentzTrail.map((pt) => [pt[0], pt[1], pt[2]] as Vec3),
      steps: this.lorentzSteps,
      hash: hashParticle(p, this.lorentzSteps),
      selectorPassSpeedMps: velocitySelectorPassSpeed(f.electric[1] ?? 0, f.magnetic[2] ?? 0),
      helixPitchM: (() => {
        if (bMag < 1e-30) return 0;
        const bHat: Vec3 = [f.magnetic[0] / bMag, f.magnetic[1] / bMag, f.magnetic[2] / bMag];
        const vPar = Math.abs(
          p.velocity[0] * bHat[0] + p.velocity[1] * bHat[1] + p.velocity[2] * bHat[2],
        );
        return vPar * period;
      })(),
      driftVelocity: driftVelocityEcrossB(f.electric, f.magnetic),
      nonFinite,
    };
  }

  private rebuildMachine(reset: boolean): void {
    const env = this.doc?.electricity;
    const machine = env?.machine;
    if (!machine) {
      this.machine = null;
      this.machineDiag = null;
      return;
    }
    const params = defaultMachineParams({
      ke: machine.ke,
      kt: machine.kt,
      armatureResistance: machine.armatureResistance,
      inertiaKgM2: machine.inertiaKgM2,
      loadTorque: machine.loadTorque,
      damping: machine.damping,
    });
    this.machineParams = params;
    if (reset || !this.machine) {
      this.machine = new DCMachine(params, 0);
    } else {
      this.machine.setParams(params);
    }
    this.machineDiag = this.buildMachine(0);
  }

  private machineParamsView(): MachineParamsView {
    const env = this.doc?.electricity;
    const m = env?.machine;
    const cfg = ELECTRICITY_CONFIG.machine;
    const p = this.machineParams ?? defaultMachineParams();
    return {
      kind: m?.kind ?? 'motor',
      voltageV: m?.voltageV ?? cfg.defaultVoltage,
      driveSpeed: m?.driveSpeed ?? cfg.noLoadOmega,
      loadTorque: m?.loadTorque ?? cfg.defaultLoadTorque,
      loadResistanceOhm: m?.loadResistanceOhm ?? 10,
      ke: p.ke,
      kt: p.kt,
      armatureResistance: p.armatureResistance,
      inertiaKgM2: p.inertiaKgM2,
      damping: p.damping,
    };
  }

  private buildMachine(stepMs: number): MachineDiagnostics | null {
    if (!this.machine) return null;
    const view = this.machineParamsView();
    const state =
      view.kind === 'motor'
        ? this.machine.previewMotor(view.voltageV)
        : this.machine.previewGenerator(view.driveSpeed, view.loadResistanceOhm);
    const nonFinite = !Number.isFinite(
      state.omega + state.currentA + state.emfV + state.torqueNm + state.residualRel,
    );
    void stepMs;
    return { kind: view.kind, state, params: view, nonFinite };
  }

  private inductionParams() {
    const cfg = ELECTRICITY_CONFIG.induction;
    const ind = this.doc?.electricity?.induction;
    return {
      kind: ind?.kind ?? 'coil',
      turns: ind?.turns ?? cfg.defaultTurns,
      areaM2: ind?.areaM2 ?? cfg.defaultAreaM2,
      magnetMomentAm2: ind?.magnetMomentAm2 ?? cfg.defaultMagnetMomentAm2,
      speedMps: ind?.speedMps ?? cfg.defaultSpeedMps,
      magnetOffsetM: ind?.magnetOffsetM ?? cfg.defaultMagnetOffsetM,
      loadOhm: ind?.loadOhm ?? cfg.defaultLoadOhm,
      circuitOpen: ind?.circuitOpen === true,
      primaryTurns: ind?.primaryTurns ?? cfg.defaultPrimaryTurns,
      secondaryTurns: ind?.secondaryTurns ?? cfg.defaultSecondaryTurns,
      primaryVoltageV: ind?.primaryVoltageV ?? cfg.defaultPrimaryVoltage,
      primaryResistanceOhm: ind?.primaryResistanceOhm ?? cfg.defaultPrimaryResistance,
      secondaryResistanceOhm: ind?.secondaryResistanceOhm ?? cfg.defaultSecondaryResistance,
      coreLossW: ind?.coreLossW ?? cfg.defaultCoreLossW,
      sourceType: ind?.sourceType ?? 'ac',
      frequencyHz: ind?.frequencyHz ?? cfg.acFrequency,
      lossy: ind?.lossy === true,
    };
  }

  private buildInduction(stepMs: number): InductionDiagnostics {
    const params = this.inductionParams();
    if (params.kind === 'transformer') {
      const input = {
        primaryTurns: params.primaryTurns,
        secondaryTurns: params.secondaryTurns,
        primaryVoltageV: params.primaryVoltageV,
        loadOhm: params.loadOhm,
        primaryResistanceOhm: params.primaryResistanceOhm,
        secondaryResistanceOhm: params.secondaryResistanceOhm,
        coreLossW: params.coreLossW,
        sourceType: params.sourceType,
        frequencyHz: params.frequencyHz,
        lossy: params.lossy,
      };
      const result = transformerSolve(input);
      const peak = params.primaryVoltageV * Math.SQRT2;
      const inst =
        params.sourceType === 'dc'
          ? { primaryV: params.primaryVoltageV, secondaryV: 0 }
          : {
              primaryV: peak * Math.sin(2 * Math.PI * params.frequencyHz * this.inductionTime),
              secondaryV:
                peak *
                (result.secondaryRmsV / Math.max(1e-9, result.primaryRmsV)) *
                Math.sin(2 * Math.PI * params.frequencyHz * this.inductionTime),
            };
      const nonFinite = !Number.isFinite(
        result.secondaryRmsV + result.primaryCurrentA + result.efficiency + inst.primaryV,
      );
      void stepMs;
      return {
        kind: 'transformer',
        timeSec: this.inductionTime,
        coil: null,
        coilParams: null,
        samples: [],
        transformer: result,
        transformerInput: {
          primaryTurns: input.primaryTurns,
          secondaryTurns: input.secondaryTurns,
          primaryVoltageV: input.primaryVoltageV,
          loadOhm: input.loadOhm,
          lossy: input.lossy,
          sourceType: input.sourceType,
          frequencyHz: input.frequencyHz,
        },
        instantaneous: inst,
        nonFinite,
      };
    }
    const coil = coilMagnetAt(this.inductionTime, {
      turns: params.turns,
      areaM2: params.areaM2,
      magnetMomentAm2: params.magnetMomentAm2,
      speedMps: params.speedMps,
      loadOhm: params.loadOhm,
      circuitOpen: params.circuitOpen,
      magnetLengthM: ELECTRICITY_CONFIG.fields.defaultMagnetLengthM,
    });
    const nonFinite = !Number.isFinite(
      coil.fluxWb + coil.emfV + coil.currentA + coil.forceN + coil.positionM,
    );
    void stepMs;
    return {
      kind: 'coil',
      timeSec: this.inductionTime,
      coil,
      coilParams: {
        turns: params.turns,
        areaM2: params.areaM2,
        magnetMomentAm2: params.magnetMomentAm2,
        speedMps: params.speedMps,
        loadOhm: params.loadOhm,
        circuitOpen: params.circuitOpen,
      },
      samples: [...this.inductionSamples],
      transformer: null,
      transformerInput: null,
      instantaneous: null,
      nonFinite,
    };
  }

  private collectDiagnostics(stepMs: number): ElectricityDiagnostics {
    let nonFinite = false;
    let circuitSnap: CircuitSnapshot | null = null;
    if (this.circuit) {
      circuitSnap = this.circuit.snapshotNow();
      nonFinite = nonFinite || circuitSnap.nonFinite;
    }
    if (this.fieldsDiag) nonFinite = nonFinite || this.fieldsDiag.nonFinite;
    if (this.lorentzDiag) nonFinite = nonFinite || this.lorentzDiag.nonFinite;
    if (this.inductionDiag) nonFinite = nonFinite || this.inductionDiag.nonFinite;
    if (this.machineDiag) nonFinite = nonFinite || this.machineDiag.nonFinite;
    const timeSec =
      circuitSnap?.timeSec ??
      this.inductionDiag?.timeSec ??
      (this.mode === 'magnet' ? this.lorentzSimTime : this.stepIndex / 120);
    return {
      mode: this.mode,
      stepIndex: this.stepIndex,
      timeSec,
      nonFinite,
      stepMs,
      circuit: circuitSnap,
      fields: this.fieldsDiag,
      magnet: this.buildMagnetDiag(),
      induction: this.inductionDiag,
      machine: this.machineDiag,
    };
  }

  private buildMagnetDiag(): MagnetDiagnostics | null {
    if (this.mode !== 'magnet') return null;
    const magnet = this.doc?.electricity?.magnet;
    const hallCfg = ELECTRICITY_CONFIG.hall;
    const hall = magnet?.hall
      ? {
          currentA: magnet.hall.currentA,
          magneticFieldT: magnet.hall.magneticFieldT,
          density: magnet.hall.density,
          thicknessM: magnet.hall.thicknessM,
          carrierSign: magnet.hall.carrierSign ?? ('negative' as const),
          voltageV:
            (magnet.hall.currentA * magnet.hall.magneticFieldT) /
            Math.max(
              1e-30,
              magnet.hall.density * ELECTRICITY_CONFIG.constants.e * magnet.hall.thicknessM,
            ),
        }
      : null;
    const nonFinite = hall !== null && !Number.isFinite(hall.voltageV);
    return {
      sources: magnet?.sources?.length ?? 0,
      lorentz: this.lorentzDiag,
      hall: hall ? { ...hall, currentA: hall.currentA || hallCfg.defaultCurrentA } : null,
      nonFinite,
    };
  }

  private resolveLorentzStep(dt: number): number {
    void dt;
    return this.lorentzDtStep;
  }

  step(dt: number): StepEvents {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.previous.set(this.current);
    if (this.mode === 'circuit' && this.circuit) {
      this.circuit.step(safeDt);
      this.stepEvents = this.circuit.drainEvents();
    } else if (this.mode === 'fields') {
      // Static field lab: probe is computed on edit.
    } else if (this.mode === 'magnet' && this.lorentzParticle && this.lorentzFields) {
      const particleDt = this.resolveLorentzStep(safeDt);
      const advanced = advanceLorentz(this.lorentzParticle, this.lorentzFields, particleDt);
      this.lorentzParticle = advanced.particle;
      this.lorentzSteps += 1;
      this.lorentzSimTime += particleDt;
      this.lorentzTrail.push([
        this.lorentzParticle.position[0],
        this.lorentzParticle.position[1],
        this.lorentzParticle.position[2],
      ]);
      if (this.lorentzTrail.length > ELECTRICITY_CONFIG.lorentz.trailPoints) {
        this.lorentzTrail.shift();
      }
      this.lorentzDiag = this.buildLorentz(0);
    } else if (this.mode === 'induction') {
      this.inductionTime += safeDt;
      const params = this.inductionParams();
      if (params.kind === 'coil') {
        const coil = coilMagnetAt(this.inductionTime, {
          turns: params.turns,
          areaM2: params.areaM2,
          magnetMomentAm2: params.magnetMomentAm2,
          speedMps: params.speedMps,
          loadOhm: params.loadOhm,
          circuitOpen: params.circuitOpen,
          magnetLengthM: ELECTRICITY_CONFIG.fields.defaultMagnetLengthM,
        });
        this.inductionSamples.push({
          t: this.inductionTime,
          fluxWb: coil.fluxWb,
          emfV: coil.emfV,
          currentA: coil.currentA,
        });
        if (this.inductionSamples.length > ELECTRICITY_CONFIG.induction.maxDisplaySamples) {
          this.inductionSamples.shift();
        }
      }
      this.inductionDiag = this.buildInduction(0);
    } else if (this.mode === 'machine' && this.machine) {
      const view = this.machineParamsView();
      const state =
        view.kind === 'motor'
          ? this.machine.stepMotor(view.voltageV, safeDt)
          : this.machine.stepGenerator(view.driveSpeed, view.loadResistanceOhm, safeDt);
      this.machineDiag = {
        kind: view.kind,
        state,
        params: view,
        nonFinite: !Number.isFinite(
          state.omega + state.currentA + state.emfV + state.torqueNm + state.residualRel,
        ),
      };
    }
    this.stepIndex += 1;
    this.writeState(this.current);
    const stepMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
    const diag = this.collectDiagnostics(stepMs);
    this.cached = { ...diag, stepIndex: this.stepIndex };
    if (this.circuit) {
      const c = this.circuit.snapshotNow();
      this.cached = { ...this.cached, circuit: c };
      const nonFinite =
        c.nonFinite ||
        (this.fieldsDiag?.nonFinite ?? false) ||
        (this.lorentzDiag?.nonFinite ?? false) ||
        (this.inductionDiag?.nonFinite ?? false) ||
        (this.machineDiag?.nonFinite ?? false);
      this.cached = { ...this.cached, nonFinite };
    }
    return emptyEvents(this.cached.nonFinite);
  }

  readState(out: Float64Array): void {
    out.set(this.current);
  }

  readPreviousState(out: Float64Array): void {
    out.set(this.previous);
  }

  stepIndexNow(): number {
    return this.stepIndex;
  }

  rngState(): number {
    return 1;
  }

  snapshot(): Uint8Array {
    const state: Record<string, unknown> = {
      stepIndex: this.stepIndex,
      mode: this.mode,
      inductionTime: this.inductionTime,
      lorentzTime: this.lorentzSimTime,
      lorentzSteps: this.lorentzSteps,
      trail: this.lorentzTrail,
      particle: this.lorentzParticle
        ? {
            type: this.lorentzParticleType,
            chargeC: this.lorentzParticle.chargeC,
            massKg: this.lorentzParticle.massKg,
            position: this.lorentzParticle.position,
            velocity: this.lorentzParticle.velocity,
          }
        : null,
      circuit: this.circuit ? Array.from(this.circuit.snapshotBytes()) : null,
      samples: this.inductionSamples,
    };
    return new TextEncoder().encode(JSON.stringify(state));
  }

  restore(bytes: Uint8Array): void {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
        stepIndex?: number;
        inductionTime?: number;
        lorentzTime?: number;
        lorentzSteps?: number;
        trail?: Vec3[];
        particle?: {
          type: 'proton' | 'electron';
          chargeC: number;
          massKg: number;
          position: Vec3;
          velocity: Vec3;
        } | null;
        circuit?: number[] | null;
        samples?: InductionSample[];
      };
      if (typeof parsed.stepIndex === 'number') this.stepIndex = parsed.stepIndex;
      if (typeof parsed.inductionTime === 'number') this.inductionTime = parsed.inductionTime;
      if (typeof parsed.lorentzTime === 'number') this.lorentzSimTime = parsed.lorentzTime;
      if (typeof parsed.lorentzSteps === 'number') this.lorentzSteps = parsed.lorentzSteps;
      if (Array.isArray(parsed.trail)) this.lorentzTrail = parsed.trail.map((p) => [...p] as Vec3);
      if (parsed.particle) {
        this.lorentzParticleType = parsed.particle.type;
        this.lorentzParticle = {
          chargeC: parsed.particle.chargeC,
          massKg: parsed.particle.massKg,
          position: [...parsed.particle.position] as Vec3,
          velocity: [...parsed.particle.velocity] as Vec3,
        };
        this.energy0 = kineticEnergyJ(this.lorentzParticle);
        this.lorentzDiag = this.buildLorentz(0);
      }
      if (Array.isArray(parsed.samples)) this.inductionSamples = [...parsed.samples];
      if (parsed.circuit && this.circuit) {
        this.circuit.restore(new Uint8Array(parsed.circuit));
      }
      if (this.mode === 'induction') this.inductionDiag = this.buildInduction(0);
      this.cached = this.collectDiagnostics(0);
      this.cached = { ...this.cached, stepIndex: this.stepIndex };
    } catch {
      // ignore corrupt snapshot
    }
  }

  hash(): string {
    const parts: string[] = [this.mode, String(this.stepIndex)];
    if (this.circuit) parts.push(this.circuit.stateHash());
    if (this.lorentzParticle) parts.push(hashParticle(this.lorentzParticle, this.lorentzSteps));
    if (this.mode === 'induction') parts.push(this.inductionTime.toFixed(9));
    if (this.machine) parts.push(this.machine.omegaNow.toFixed(9));
    let h = 0x811c9dc5;
    const text = parts.join('|');
    for (let i = 0; i < text.length; i += 1) {
      h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(16, '0');
  }

  dispose(): void {
    this.circuit = null;
    this.machine = null;
    this.doc = null;
    this.cached = null;
  }

  readElectricityDiagnostics(): ElectricityDiagnostics | null {
    return this.cached ?? this.collectDiagnostics(0);
  }

  drainEvents(): string[] {
    const events = this.stepEvents;
    this.stepEvents = [];
    return events;
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    const prevMode = this.mode;
    this.doc = doc;
    this.mode = doc.electricity?.mode ?? 'circuit';
    if (prevMode !== this.mode) {
      this.init(doc);
      return;
    }
    if (this.mode === 'circuit' && this.circuit) {
      this.circuit.updateDocument(doc);
      if (command?.type === 'circuitResetFuse') {
        this.circuit.resetFuse(command.componentId);
      }
    } else if (this.mode === 'fields') {
      this.rebuildFields();
    } else if (this.mode === 'magnet') {
      const isLorentzParam =
        command?.type === 'electricSetting' &&
        (command.key.startsWith('lorentz') || command.key.startsWith('field'));
      if (isLorentzParam || command?.type === 'fieldSourceParam') {
        this.rebuildMagnet();
      } else {
        this.rebuildMagnet();
      }
    } else if (this.mode === 'induction') {
      if (command?.type === 'electricSetting' && command.key === 'inductionReset') {
        this.inductionTime = 0;
        this.inductionSamples = [];
      }
      this.inductionDiag = this.buildInduction(0);
    } else if (this.mode === 'machine') {
      const reset =
        command?.type === 'electricSetting' && command.key === 'machineReset' ? true : false;
      this.rebuildMachine(reset);
    }
    this.cached = this.collectDiagnostics(0);
    this.cached = { ...this.cached, stepIndex: this.stepIndex };
  }
}

export function fieldsFromPreset(): Vec4 {
  return quatFromAxisX();
}
