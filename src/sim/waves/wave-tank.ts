import { WAVES_CONFIG } from '../../config/waves';
import { mulberry32 } from '../../render/random';
import { WasmWaveTank } from '../wasm/waves';
import { findFringePeaks, type FringeReading } from './fringe';
import type { PhysiaCore } from '../wasm/core';

export interface WaveTankSourceSpec {
  id: string;
  kind: 'point' | 'line';
  xM: number;
  yM: number;
  lengthM?: number;
  angleDeg?: number;
  frequencyHz: number;
  amplitude: number;
  phaseRad: number;
  randomPhase?: boolean;
  enabled?: boolean;
}

export interface WaveTankBarrierSpec {
  readonly xM: number;
  readonly slitCount: number;
  readonly slitWidthM: number;
  readonly slitSpacingM: number;
  readonly thicknessM?: number;
}

export interface WaveTankOptions {
  readonly gridSize: number;
  readonly sizeM: number;
  readonly waveSpeedMps: number;
  readonly damping?: number;
  readonly absorbing?: boolean;
  readonly reflective?: boolean;
  readonly sources?: readonly WaveTankSourceSpec[];
  readonly barriers?: readonly WaveTankBarrierSpec[];
  readonly maxSubsteps?: number;
  readonly seed?: number;
  /** Optional Rust/WASM core for the 2D grid kernel. */
  readonly wasmCore?: PhysiaCore | null;
}

export interface WaveTankDiagnostics {
  readonly gridSize: number;
  readonly sizeM: number;
  readonly cellM: number;
  readonly waveSpeedMps: number;
  readonly timeSec: number;
  readonly dtLast: number;
  readonly substepsLast: number;
  readonly slowed: boolean;
  readonly nonFinite: boolean;
  readonly maxAbsEta: number;
  /** Alias used by the engine's light-screen sensor. */
  readonly maxEta: number;
  readonly energy: number;
  readonly cellsPerWavelength: number;
  readonly minWavelengthM: number;
  readonly dispersionWarning: boolean;
  readonly eta: Float32Array;
  readonly avgIntensity: Float32Array;
  readonly mask: Uint8Array;
  readonly stepMs: number;
}

export interface WaveSlicePoint {
  readonly positionM: number;
  readonly value: number;
}

export class WaveTank {
  readonly gridSize: number;
  readonly sizeM: number;
  readonly cellM: number;
  readonly waveSpeedMps: number;
  damping: number;
  readonly absorbing: boolean;
  readonly reflective: boolean;
  readonly maxSubsteps: number;
  currentEta: Float32Array;
  prevEta: Float32Array;
  nextEta: Float32Array;
  readonly mask: Uint8Array;
  readonly sponge: Float32Array;
  sources: WaveTankSourceSpec[];
  barriers: WaveTankBarrierSpec[];
  timeSec = 0;
  dtLast = 0;
  substepsLast = 0;
  slowed = false;
  nonFinite = false;
  private readonly sourceScratch: Float32Array;
  avgIntensity: Float32Array;
  private readonly avgRe: Float32Array;
  private readonly avgIm: Float32Array;
  private avgCount = 0;
  private readonly rng: ReturnType<typeof mulberry32>;
  private sourcePhases = new Map<string, number>();
  private readonly seedVal: number;
  private wasm: WasmWaveTank | null = null;

  constructor(options: WaveTankOptions) {
    const cfg = WAVES_CONFIG.tank;
    this.gridSize = options.gridSize;
    this.sizeM = options.sizeM;
    this.cellM = options.sizeM / options.gridSize;
    this.waveSpeedMps = options.waveSpeedMps;
    this.damping = options.damping ?? cfg.defaultDamping;
    this.absorbing = options.absorbing ?? !(options.reflective ?? false);
    this.reflective = options.reflective ?? false;
    this.maxSubsteps = options.maxSubsteps ?? WAVES_CONFIG.wave.cflFactor * 8;
    const n = this.gridSize;
    this.currentEta = new Float32Array(n * n);
    this.prevEta = new Float32Array(n * n);
    this.nextEta = new Float32Array(n * n);
    this.mask = new Uint8Array(n * n);
    this.sponge = new Float32Array(n * n);
    this.sourceScratch = new Float32Array(n * n);
    this.avgIntensity = new Float32Array(n * n);
    this.avgRe = new Float32Array(n * n);
    this.avgIm = new Float32Array(n * n);
    this.seedVal = options.seed ?? 17;
    this.rng = mulberry32(options.seed ?? 17);
    this.sources = (options.sources ?? []).map((s) => ({ ...s }));
    this.barriers = (options.barriers ?? []).map((b) => ({ ...b }));
    if (this.absorbing && !this.reflective) {
      const cells = Math.min(cfg.spongeCells, Math.floor(n / 6));
      for (let z = 0; z < n; z += 1) {
        for (let x = 0; x < n; x += 1) {
          const d = Math.min(x, z, n - 1 - x, n - 1 - z);
          this.sponge[z * n + x] = d < cells ? Math.pow(1 - d / cells, 2) : 0;
        }
      }
    }
    for (const s of this.sources) {
      this.sourcePhases.set(s.id, s.randomPhase ? this.rng.range(0, Math.PI * 2) : s.phaseRad);
    }
    this.rasterizeBarriers();
    if (options.wasmCore) {
      try {
        this.wasm = new WasmWaveTank(options.wasmCore, n);
        this.wasm.syncStatic(this.mask, this.sponge);
        this.wasm.syncState(this.currentEta, this.prevEta);
      } catch {
        this.wasm = null;
      }
    }
  }

  /** True when the 2D grid kernel runs on the Rust/WASM core. */
  get wasmAccelerated(): boolean {
    return this.wasm !== null;
  }

  setDamping(value: number): void {
    if (Number.isFinite(value) && value >= 0) this.damping = value;
  }

  dispose(): void {
    this.wasm?.dispose();
    this.wasm = null;
  }

  cflDt(): number {
    return (WAVES_CONFIG.tank.cflSafety * this.cellM) / (this.waveSpeedMps * Math.SQRT2);
  }

  private rasterizeBarriers(): void {
    const n = this.gridSize;
    const dx = this.cellM;
    this.mask.fill(0);
    for (const b of this.barriers) {
      const thickness = b.thicknessM ?? Math.max(1.5 * dx, 2 * dx);
      const ix = Math.round(b.xM / dx);
      const half = Math.max(1, Math.round(thickness / (2 * dx)));
      const span = (b.slitCount - 1) * b.slitSpacingM + b.slitWidthM;
      const center = this.sizeM / 2;
      for (let iz = 0; iz < n; iz += 1) {
        const y = iz * dx;
        if (span > 0 && y >= center - span / 2 && y <= center + span / 2) {
          let open = false;
          for (let k = 0; k < b.slitCount; k += 1) {
            const sc = center - span / 2 + b.slitWidthM / 2 + k * b.slitSpacingM;
            if (Math.abs(y - sc) <= b.slitWidthM / 2) {
              open = true;
              break;
            }
          }
          if (open) continue;
        }
        for (let d = -half; d <= half; d += 1) {
          const gx = ix + d;
          if (gx > 0 && gx < n - 1) this.mask[iz * n + gx] = 1;
        }
      }
    }
  }

  setSources(sources: readonly WaveTankSourceSpec[]): void {
    this.sources = sources.map((s) => ({ ...s }));
    this.sourcePhases = new Map(
      this.sources.map((s) => [s.id, s.randomPhase ? this.rng.range(0, Math.PI * 2) : s.phaseRad]),
    );
    this.resetAverage();
  }

  private resetAverage(): void {
    this.avgIntensity.fill(0);
    this.avgRe.fill(0);
    this.avgIm.fill(0);
    this.avgCount = 0;
    this.wasm?.resetAverage();
  }

  updateSource(id: string, patch: Partial<WaveTankSourceSpec>): boolean {
    const idx = this.sources.findIndex((s) => s.id === id);
    if (idx < 0) return false;
    const prev = this.sources[idx]!;
    this.sources[idx] = { ...prev, ...patch };
    if (patch.phaseRad !== undefined) this.sourcePhases.set(id, patch.phaseRad);
    if (patch.randomPhase !== undefined) {
      this.sourcePhases.set(id, patch.randomPhase ? this.rng.range(0, Math.PI * 2) : prev.phaseRad);
    }
    this.resetAverage();
    return true;
  }

  setBarriers(barriers: readonly WaveTankBarrierSpec[]): void {
    this.barriers = barriers.map((b) => ({ ...b }));
    this.rasterizeBarriers();
    this.wasm?.syncStatic(this.mask, this.sponge);
  }

  effectiveSlitWidthM(spec: WaveTankBarrierSpec): number {
    const quant = this.cellM;
    return Math.max(quant, Math.round(spec.slitWidthM / quant) * quant);
  }

  pulse(xM: number, yM: number, amplitude: number, radiusM: number): void {
    const n = this.gridSize;
    const dx = this.cellM;
    const cx = xM / dx;
    const cz = yM / dx;
    const r = Math.max(1, radiusM / dx);
    const x0 = Math.max(1, Math.floor(cx - 3 * r));
    const x1 = Math.min(n - 2, Math.ceil(cx + 3 * r));
    const z0 = Math.max(1, Math.floor(cz - 3 * r));
    const z1 = Math.min(n - 2, Math.ceil(cz + 3 * r));
    for (let iz = z0; iz <= z1; iz += 1) {
      for (let ix = x0; ix <= x1; ix += 1) {
        const d2 = (ix - cx) ** 2 + (iz - cz) ** 2;
        const val = amplitude * Math.exp(-d2 / (0.5 * r * r));
        const idx = iz * n + ix;
        this.currentEta[idx] = (this.currentEta[idx] ?? 0) + val;
        this.prevEta[idx] = this.currentEta[idx] ?? 0;
      }
    }
  }

  sampleEta(xM: number, yM: number): number {
    const n = this.gridSize;
    const gx = Math.max(0, Math.min(n - 1.001, xM / this.cellM));
    const gy = Math.max(0, Math.min(n - 1.001, yM / this.cellM));
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const ix1 = Math.min(n - 1, ix + 1);
    const iy1 = Math.min(n - 1, iy + 1);
    const a = this.currentEta[iy * n + ix] ?? 0;
    const b = this.currentEta[iy * n + ix1] ?? 0;
    const c = this.currentEta[iy1 * n + ix] ?? 0;
    const d = this.currentEta[iy1 * n + ix1] ?? 0;
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }

  sliceIntensityY(xM: number, y0M: number, y1M: number, samples = 161): WaveSlicePoint[] {
    const points: WaveSlicePoint[] = [];
    const n = this.gridSize;
    for (let i = 0; i < samples; i += 1) {
      const frac = samples > 1 ? i / (samples - 1) : 0.5;
      const y = y0M + (y1M - y0M) * frac;
      const gx = Math.max(0, Math.min(n - 1.001, xM / this.cellM));
      const gy = Math.max(0, Math.min(n - 1.001, y / this.cellM));
      const ix = Math.floor(gx);
      const iy = Math.floor(gy);
      const fx = gx - ix;
      const fy = gy - iy;
      const ix1 = Math.min(n - 1, ix + 1);
      const iy1 = Math.min(n - 1, iy + 1);
      const a = this.avgIntensity[iy * n + ix] ?? 0;
      const b = this.avgIntensity[iy * n + ix1] ?? 0;
      const c = this.avgIntensity[iy1 * n + ix] ?? 0;
      const d = this.avgIntensity[iy1 * n + ix1] ?? 0;
      points.push({
        positionM: y,
        value: (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy,
      });
    }
    return points;
  }

  measureFringeSpacing(xM: number, y0M: number, y1M: number, samples = 201): FringeReading | null {
    const dx = this.cellM;
    const xIdx = Math.max(1, Math.min(this.gridSize - 2, Math.round(xM / dx)));
    const profile: number[] = [];
    const n = this.gridSize;
    for (let i = 0; i < samples; i += 1) {
      const frac = samples > 1 ? i / (samples - 1) : 0.5;
      const y = y0M + (y1M - y0M) * frac;
      const iz = Math.max(1, Math.min(n - 2, Math.floor(y / dx)));
      const fz = Math.max(0, Math.min(1, y / dx - iz));
      const a = this.avgIntensity[iz * n + xIdx] ?? 0;
      const b = this.avgIntensity[(iz + 1) * n + xIdx] ?? 0;
      profile.push(a * (1 - fz) + b * fz);
    }
    // Light spatial smoothing suppresses residual time-average ripple so only
    // the broad interference maxima are picked.
    const w = 6;
    const smooth = profile.map((_, i) => {
      let sum = 0;
      let count = 0;
      for (let k = Math.max(0, i - w); k <= Math.min(profile.length - 1, i + w); k += 1) {
        sum += profile[k] ?? 0;
        count += 1;
      }
      return sum / count;
    });
    const reading = findFringePeaks(smooth, y0M, y1M, { minSpacingM: 2 * dx, minFraction: 0.45 });
    if (reading.peakCount < 2 || !(reading.spacingM > 0)) return null;
    return reading;
  }

  private inject(t: number): void {
    const n = this.gridSize;
    const dx = this.cellM;
    const sigma = WAVES_CONFIG.tank.sourceSigmaCells * dx;
    this.sourceScratch.fill(0);
    for (const s of this.sources) {
      if (s.enabled === false) continue;
      const basePhase = this.sourcePhases.get(s.id) ?? s.phaseRad;
      const idx = this.sources.indexOf(s);
      const phase = s.randomPhase
        ? basePhase +
          ((2 *
            Math.PI *
            (((Math.sin((this.seedVal + idx * 97 + Math.floor(t * 24)) * 12.9898) * 43758.5453) %
              1) +
              1)) %
            1)
        : basePhase;
      const drive = s.amplitude * Math.sin(2 * Math.PI * s.frequencyHz * t + phase);
      const addPoint = (px: number, py: number, weight: number): void => {
        const cx = px / dx;
        const cy = py / dx;
        const reach = Math.ceil(WAVES_CONFIG.tank.sourceSigmaCells * 2.6);
        const x0 = Math.max(1, Math.floor(cx - reach));
        const x1 = Math.min(n - 2, Math.ceil(cx + reach));
        const z0 = Math.max(1, Math.floor(cy - reach));
        const z1 = Math.min(n - 2, Math.ceil(cy + reach));
        for (let iz = z0; iz <= z1; iz += 1) {
          for (let ix = x0; ix <= x1; ix += 1) {
            const d2 = ((ix - cx) * dx) ** 2 + ((iz - cy) * dx) ** 2;
            const g = Math.exp(-d2 / (2 * sigma * sigma));
            const idx = iz * n + ix;
            this.sourceScratch[idx] = (this.sourceScratch[idx] ?? 0) + drive * g * weight;
          }
        }
      };
      if (s.kind === 'line' && (s.lengthM ?? 0) > 0) {
        const ang = ((s.angleDeg ?? 0) * Math.PI) / 180;
        for (let k = 0; k < 9; k += 1) {
          const off = (k / 8 - 0.5) * (s.lengthM ?? 0.2);
          addPoint(s.xM + Math.cos(ang) * off, s.yM + Math.sin(ang) * off, 1 / 9);
        }
      } else {
        addPoint(s.xM, s.yM, 1);
      }
    }
  }

  step(dtTarget: number, options?: { readonly maxSubsteps?: number }): WaveTankDiagnostics {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeTarget = Number.isFinite(dtTarget) && dtTarget > 0 ? dtTarget : 1 / 120;
    const dtCfl = this.cflDt();
    const cap = options?.maxSubsteps ?? this.maxSubsteps;
    const needed = Math.max(1, Math.ceil(safeTarget / dtCfl));
    const substeps = Math.min(needed, cap);
    const dt = Math.min(dtCfl, safeTarget / substeps);
    this.slowed = needed > cap;
    this.substepsLast = substeps;
    this.dtLast = dt;
    const n = this.gridSize;
    const c2dt2 = (this.waveSpeedMps * dt) ** 2;
    const damp = this.damping * dt;
    const spongeK = WAVES_CONFIG.tank.spongeStrength * dt;
    const activeFreq = this.sources
      .filter((src) => src.enabled !== false && src.frequencyHz > 0)
      .reduce((min, src) => Math.min(min, src.frequencyHz), Infinity);
    const demodFreq = Number.isFinite(activeFreq) ? activeFreq : 0;
    const demodTau = demodFreq > 0 ? Math.max(0.4, 2 / demodFreq) : 0.5;
    const demodSteps = demodFreq > 0 ? Math.max(1, Math.round(1 / (demodFreq * dt))) : 0;
    const incoherent = this.sources.some(
      (src) => src.enabled !== false && src.randomPhase === true,
    );
    if (this.wasm) {
      const wasm = this.wasm;
      wasm.syncState(this.currentEta, this.prevEta);
      const coeff = c2dt2 / (this.cellM * this.cellM);
      const mur = (this.waveSpeedMps * dt - this.cellM) / (this.waveSpeedMps * dt + this.cellM);
      const demodActive = demodFreq > 0 && !incoherent;
      const alpha = Math.min(1, dt / demodTau);
      for (let s = 0; s < substeps; s += 1) {
        this.inject(this.timeSec);
        const nextTime = this.timeSec + dt;
        const phase = 2 * Math.PI * demodFreq * nextTime;
        const flagged = wasm.substep(
          {
            dt,
            coeff,
            damp,
            spongeK,
            mur,
            cosPhase: demodActive ? Math.cos(phase) : 0,
            sinPhase: demodActive ? Math.sin(phase) : 0,
            demodSteps,
            incoherent,
            alpha,
            reflective: this.reflective,
            demodActive,
          },
          this.sourceScratch,
        );
        if (flagged) this.nonFinite = true;
        this.timeSec += dt;
      }
      wasm.readOut(this.currentEta, this.prevEta, this.avgIntensity);
    } else
      for (let s = 0; s < substeps; s += 1) {
        this.inject(this.timeSec);
        const u = this.currentEta;
        const up = this.prevEta;
        const un = this.nextEta;
        for (let iz = 1; iz < n - 1; iz += 1) {
          const row = iz * n;
          for (let ix = 1; ix < n - 1; ix += 1) {
            const idx = row + ix;
            if (this.mask[idx]) {
              un[idx] = 0;
              continue;
            }
            const e = u[idx] ?? 0;
            const ep = up[idx] ?? 0;
            const lap =
              (u[idx - 1] ?? 0) + (u[idx + 1] ?? 0) + (u[idx - n] ?? 0) + (u[idx + n] ?? 0) - 4 * e;
            let next = 2 * e - ep + (c2dt2 / (this.cellM * this.cellM)) * lap - damp * (e - ep);
            const sp = this.sponge[idx] ?? 0;
            if (sp > 0) next -= spongeK * sp * (e - ep);
            next += (this.sourceScratch[idx] ?? 0) * dt * dt * 24;
            if (!Number.isFinite(next)) {
              this.nonFinite = true;
              next = 0;
            }
            un[idx] = next;
          }
        }
        // edges: reflective Neumann walls or first-order Mur absorbing boundary
        const mur = (this.waveSpeedMps * dt - this.cellM) / (this.waveSpeedMps * dt + this.cellM);
        for (let ix = 0; ix < n; ix += 1) {
          if (this.reflective) {
            un[ix] = u[n + ix] ?? 0;
            un[(n - 1) * n + ix] = u[(n - 2) * n + ix] ?? 0;
          } else {
            un[ix] = (u[n + ix] ?? 0) + mur * ((un[n + ix] ?? 0) - (up[ix] ?? 0));
            un[(n - 1) * n + ix] =
              (u[(n - 2) * n + ix] ?? 0) +
              mur * ((un[(n - 2) * n + ix] ?? 0) - (up[(n - 1) * n + ix] ?? 0));
          }
        }
        for (let iz = 0; iz < n; iz += 1) {
          if (this.reflective) {
            un[iz * n] = u[iz * n + 1] ?? 0;
            un[iz * n + n - 1] = u[iz * n + n - 2] ?? 0;
          } else {
            un[iz * n] = (u[iz * n + 1] ?? 0) + mur * ((un[iz * n + 1] ?? 0) - (up[iz * n] ?? 0));
            un[iz * n + n - 1] =
              (u[iz * n + n - 2] ?? 0) +
              mur * ((un[iz * n + n - 2] ?? 0) - (up[iz * n + n - 1] ?? 0));
          }
        }
        const tmp = this.prevEta;
        this.prevEta = this.currentEta;
        this.currentEta = this.nextEta;
        this.nextEta = tmp;
        this.timeSec += dt;
        const avg = this.avgIntensity;
        const cur = this.currentEta;
        // Lock-in average over whole source periods: accumulate eta·e^{iωt} and
        // publish |complex amplitude|² once per period. This removes the 2ω
        // intensity ripple from the probe line while keeping the steady fringes.
        if (demodFreq > 0 && !incoherent) {
          const phase = 2 * Math.PI * demodFreq * this.timeSec;
          const cph = Math.cos(phase);
          const sph = Math.sin(phase);
          const re = this.avgRe;
          const im = this.avgIm;
          for (let i = 0; i < cur.length; i += 1) {
            const v = cur[i] ?? 0;
            re[i] = (re[i] ?? 0) + v * cph;
            im[i] = (im[i] ?? 0) + v * sph;
          }
          this.avgCount += 1;
          if (this.avgCount >= demodSteps) {
            const norm = 1 / Math.max(1, this.avgCount);
            for (let i = 0; i < cur.length; i += 1) {
              const rv = (re[i] ?? 0) * norm;
              const iv = (im[i] ?? 0) * norm;
              avg[i] = rv * rv + iv * iv;
              re[i] = 0;
              im[i] = 0;
            }
            this.avgCount = 0;
          }
        } else {
          const alpha = Math.min(1, dt / demodTau);
          for (let i = 0; i < cur.length; i += 1) {
            const v = cur[i] ?? 0;
            avg[i] = (avg[i] ?? 0) + (v * v - (avg[i] ?? 0)) * alpha;
          }
        }
      }
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return this.diagnostics(ended - started);
  }

  diagnostics(stepMs = 0): WaveTankDiagnostics {
    let maxAbs = 0;
    let energy = 0;
    for (let i = 0; i < this.currentEta.length; i += 1) {
      const v = this.currentEta[i] ?? 0;
      const a = Math.abs(v);
      if (a > maxAbs) maxAbs = a;
      energy += v * v;
    }
    const minWavelength = this.sources
      .filter((s) => s.enabled !== false && s.frequencyHz > 0)
      .reduce((min, s) => Math.min(min, this.waveSpeedMps / s.frequencyHz), Infinity);
    const cellsPerWavelength = Number.isFinite(minWavelength) ? minWavelength / this.cellM : 0;
    return {
      gridSize: this.gridSize,
      sizeM: this.sizeM,
      cellM: this.cellM,
      waveSpeedMps: this.waveSpeedMps,
      timeSec: this.timeSec,
      dtLast: this.dtLast,
      substepsLast: this.substepsLast,
      slowed: this.slowed,
      nonFinite: this.nonFinite,
      maxAbsEta: maxAbs,
      maxEta: maxAbs,
      energy,
      cellsPerWavelength,
      minWavelengthM: Number.isFinite(minWavelength) ? minWavelength : 0,
      dispersionWarning:
        cellsPerWavelength > 0 &&
        cellsPerWavelength < WAVES_CONFIG.tank.dispersionMinCellsPerWavelength,
      eta: this.currentEta,
      avgIntensity: this.avgIntensity,
      mask: this.mask,
      stepMs,
    };
  }

  hash(): string {
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    const mix = (v: number): void => {
      const q = Number.isFinite(v) ? Math.round(v * 1e5) : 0;
      h ^= BigInt.asUintN(64, BigInt(q));
      h = (h * prime) & mask;
    };
    mix(this.timeSec);
    for (let i = 0; i < this.currentEta.length; i += 7) mix(this.currentEta[i] ?? 0);
    return h.toString(16).padStart(16, '0');
  }

  snapshot(): Uint8Array {
    const header = new Float64Array(4);
    header[0] = this.gridSize;
    header[1] = this.timeSec;
    header[2] = this.cellM;
    header[3] = this.waveSpeedMps;
    const bytes = new Uint8Array(
      1 + header.byteLength + this.currentEta.byteLength + this.prevEta.byteLength,
    );
    bytes[0] = 8;
    bytes.set(new Uint8Array(header.buffer), 1);
    bytes.set(new Uint8Array(this.currentEta.buffer), 1 + header.byteLength);
    bytes.set(
      new Uint8Array(this.prevEta.buffer),
      1 + header.byteLength + this.currentEta.byteLength,
    );
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 32 + this.currentEta.byteLength * 2) return;
    const header = new Float64Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + 33),
    );
    if (Math.round(header[0] ?? 0) !== this.gridSize) return;
    this.timeSec = header[1] ?? 0;
    const start = 1 + 32;
    this.currentEta = new Float32Array(
      bytes.buffer.slice(
        bytes.byteOffset + start,
        bytes.byteOffset + start + this.currentEta.byteLength,
      ),
    );
    this.prevEta = new Float32Array(
      bytes.buffer.slice(
        bytes.byteOffset + start + this.currentEta.byteLength,
        bytes.byteOffset + start + 2 * this.currentEta.byteLength,
      ),
    );
    this.nextEta = new Float32Array(this.currentEta.length);
  }
}

export { findFringePeaks };
export type { FringeReading };
