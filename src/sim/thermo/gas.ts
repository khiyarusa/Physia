import { THERMO_CONFIG, type GasSpeciesId } from '../../config/thermo';
import { hashState } from '../hash';
import { createSimRng, type SimRng } from '../rng';
import {
  buildSpeedHistogram,
  histogramAgreement,
  meanFreePath,
  moleculesPerDot,
  speedStats,
  temperatureFromMeanSqSpeed,
  thermalSpeedScale,
  type SpeedHistogram,
} from './stats';

const { gas: G, constants: C } = THERMO_CONFIG;

export type PistonMode = 'locked' | 'free' | 'driven';
export type WallMode = 'adiabatic' | 'isothermal' | 'heated';

export interface GasBoxSpec {
  readonly particleCount?: number | undefined;
  readonly species?: GasSpeciesId | undefined;
  readonly temperatureK?: number | undefined;
  readonly moles?: number | undefined;
  readonly volumeM3?: number | undefined;
  readonly pistonMode?: PistonMode | undefined;
  readonly wallMode?: WallMode | undefined;
  readonly targetTemperatureK?: number | undefined;
  readonly pistonSpeedMps?: number | undefined;
  readonly collisions?: boolean | undefined;
  readonly seed?: number | undefined;
  readonly pistonX?: number | undefined;
}

export interface GasDiagnostics {
  readonly particleCount: number;
  readonly species: GasSpeciesId;
  readonly molarMassKg: number;
  readonly moles: number;
  readonly moleculesPerDot: number;
  readonly volumeM3: number;
  readonly boxX: number;
  readonly boxY: number;
  readonly boxZ: number;
  readonly pistonX: number;
  readonly pistonMode: PistonMode;
  readonly wallMode: WallMode;
  readonly collisions: boolean;
  readonly timeSec: number;
  readonly temperatureK: number;
  readonly targetTemperatureK: number;
  readonly pressureMeasuredPa: number;
  readonly pressureIdealPa: number;
  readonly pressureBandPa: number;
  readonly pressureWindowSec: number;
  readonly vRms: number;
  readonly vMean: number;
  readonly vMp: number;
  readonly meanFreePathM: number;
  readonly workByJ: number;
  readonly heatInJ: number;
  readonly energyJ: number;
  readonly internalEnergyIdealJ: number;
  readonly energyResidualJ: number;
  readonly particleSamples: Float32Array;
  readonly particleSampleStride: number;
  readonly histogram: SpeedHistogram;
  readonly agreement: number;
  readonly relaxed: boolean;
  readonly quasiStaticWarning: boolean;
  readonly reliefEvents: number;
  readonly nonFinite: boolean;
}

function gaussian(rng: SimRng): number {
  const u1 = Math.max(1e-12, rng.next());
  const u2 = rng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export class GasBox {
  private rng: SimRng;
  private seed: number;
  private species: GasSpeciesId;
  private nParticles: number;
  private moles: number;
  private boxY: number;
  private boxZ: number;
  private pistonX: number;
  private initialParticleX: Float64Array;
  private posX: Float64Array;
  private posY: Float64Array;
  private posZ: Float64Array;
  private velX: Float64Array;
  private velY: Float64Array;
  private velZ: Float64Array;
  private pistonMode: PistonMode;
  private wallMode: WallMode;
  private targetTemperatureK: number;
  private pistonSpeed: number;
  private collisions: boolean;
  private timeSec = 0;
  private workByJ = 0;
  private heatInJ = 0;
  private energy0 = 0;
  private impulseRing: Float64Array;
  private timeRing: Float64Array;
  private ringIndex = 0;
  private ringCount = 0;
  private pistonImpulse = 0;
  private relaxed = false;
  private reliefEvents = 0;
  private initialXLength: number;

  constructor(spec: GasBoxSpec = {}) {
    const species = spec.species ?? G.defaultSpecies;
    const count = Math.max(
      G.minParticles,
      Math.min(G.maxParticles, Math.round(spec.particleCount ?? G.defaultParticleCount)),
    );
    this.species = species;
    this.nParticles = count;
    this.moles = Math.max(G.minMoles, Math.min(G.maxMoles, spec.moles ?? G.defaultMoles));
    this.boxY = G.defaultBoxY;
    this.boxZ = G.defaultBoxZ;
    const volume = Math.max(1e-5, spec.volumeM3 ?? G.defaultVolumeM3);
    const initialArea = this.boxY * this.boxZ;
    this.pistonX = Math.max(
      G.minPistonX,
      Math.min(G.maxPistonX, spec.pistonX ?? volume / initialArea),
    );
    this.initialXLength = this.pistonX;
    this.pistonMode = spec.pistonMode ?? 'locked';
    this.wallMode = spec.wallMode ?? 'adiabatic';
    const temp = Math.max(
      G.minTemperatureK,
      Math.min(G.maxTemperatureK, spec.temperatureK ?? G.defaultTemperatureK),
    );
    this.targetTemperatureK = Math.max(
      G.minTemperatureK,
      Math.min(G.maxTemperatureK, spec.targetTemperatureK ?? temp),
    );
    this.pistonSpeed = Math.max(
      -G.maxPistonSpeedMps,
      Math.min(G.maxPistonSpeedMps, spec.pistonSpeedMps ?? G.defaultPistonSpeedMps),
    );
    this.collisions = (spec.collisions ?? false) && count <= G.collisionAutoOffAbove;
    this.seed = spec.seed ?? 901;
    this.rng = createSimRng(this.seed);
    this.initialParticleX = new Float64Array(0);
    this.posX = new Float64Array(count);
    this.posY = new Float64Array(count);
    this.posZ = new Float64Array(count);
    this.velX = new Float64Array(count);
    this.velY = new Float64Array(count);
    this.velZ = new Float64Array(count);
    this.impulseRing = new Float64Array(G.pressureWindowSteps);
    this.timeRing = new Float64Array(G.pressureWindowSteps);
    this.initialize(temp);
  }

  private get molarMassKg(): number {
    return THERMO_CONFIG.species[this.species].molarMassKg;
  }

  private get packetMassKg(): number {
    return (this.moles * this.molarMassKg) / this.nParticles;
  }

  private initialize(tempK: number): void {
    const sigma = thermalSpeedScale(this.molarMassKg, tempK);
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    for (let i = 0; i < this.nParticles; i += 1) {
      this.posX[i] = (0.05 + 0.9 * this.rng.next()) * this.pistonX;
      this.posY[i] = (0.05 + 0.9 * this.rng.next()) * this.boxY;
      this.posZ[i] = (0.05 + 0.9 * this.rng.next()) * this.boxZ;
      this.velX[i] = gaussian(this.rng) * sigma;
      this.velY[i] = gaussian(this.rng) * sigma;
      this.velZ[i] = gaussian(this.rng) * sigma;
      sumX += this.velX[i]!;
      sumY += this.velY[i]!;
      sumZ += this.velZ[i]!;
    }
    const cx = sumX / this.nParticles;
    const cy = sumY / this.nParticles;
    const cz = sumZ / this.nParticles;
    let sumSq = 0;
    for (let i = 0; i < this.nParticles; i += 1) {
      this.velX[i] = this.velX[i]! - cx;
      this.velY[i] = this.velY[i]! - cy;
      this.velZ[i] = this.velZ[i]! - cz;
      sumSq += this.velX[i]! ** 2 + this.velY[i]! ** 2 + this.velZ[i]! ** 2;
    }
    const targetSq = (3 * C.R * tempK) / this.molarMassKg;
    const meanSq = sumSq / this.nParticles;
    if (meanSq > 0) {
      const scale = Math.sqrt(targetSq / meanSq);
      for (let i = 0; i < this.nParticles; i += 1) {
        this.velX[i] = this.velX[i]! * scale;
        this.velY[i] = this.velY[i]! * scale;
        this.velZ[i] = this.velZ[i]! * scale;
      }
    }
    this.initialParticleX = this.posX.slice();
    this.timeSec = 0;
    this.workByJ = 0;
    this.heatInJ = 0;
    this.impulseRing.fill(0);
    this.timeRing.fill(0);
    this.ringIndex = 0;
    this.ringCount = 0;
    this.relaxed = false;
    this.energy0 = this.totalKineticEnergy();
    this.resetImpulseWindow();
  }

  volumeM3(): number {
    return this.pistonX * this.boxY * this.boxZ;
  }

  particleCount(): number {
    return this.nParticles;
  }

  speeds(out?: Float64Array): Float64Array {
    const result = out && out.length === this.nParticles ? out : new Float64Array(this.nParticles);
    for (let i = 0; i < this.nParticles; i += 1) {
      result[i] = Math.hypot(this.velX[i]!, this.velY[i]!, this.velZ[i]!);
    }
    return result;
  }

  meanSqSpeed(): number {
    let sum = 0;
    for (let i = 0; i < this.nParticles; i += 1) {
      sum += this.velX[i]! ** 2 + this.velY[i]! ** 2 + this.velZ[i]! ** 2;
    }
    return sum / this.nParticles;
  }

  measuredTemperatureK(): number {
    return temperatureFromMeanSqSpeed(this.molarMassKg, this.meanSqSpeed());
  }

  totalKineticEnergy(): number {
    return 0.5 * this.packetMassKg * this.nParticles * this.meanSqSpeed();
  }

  resetImpulseWindow(): void {
    this.impulseRing.fill(0);
    this.timeRing.fill(0);
    this.ringIndex = 0;
    this.ringCount = 0;
  }

  private recordImpulse(impulse: number, dt: number): void {
    this.impulseRing[this.ringIndex] = impulse;
    this.timeRing[this.ringIndex] = dt;
    this.ringIndex = (this.ringIndex + 1) % G.pressureWindowSteps;
    if (this.ringCount < G.pressureWindowSteps) this.ringCount += 1;
  }

  private windowPressure(): { pressure: number; windowSec: number } {
    let imp = 0;
    let time = 0;
    for (let i = 0; i < this.ringCount; i += 1) {
      imp += this.impulseRing[i]!;
      time += this.timeRing[i]!;
    }
    const area = 2 * (this.boxY * this.boxZ + this.pistonX * this.boxY + this.pistonX * this.boxZ);
    if (time <= 0) return { pressure: 0, windowSec: 0 };
    return { pressure: imp / (area * time), windowSec: time };
  }

  private collidePairs(): void {
    if (!this.collisions) return;
    const r2 = (2 * G.collisionRadiusM) ** 2;
    const cell = 2 * G.collisionRadiusM;
    const grid = new Map<string, number[]>();
    for (let i = 0; i < this.nParticles; i += 1) {
      const ix = Math.floor(this.posX[i]! / cell);
      const iy = Math.floor(this.posY[i]! / cell);
      const iz = Math.floor(this.posZ[i]! / cell);
      const key = `${ix},${iy},${iz}`;
      const bucket = grid.get(key);
      if (bucket) bucket.push(i);
      else grid.set(key, [i]);
    }
    for (let i = 0; i < this.nParticles; i += 1) {
      const ix = Math.floor(this.posX[i]! / cell);
      const iy = Math.floor(this.posY[i]! / cell);
      const iz = Math.floor(this.posZ[i]! / cell);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const bucket = grid.get(`${ix + dx},${iy + dy},${iz + dz}`);
            if (!bucket) continue;
            for (const j of bucket) {
              if (j <= i) continue;
              const rx = this.posX[i]! - this.posX[j]!;
              const ry = this.posY[i]! - this.posY[j]!;
              const rz = this.posZ[i]! - this.posZ[j]!;
              const d2 = rx * rx + ry * ry + rz * rz;
              if (d2 >= r2 || d2 <= 1e-18) continue;
              const vrelx = this.velX[i]! - this.velX[j]!;
              const vrely = this.velY[i]! - this.velY[j]!;
              const vrelz = this.velZ[i]! - this.velZ[j]!;
              const dot = vrelx * rx + vrely * ry + vrelz * rz;
              if (dot < 0) {
                const k = dot / d2;
                this.velX[i] = this.velX[i]! - k * rx;
                this.velY[i] = this.velY[i]! - k * ry;
                this.velZ[i] = this.velZ[i]! - k * rz;
                this.velX[j] = this.velX[j]! + k * rx;
                this.velY[j] = this.velY[j]! + k * ry;
                this.velZ[j] = this.velZ[j]! + k * rz;
              }
            }
          }
        }
      }
    }
  }

  step(dtSec: number): void {
    const dtSim = Math.max(1e-9, dtSec) * G.timeWarp;
    const m = this.packetMassKg;
    let u = 0;
    if (this.pistonMode === 'driven') {
      const next = Math.max(
        G.minPistonX,
        Math.min(G.maxPistonX, this.pistonX + this.pistonSpeed * dtSim),
      );
      u = (next - this.pistonX) / dtSim;
      this.pistonX = next;
    }
    for (let i = 0; i < this.nParticles; i += 1) {
      this.posX[i] = this.posX[i]! + this.velX[i]! * dtSim;
      this.posY[i] = this.posY[i]! + this.velY[i]! * dtSim;
      this.posZ[i] = this.posZ[i]! + this.velZ[i]! * dtSim;
    }
    let impulse = 0;
    this.pistonImpulse = 0;
    for (let i = 0; i < this.nParticles; i += 1) {
      let x = this.posX[i]!;
      let vx = this.velX[i]!;
      let vy = this.velY[i]!;
      let vz = this.velZ[i]!;
      if (x < 0) {
        x = -x;
        const j = 2 * m * Math.abs(vx);
        impulse += j;
        vx = -vx;
      }
      if (x > this.pistonX) {
        x = 2 * this.pistonX - x;
        const rel = vx - u;
        if (rel > 0) {
          const j = 2 * m * rel;
          impulse += j;
          this.pistonImpulse += j;
          vx = u - rel;
          if (this.pistonMode !== 'locked') this.workByJ += j * u;
        }
      }
      if (x < 0) x = 0;
      if (x > this.pistonX) x = this.pistonX;
      if (this.posY[i]! < 0) {
        this.posY[i] = -this.posY[i]!;
        impulse += 2 * m * Math.abs(vy);
        vy = -vy;
      } else if (this.posY[i]! > this.boxY) {
        this.posY[i] = 2 * this.boxY - this.posY[i]!;
        impulse += 2 * m * Math.abs(vy);
        vy = -vy;
      }
      if (this.posZ[i]! < 0) {
        this.posZ[i] = -this.posZ[i]!;
        impulse += 2 * m * Math.abs(vz);
        vz = -vz;
      } else if (this.posZ[i]! > this.boxZ) {
        this.posZ[i] = 2 * this.boxZ - this.posZ[i]!;
        impulse += 2 * m * Math.abs(vz);
        vz = -vz;
      }
      this.posX[i] = x;
      this.velX[i] = vx;
      this.velY[i] = vy;
      this.velZ[i] = vz;
    }
    if (this.collisions) this.collidePairs();
    if (this.wallMode !== 'adiabatic' && !this.relaxed) {
      const current = this.measuredTemperatureK();
      const target = Math.max(G.minTemperatureK, this.targetTemperatureK);
      if (current > 1e-9) {
        const alpha = 1 - Math.exp(-G.thermostatRatePerSec * Math.max(0, dtSec));
        const factor = Math.sqrt(1 + alpha * (target / current - 1));
        let before = 0;
        let after = 0;
        for (let i = 0; i < this.nParticles; i += 1) {
          const vx = this.velX[i]!;
          const vy = this.velY[i]!;
          const vz = this.velZ[i]!;
          before += vx * vx + vy * vy + vz * vz;
          this.velX[i] = vx * factor;
          this.velY[i] = vy * factor;
          this.velZ[i] = vz * factor;
          after += this.velX[i]! ** 2 + this.velY[i]! ** 2 + this.velZ[i]! ** 2;
        }
        this.heatInJ += 0.5 * m * (after - before);
      }
    }
    this.recordImpulse(impulse, dtSim);
    this.timeSec += dtSim;
    if (this.pressureMeasuredNow() > G.reliefPressurePa) {
      this.reliefEvents += 1;
    }
  }

  private pressureMeasuredNow(): number {
    return this.windowPressure().pressure;
  }

  expandTo(doubleLength = true): void {
    const target = doubleLength ? this.initialXLength * 2 : this.initialXLength;
    this.pistonX = Math.min(G.maxPistonX, Math.max(G.minPistonX, target));
    this.resetImpulseWindow();
  }

  setSpec(patch: Partial<GasBoxSpec>): void {
    const changedSpecies = patch.species !== undefined && patch.species !== this.species;
    const changedCount =
      patch.particleCount !== undefined && patch.particleCount !== this.nParticles;
    const changedSeed = patch.seed !== undefined && patch.seed !== this.seed;
    if (changedSpecies || changedCount || changedSeed) {
      this.species = patch.species ?? this.species;
      const count = Math.max(
        G.minParticles,
        Math.min(G.maxParticles, Math.round(patch.particleCount ?? this.nParticles)),
      );
      this.nParticles = count;
      this.posX = new Float64Array(count);
      this.posY = new Float64Array(count);
      this.posZ = new Float64Array(count);
      this.velX = new Float64Array(count);
      this.velY = new Float64Array(count);
      this.velZ = new Float64Array(count);
      this.seed = patch.seed ?? this.seed;
      this.rng = createSimRng(this.seed);
      this.impulseRing = new Float64Array(G.pressureWindowSteps);
      this.timeRing = new Float64Array(G.pressureWindowSteps);
      this.collisions = false;
      this.initialize(patch.temperatureK ?? this.measuredTemperatureK() ?? G.defaultTemperatureK);
      this.pistonMode = patch.pistonMode ?? this.pistonMode;
      this.wallMode = patch.wallMode ?? this.wallMode;
      this.targetTemperatureK = patch.targetTemperatureK ?? this.targetTemperatureK;
      this.pistonSpeed = patch.pistonSpeedMps ?? this.pistonSpeed;
      this.collisions = patch.collisions ?? false;
      return;
    }
    if (patch.moles !== undefined)
      this.moles = Math.max(G.minMoles, Math.min(G.maxMoles, patch.moles));
    if (patch.volumeM3 !== undefined && patch.pistonX === undefined) {
      this.pistonX = Math.max(
        G.minPistonX,
        Math.min(G.maxPistonX, patch.volumeM3 / (this.boxY * this.boxZ)),
      );
    }
    if (patch.pistonX !== undefined) {
      this.pistonX = Math.max(G.minPistonX, Math.min(G.maxPistonX, patch.pistonX));
    }
    if (patch.pistonMode !== undefined) this.pistonMode = patch.pistonMode;
    if (patch.wallMode !== undefined) this.wallMode = patch.wallMode;
    if (patch.targetTemperatureK !== undefined) {
      this.targetTemperatureK = Math.max(
        G.minTemperatureK,
        Math.min(G.maxTemperatureK, patch.targetTemperatureK),
      );
    }
    if (patch.pistonSpeedMps !== undefined) {
      this.pistonSpeed = Math.max(
        -G.maxPistonSpeedMps,
        Math.min(G.maxPistonSpeedMps, patch.pistonSpeedMps),
      );
    }
    if (patch.collisions !== undefined) {
      this.collisions = patch.collisions && this.nParticles <= G.collisionAutoOffAbove;
    }
  }

  reset(): void {
    this.initialize(this.targetTemperatureK);
  }

  diagnostics(stepMs = 0, stepIndex = 0): GasDiagnostics {
    void stepMs;
    void stepIndex;
    const speeds = this.speeds();
    const temperatureK = this.measuredTemperatureK();
    const stats = speedStats(this.molarMassKg, temperatureK);
    const hist = buildSpeedHistogram(speeds, this.molarMassKg, temperatureK);
    const v = this.volumeM3();
    const n = this.moles;
    const pressureIdeal = (n * C.R * temperatureK) / Math.max(1e-12, v);
    const win = this.windowPressure();
    const energy = this.totalKineticEnergy();
    const internalIdeal =
      (n * C.R * temperatureK) / (THERMO_CONFIG.species[this.species].gamma - 1);
    const numberDensity = (n * C.avogadro) / Math.max(1e-12, v);
    const nonFinite = ![
      temperatureK,
      pressureIdeal,
      win.pressure,
      energy,
      this.workByJ,
      this.heatInJ,
      ...Array.from(speeds.subarray(0, Math.min(8, speeds.length))),
    ].every(Number.isFinite);
    const sampleStride = Math.max(1, Math.ceil(this.nParticles / 900));
    const sampleCount = Math.ceil(this.nParticles / sampleStride);
    const samples = new Float32Array(sampleCount * 3);
    for (let k = 0; k < sampleCount; k += 1) {
      const i = k * sampleStride;
      const sp = Math.hypot(this.velX[i]!, this.velY[i]!, this.velZ[i]!);
      samples[k * 3] = this.posX[i]!;
      samples[k * 3 + 1] = this.posY[i]!;
      samples[k * 3 + 2] = sp;
    }
    return {
      particleCount: this.nParticles,
      species: this.species,
      molarMassKg: this.molarMassKg,
      moles: n,
      moleculesPerDot: moleculesPerDot(n, this.nParticles),
      volumeM3: v,
      boxX: this.pistonX,
      boxY: this.boxY,
      boxZ: this.boxZ,
      pistonX: this.pistonX,
      pistonMode: this.pistonMode,
      wallMode: this.wallMode,
      collisions: this.collisions,
      timeSec: this.timeSec,
      temperatureK,
      targetTemperatureK: this.targetTemperatureK,
      pressureMeasuredPa: win.pressure,
      pressureIdealPa: pressureIdeal,
      pressureBandPa: pressureIdeal / Math.sqrt(Math.max(1, this.nParticles)),
      pressureWindowSec: win.windowSec,
      vRms: stats.vRms,
      vMean: stats.vMean,
      vMp: stats.vMp,
      meanFreePathM: meanFreePath(
        this.molarMassKg,
        THERMO_CONFIG.species[this.species].diameterM,
        numberDensity,
      ),
      workByJ: this.workByJ,
      heatInJ: this.heatInJ,
      energyJ: energy,
      internalEnergyIdealJ: internalIdeal,
      energyResidualJ: energy - this.energy0 - this.heatInJ + this.workByJ,
      particleSamples: samples,
      particleSampleStride: sampleStride,
      histogram: hist,
      agreement: histogramAgreement(hist),
      relaxed: this.relaxed,
      quasiStaticWarning:
        this.pistonMode === 'driven' && Math.abs(this.pistonSpeed) > 0.15 * stats.vRms,
      reliefEvents: this.reliefEvents,
      nonFinite,
    };
  }

  positionsX(): Float64Array {
    return this.posX;
  }
  positionsY(): Float64Array {
    return this.posY;
  }
  positionsZ(): Float64Array {
    return this.posZ;
  }
  initialX(): Float64Array {
    return this.initialParticleX;
  }

  stateArray(): Float64Array {
    const out = new Float64Array(4 + this.nParticles * 6);
    out[0] = this.pistonX;
    out[1] = this.timeSec;
    out[2] = this.workByJ;
    out[3] = this.heatInJ;
    const base = 4;
    for (let i = 0; i < this.nParticles; i += 1) {
      out[base + i * 6] = this.posX[i]!;
      out[base + i * 6 + 1] = this.posY[i]!;
      out[base + i * 6 + 2] = this.posZ[i]!;
      out[base + i * 6 + 3] = this.velX[i]!;
      out[base + i * 6 + 4] = this.velY[i]!;
      out[base + i * 6 + 5] = this.velZ[i]!;
    }
    return out;
  }

  hash(stepIndex: number): string {
    return hashState(this.stateArray(), stepIndex);
  }

  snapshotBytes(): Uint8Array {
    const state = this.stateArray();
    const meta = new Float64Array([
      this.nParticles,
      this.moles,
      this.targetTemperatureK,
      this.pistonSpeed,
      this.rng.state(),
      this.collisions ? 1 : 0,
      this.wallMode === 'adiabatic' ? 0 : this.wallMode === 'isothermal' ? 1 : 2,
      this.pistonMode === 'locked' ? 0 : this.pistonMode === 'free' ? 1 : 2,
    ]);
    const packed = new Float64Array(meta.length + state.length);
    packed.set(meta, 0);
    packed.set(state, meta.length);
    return new Uint8Array(packed.buffer.slice(0));
  }

  restoreBytes(bytes: Uint8Array): void {
    try {
      const copy = bytes.slice();
      const packed = new Float64Array(copy.buffer);
      const metaLength = 8;
      const n = Math.round(packed[0] ?? 0);
      if (n <= 0 || packed.length < metaLength + 4 + n * 6) return;
      this.nParticles = n;
      this.moles = packed[1] ?? 1;
      this.targetTemperatureK = packed[2] ?? 300;
      this.pistonSpeed = packed[3] ?? 0;
      this.rng.setState(packed[4] ?? 901);
      this.collisions = (packed[5] ?? 0) > 0.5;
      this.wallMode =
        (packed[6] ?? 0) < 0.5 ? 'adiabatic' : (packed[6] ?? 1) < 1.5 ? 'isothermal' : 'heated';
      this.pistonMode =
        (packed[7] ?? 0) < 0.5 ? 'locked' : (packed[7] ?? 1) < 1.5 ? 'free' : 'driven';
      this.posX = new Float64Array(n);
      this.posY = new Float64Array(n);
      this.posZ = new Float64Array(n);
      this.velX = new Float64Array(n);
      this.velY = new Float64Array(n);
      this.velZ = new Float64Array(n);
      this.pistonX = packed[metaLength] ?? this.pistonX;
      this.timeSec = packed[metaLength + 1] ?? 0;
      this.workByJ = packed[metaLength + 2] ?? 0;
      this.heatInJ = packed[metaLength + 3] ?? 0;
      for (let i = 0; i < n; i += 1) {
        const b = metaLength + 4 + i * 6;
        this.posX[i] = packed[b]!;
        this.posY[i] = packed[b + 1]!;
        this.posZ[i] = packed[b + 2]!;
        this.velX[i] = packed[b + 3]!;
        this.velY[i] = packed[b + 4]!;
        this.velZ[i] = packed[b + 5]!;
      }
      this.energy0 = this.totalKineticEnergy();
      this.resetImpulseWindow();
    } catch {
      // ignore corrupt snapshot
    }
  }
}
