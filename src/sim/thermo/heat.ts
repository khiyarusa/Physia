import { THERMO_CONFIG, type MaterialId } from '../../config/thermo';

const { R, sigma, wienB: b, avogadro, atm } = THERMO_CONFIG.constants;

export interface ConductionSpec {
  readonly material?: MaterialId | undefined;
  readonly nodes?: number | undefined;
  readonly lengthM?: number | undefined;
  readonly areaM2?: number | undefined;
  readonly hotK?: number | undefined;
  readonly coldK?: number | undefined;
}

export interface ConductionDiagnostics {
  readonly material: MaterialId;
  readonly nodes: number;
  readonly lengthM: number;
  readonly areaM2: number;
  readonly hotK: number;
  readonly coldK: number;
  readonly conductivity: number;
  readonly diffusivity: number;
  readonly profile: Float64Array;
  readonly steadyLinearErrorK: number;
  readonly heatRateW: number;
  readonly energyInJ: number;
  readonly energyOutJ: number;
  readonly energyResidualJ: number;
  readonly substepsLast: number;
  readonly dtStableSec: number;
  readonly timeSec: number;
  readonly nonFinite: boolean;
  readonly melted: boolean;
}

export function materialDiffusivity(material: MaterialId): number {
  const m = THERMO_CONFIG.materials[material];
  return m.k / (m.rho * m.c);
}

export function steadyConductionRateW(
  material: MaterialId,
  areaM2: number,
  hotK: number,
  coldK: number,
  lengthM: number,
): number {
  return (THERMO_CONFIG.materials[material].k * areaM2 * (hotK - coldK)) / Math.max(1e-9, lengthM);
}

export class ConductionRod {
  private material: MaterialId;
  private nodeCount: number;
  private lengthM: number;
  private areaM2: number;
  private hotK: number;
  private coldK: number;
  private temps: Float64Array;
  private energyInJ = 0;
  private energyOutJ = 0;
  private timeSec = 0;
  private substepsLast = 0;
  private nonFinite = false;

  constructor(spec: ConductionSpec = {}) {
    const c = THERMO_CONFIG.conduction;
    this.material = spec.material ?? c.defaultMaterial;
    this.nodeCount = Math.max(3, Math.min(c.maxNodes, Math.round(spec.nodes ?? c.defaultNodes)));
    this.lengthM = Math.max(0.01, spec.lengthM ?? c.defaultLengthM);
    this.areaM2 = Math.max(1e-6, spec.areaM2 ?? c.defaultAreaM2);
    this.hotK = Math.max(1, spec.hotK ?? c.defaultHotK);
    this.coldK = Math.max(1, Math.min(this.hotK - 1, spec.coldK ?? c.defaultColdK));
    this.temps = new Float64Array(this.nodeCount);
    this.resetProfile();
  }

  resetProfile(): void {
    for (let i = 0; i < this.nodeCount; i += 1) {
      const f = i / (this.nodeCount - 1);
      this.temps[i] = this.hotK + (this.coldK - this.hotK) * f;
    }
    this.energyInJ = 0;
    this.energyOutJ = 0;
    this.timeSec = 0;
    this.substepsLast = 0;
    this.nonFinite = false;
  }

  resetUniform(tempK: number): void {
    this.temps.fill(tempK);
    this.temps[0] = this.hotK;
    this.temps[this.nodeCount - 1] = this.coldK;
    this.energyInJ = 0;
    this.energyOutJ = 0;
    this.timeSec = 0;
    this.substepsLast = 0;
  }

  setSpec(patch: Partial<ConductionSpec>): void {
    let rebuild = false;
    if (patch.material !== undefined && patch.material !== this.material) {
      this.material = patch.material;
      rebuild = true;
    }
    if (patch.nodes !== undefined) {
      const n = Math.max(3, Math.min(THERMO_CONFIG.conduction.maxNodes, Math.round(patch.nodes)));
      if (n !== this.nodeCount) {
        this.nodeCount = n;
        rebuild = true;
      }
    }
    if (patch.lengthM !== undefined) this.lengthM = Math.max(0.01, patch.lengthM);
    if (patch.areaM2 !== undefined) this.areaM2 = Math.max(1e-6, patch.areaM2);
    if (patch.hotK !== undefined) this.hotK = Math.max(1, patch.hotK);
    if (patch.coldK !== undefined) this.coldK = Math.max(1, Math.min(this.hotK - 1, patch.coldK));
    if (rebuild) {
      this.temps = new Float64Array(this.nodeCount);
      this.resetProfile();
    }
  }

  step(dtSec: number): void {
    const dt = Math.max(1e-6, Math.min(0.5, dtSec));
    const alpha = materialDiffusivity(this.material);
    const dx = this.lengthM / (this.nodeCount - 1);
    const dtStable = (THERMO_CONFIG.conduction.stabilityFactor * dx * dx) / Math.max(1e-12, alpha);
    const substeps = Math.max(1, Math.min(2048, Math.ceil(dt / dtStable)));
    const h = dt / substeps;
    const n = this.nodeCount;
    const next = new Float64Array(n);
    const m = THERMO_CONFIG.materials[this.material];
    const k = m.k;
    const area = this.areaM2;
    for (let s = 0; s < substeps; s += 1) {
      next[0] = this.hotK;
      next[n - 1] = this.coldK;
      for (let i = 1; i < n - 1; i += 1) {
        const lap = this.temps[i - 1]! - 2 * this.temps[i]! + this.temps[i + 1]!;
        next[i] = this.temps[i]! + (alpha * h * lap) / (dx * dx);
      }
      const qIn = (k * area * (this.hotK - this.temps[1]!)) / dx;
      const qOut = (k * area * (this.temps[n - 2]! - this.coldK)) / dx;
      this.energyInJ += qIn * h;
      this.energyOutJ += qOut * h;
      this.temps.set(next);
    }
    this.timeSec += dt;
    this.substepsLast = substeps;
    for (let i = 0; i < n; i += 1) {
      if (!Number.isFinite(this.temps[i]!)) this.nonFinite = true;
    }
  }

  profile(): Float64Array {
    return this.temps;
  }

  diagnostics(stepMs = 0): ConductionDiagnostics {
    void stepMs;
    const n = this.nodeCount;
    let maxErr = 0;
    for (let i = 0; i < n; i += 1) {
      const f = i / (n - 1);
      const linear = this.hotK + (this.coldK - this.hotK) * f;
      maxErr = Math.max(maxErr, Math.abs(this.temps[i]! - linear));
    }
    const dx = this.lengthM / (n - 1);
    const alpha = materialDiffusivity(this.material);
    const dtStable = (THERMO_CONFIG.conduction.stabilityFactor * dx * dx) / Math.max(1e-12, alpha);
    const stored = this.temps.reduce((s, t) => s + t, 0) * 0; // audit uses boundary fluxes only
    void stored;
    return {
      material: this.material,
      nodes: n,
      lengthM: this.lengthM,
      areaM2: this.areaM2,
      hotK: this.hotK,
      coldK: this.coldK,
      conductivity: THERMO_CONFIG.materials[this.material].k,
      diffusivity: alpha,
      profile: this.temps.slice(),
      steadyLinearErrorK: maxErr,
      heatRateW: steadyConductionRateW(
        this.material,
        this.areaM2,
        this.hotK,
        this.coldK,
        this.lengthM,
      ),
      energyInJ: this.energyInJ,
      energyOutJ: this.energyOutJ,
      energyResidualJ: this.energyInJ - this.energyOutJ,
      substepsLast: this.substepsLast,
      dtStableSec: dtStable,
      timeSec: this.timeSec,
      nonFinite: this.nonFinite,
      melted: false,
    };
  }

  snapshotState(): { profile: number[]; timeSec: number; energyInJ: number; energyOutJ: number } {
    return {
      profile: Array.from(this.temps),
      timeSec: this.timeSec,
      energyInJ: this.energyInJ,
      energyOutJ: this.energyOutJ,
    };
  }

  restoreState(data: {
    profile?: number[];
    timeSec?: number;
    energyInJ?: number;
    energyOutJ?: number;
  }): void {
    if (Array.isArray(data.profile) && data.profile.length === this.nodeCount) {
      this.temps.set(data.profile);
    }
    if (typeof data.timeSec === 'number') this.timeSec = data.timeSec;
    if (typeof data.energyInJ === 'number') this.energyInJ = data.energyInJ;
    if (typeof data.energyOutJ === 'number') this.energyOutJ = data.energyOutJ;
  }
}

export function radiationPowerW(
  emissivity: number,
  areaM2: number,
  tempK: number,
  envK: number,
): number {
  const t = Math.max(0, tempK);
  const e = Math.max(0, envK);
  return Math.max(0, emissivity) * sigma * areaM2 * (t ** 4 - e ** 4);
}

export function wienPeakM(tempK: number): number {
  return b / Math.max(1, tempK);
}

export function wienPeakNm(tempK: number): number {
  return wienPeakM(tempK) * 1e9;
}

export function radiationSpectrumTone(tempK: number): [number, number, number] {
  const peakNm = wienPeakNm(tempK);
  if (peakNm > 750) return [180, 30, 30];
  const t = Math.max(0, Math.min(1, (700 - peakNm) / 450));
  return [Math.round(180 + 70 * t), Math.round(60 + 170 * t), Math.round(30 + 200 * t)];
}

export function newtonCoolingStep(tempK: number, envK: number, k: number, dtSec: number): number {
  return envK + (tempK - envK) * Math.exp(-Math.max(0, k) * dtSec);
}

export interface PhaseSegment {
  readonly id: string;
  readonly startC: number;
  readonly endC: number;
  readonly energyJ: number;
  readonly plateau: boolean;
  readonly latent: boolean;
}

export function phaseSegments(massKg: number): readonly PhaseSegment[] {
  const p = THERMO_CONFIG.phase;
  const m = Math.max(0, massKg);
  const sensible = (c: number, from: number, to: number): number => m * c * Math.abs(to - from);
  return [
    {
      id: 'warm-ice',
      startC: p.startTempC,
      endC: p.meltC,
      energyJ: sensible(p.cIce, p.startTempC, p.meltC),
      plateau: false,
      latent: false,
    },
    {
      id: 'melt',
      startC: p.meltC,
      endC: p.meltC,
      energyJ: m * p.latentFusionJkg,
      plateau: true,
      latent: true,
    },
    {
      id: 'warm-water',
      startC: p.meltC,
      endC: p.boilC,
      energyJ: sensible(p.cWater, p.meltC, p.boilC),
      plateau: false,
      latent: false,
    },
    {
      id: 'boil',
      startC: p.boilC,
      endC: p.boilC,
      energyJ: m * p.latentVaporizationJkg,
      plateau: true,
      latent: true,
    },
    {
      id: 'warm-steam',
      startC: p.boilC,
      endC: p.endTempC,
      energyJ: sensible(p.cSteam, p.boilC, p.endTempC),
      plateau: false,
      latent: false,
    },
  ];
}

export interface PhaseState {
  readonly energyJ: number;
  readonly totalEnergyJ: number;
  readonly tempC: number;
  readonly segmentId: string;
  readonly segmentIndex: number;
  readonly plateau: boolean;
  readonly fraction: number;
  readonly meltFraction: number;
  readonly boilFraction: number;
  readonly segments: readonly PhaseSegment[];
}

export function phaseStateFromEnergy(massKg: number, energyJ: number): PhaseState {
  const p = THERMO_CONFIG.phase;
  const segs = phaseSegments(massKg);
  const total = segs.reduce((s, x) => s + x.energyJ, 0);
  const e = Math.max(0, Math.min(total, energyJ));
  let remaining = e;
  let tempC: number = p.startTempC;
  let segIndex = 0;
  let fraction = 0;
  let meltFraction = 0;
  let boilFraction = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const seg = segs[i]!;
    if (remaining >= seg.energyJ && i < segs.length - 1) {
      remaining -= seg.energyJ;
      segIndex = i + 1;
      tempC = seg.endC;
      if (seg.id === 'melt') meltFraction = 1;
      if (seg.id === 'boil') boilFraction = 1;
      continue;
    }
    segIndex = i;
    const frac = seg.energyJ > 0 ? Math.min(1, remaining / seg.energyJ) : 0;
    fraction = frac;
    if (seg.plateau) {
      tempC = seg.startC;
      if (seg.id === 'melt') meltFraction = frac;
      if (seg.id === 'boil') boilFraction = frac;
    } else {
      tempC = seg.startC + (seg.endC - seg.startC) * frac;
    }
    break;
  }
  return {
    energyJ: e,
    totalEnergyJ: total,
    tempC,
    segmentId: segs[segIndex]?.id ?? 'warm-steam',
    segmentIndex: segIndex,
    plateau: segs[segIndex]?.plateau ?? false,
    fraction,
    meltFraction,
    boilFraction,
    segments: segs,
  };
}

export function phaseEnergyForTempC(massKg: number, tempC: number): number {
  const p = THERMO_CONFIG.phase;
  const m = Math.max(0, massKg);
  let e = 0;
  if (tempC <= p.meltC) {
    return m * p.cIce * (tempC - p.startTempC);
  }
  e += m * p.cIce * (p.meltC - p.startTempC) + m * p.latentFusionJkg;
  if (tempC <= p.boilC) {
    return e + m * p.cWater * (tempC - p.meltC);
  }
  e += m * p.cWater * (p.boilC - p.meltC) + m * p.latentVaporizationJkg;
  return e + m * p.cSteam * (tempC - p.boilC);
}

export function calorimetryEquilibriumC(
  m1: number,
  c1: number,
  t1C: number,
  m2: number,
  c2: number,
  t2C: number,
): number {
  const denom = m1 * c1 + m2 * c2;
  if (denom <= 0) return 0;
  return (m1 * c1 * t1C + m2 * c2 * t2C) / denom;
}

export function mixingEntropyJPerK(n1: number, n2: number, distinct: boolean): number {
  if (!distinct) return 0;
  const n = n1 + n2;
  if (n <= 0) return 0;
  const x1 = n1 / n;
  const x2 = n2 / n;
  return -R * (n1 * Math.log(Math.max(1e-12, x1)) + n2 * Math.log(Math.max(1e-12, x2)));
}

export function freeExpansionEntropyJPerK(moles: number, ratio: number): number {
  return moles * R * Math.log(Math.max(1e-9, ratio));
}

export function boilingPointAtPressureAtm(pressureAtm: number): number {
  const mWater = 0.018015;
  const rs = R / mWater;
  const lv = THERMO_CONFIG.phase.latentVaporizationJkg;
  const t1 = 373.15;
  const invT = 1 / t1 - (rs / lv) * Math.log(Math.max(1e-6, pressureAtm));
  return 1 / invT - 273.15;
}

export function pressureAtmFromPa(pa: number): number {
  return pa / atm;
}

export function moleculesPerMole(): number {
  return avogadro;
}
