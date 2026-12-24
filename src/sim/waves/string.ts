import { WAVES_CONFIG } from '../../config/waves';
import { membraneFrequency, stringFrequency } from './formulas';

export interface StringOptions {
  readonly lengthM?: number;
  readonly tensionN?: number;
  readonly densityKgM?: number;
  readonly harmonic?: number;
  readonly amplitude?: number;
  readonly damping?: number;
  readonly endMode?: 'fixed-fixed' | 'fixed-free';
  readonly cells?: number;
  readonly pluckPosition?: number;
  readonly driveAtEnd?: boolean;
  readonly driveFrequencyHz?: number;
  readonly seed?: number;
}

export interface StringDiagnostics {
  readonly cells: number;
  readonly lengthM: number;
  readonly waveSpeedMps: number;
  readonly fixedFrequencyHz: number;
  readonly secondHarmonicHz: number;
  readonly measuredFrequencyHz: number | null;
  readonly harmonic: number;
  readonly endMode: 'fixed-fixed' | 'fixed-free';
  readonly timeSec: number;
  readonly dtLast: number;
  readonly substepsLast: number;
  readonly nonFinite: boolean;
  readonly maxAbsDisplacement: number;
  readonly displacement: Float32Array;
  readonly modes: readonly { readonly n: number; readonly frequencyHz: number }[];
}

export function stringFixedFrequency(
  tensionN: number,
  densityKgM: number,
  lengthM: number,
  n = 1,
  ends: 'fixed-fixed' | 'fixed-free' = 'fixed-fixed',
): number {
  return stringFrequency(tensionN, densityKgM, lengthM, n, ends);
}

export class StringSystem {
  readonly cells: number;
  readonly lengthM: number;
  readonly tensionN: number;
  readonly densityKgM: number;
  readonly amplitude: number;
  readonly damping: number;
  readonly endMode: 'fixed-fixed' | 'fixed-free';
  readonly pluckPosition: number;
  readonly driveAtEnd: boolean;
  readonly driveFrequencyHz: number;
  readonly harmonic: number;
  readonly waveSpeedMps: number;
  readonly dx: number;
  y: Float32Array;
  yPrev: Float32Array;
  yNext: Float32Array;
  timeSec = 0;
  dtLast = 0;
  substepsLast = 0;
  nonFinite = false;
  private crossings: number[] = [];
  private lastSign = 1;
  private sampleXIndex: number;

  constructor(options?: StringOptions) {
    const cfg = WAVES_CONFIG.string;
    this.cells = options?.cells ?? cfg.cells;
    this.lengthM = options?.lengthM ?? cfg.defaultLengthM;
    this.tensionN = options?.tensionN ?? cfg.defaultTensionN;
    this.densityKgM = options?.densityKgM ?? cfg.defaultDensityKgM;
    this.amplitude = options?.amplitude ?? cfg.defaultAmplitude;
    this.damping = options?.damping ?? 0.002;
    this.endMode = options?.endMode ?? 'fixed-fixed';
    this.pluckPosition = options?.pluckPosition ?? 0.5;
    this.harmonic = options?.harmonic ?? 1;
    this.driveAtEnd = options?.driveAtEnd ?? false;
    this.driveFrequencyHz =
      options?.driveFrequencyHz ??
      stringFixedFrequency(
        this.tensionN,
        this.densityKgM,
        this.lengthM,
        this.harmonic,
        this.endMode,
      );
    this.waveSpeedMps = Math.sqrt(this.tensionN / this.densityKgM);
    this.dx = this.lengthM / (this.cells - 1);
    this.y = new Float32Array(this.cells);
    this.yPrev = new Float32Array(this.cells);
    this.yNext = new Float32Array(this.cells);
    this.sampleXIndex = Math.min(this.cells - 2, Math.max(1, Math.round(this.cells * 0.25)));
    this.initShape();
  }

  private initShape(): void {
    for (const i of [this.y, this.yPrev]) {
      for (let k = 0; k < this.cells; k += 1) {
        const x = k / (this.cells - 1);
        if (this.endMode === 'fixed-free' && this.harmonic === 1) {
          i[k] = this.amplitude * Math.sin((Math.PI / 2) * x);
        } else {
          const m = this.endMode === 'fixed-free' ? 2 * this.harmonic - 1 : this.harmonic;
          i[k] = this.amplitude * Math.sin(m * Math.PI * x);
        }
      }
      if (this.endMode === 'fixed-fixed') {
        i[0] = 0;
        i[this.cells - 1] = 0;
      } else {
        i[0] = 0;
        i[this.cells - 1] = i[this.cells - 2] ?? i[this.cells - 1] ?? 0;
      }
    }
  }

  pluck(position = this.pluckPosition): void {
    const pos = Math.min(0.95, Math.max(0.05, position));
    for (let k = 0; k < this.cells; k += 1) {
      const x = k / (this.cells - 1);
      const tri = x <= pos ? x / pos : (1 - x) / (1 - pos);
      const val = this.amplitude * tri;
      this.y[k] = val;
      this.yPrev[k] = val;
    }
    if (this.endMode === 'fixed-fixed') {
      this.y[0] = 0;
      this.y[this.cells - 1] = 0;
      this.yPrev[0] = 0;
      this.yPrev[this.cells - 1] = 0;
    }
  }

  fixedFrequency(n = 1): number {
    return stringFixedFrequency(this.tensionN, this.densityKgM, this.lengthM, n, this.endMode);
  }

  secondHarmonic(): number {
    return this.fixedFrequency(2);
  }

  modes(count = 6): readonly { readonly n: number; readonly frequencyHz: number }[] {
    if (this.endMode === 'fixed-free') {
      return Array.from({ length: count }, (_, i) => ({
        n: 2 * (i + 1) - 1,
        frequencyHz: this.fixedFrequency(i + 1),
      }));
    }
    return Array.from({ length: count }, (_, i) => ({
      n: i + 1,
      frequencyHz: (i + 1) * this.fixedFrequency(1),
    }));
  }

  cflDt(): number {
    return (WAVES_CONFIG.string.cflSafety * this.dx) / this.waveSpeedMps;
  }

  step(dtTarget: number, options?: { readonly maxSubsteps?: number }): StringDiagnostics {
    const safeTarget = Number.isFinite(dtTarget) && dtTarget > 0 ? dtTarget : 1 / 120;
    const dtCfl = this.cflDt();
    const cap = options?.maxSubsteps ?? WAVES_CONFIG.string.maxSubsteps;
    const needed = Math.max(1, Math.ceil(safeTarget / dtCfl));
    const substeps = Math.min(needed, cap);
    const dt = Math.min(dtCfl, safeTarget / substeps);
    this.substepsLast = substeps;
    this.dtLast = dt;
    const c2 = (this.waveSpeedMps * dt) ** 2 / (this.dx * this.dx);
    const damp = this.damping * dt;
    const n = this.cells;
    for (let s = 0; s < substeps; s += 1) {
      const t = this.timeSec;
      for (let i = 1; i < n - 1; i += 1) {
        const e = this.y[i]!;
        const ep = this.yPrev[i]!;
        let next =
          2 * e - ep + c2 * ((this.y[i - 1] ?? 0) + (this.y[i + 1] ?? 0) - 2 * e) - damp * (e - ep);
        if (this.driveAtEnd && i === n - 2) {
          next = this.amplitude * Math.sin(2 * Math.PI * this.driveFrequencyHz * t);
        }
        if (!Number.isFinite(next)) {
          this.nonFinite = true;
          next = 0;
        }
        this.yNext[i] = next;
      }
      if (this.endMode === 'fixed-fixed') {
        this.yNext[0] = 0;
        this.yNext[n - 1] = 0;
      } else {
        this.yNext[0] = 0;
        this.yNext[n - 1] = this.yNext[n - 2] ?? 0;
      }
      const tmp = this.yPrev;
      this.yPrev = this.y;
      this.y = this.yNext;
      this.yNext = tmp;
      this.timeSec += dt;
      const sample = this.y[this.sampleXIndex] ?? 0;
      const sign = sample >= 0 ? 1 : -1;
      if (sign !== this.lastSign) {
        this.crossings.push(this.timeSec);
        if (this.crossings.length > 20) this.crossings.shift();
        this.lastSign = sign;
      }
    }
    return this.diagnostics();
  }

  measuredFrequency(): number | null {
    if (this.crossings.length < 3) return null;
    const recent = this.crossings.slice(-6);
    const total = (recent[recent.length - 1] ?? 0) - (recent[0] ?? 0);
    if (!(total > 0)) return null;
    const halfPeriods = recent.length - 1;
    return halfPeriods / (2 * total);
  }

  diagnostics(): StringDiagnostics {
    let maxAbs = 0;
    for (const v of this.y) maxAbs = Math.max(maxAbs, Math.abs(v));
    return {
      cells: this.cells,
      lengthM: this.lengthM,
      waveSpeedMps: this.waveSpeedMps,
      fixedFrequencyHz: this.fixedFrequency(this.harmonic),
      secondHarmonicHz: this.secondHarmonic(),
      measuredFrequencyHz: this.measuredFrequency(),
      harmonic: this.harmonic,
      endMode: this.endMode,
      timeSec: this.timeSec,
      dtLast: this.dtLast,
      substepsLast: this.substepsLast,
      nonFinite: this.nonFinite,
      maxAbsDisplacement: maxAbs,
      displacement: this.y,
      modes: this.modes(6),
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
    for (let i = 0; i < this.y.length; i += 3) mix(this.y[i] ?? 0);
    return h.toString(16).padStart(16, '0');
  }

  snapshot(): Uint8Array {
    const buf = new Float32Array(2 + this.cells * 2);
    buf[0] = this.timeSec;
    buf[1] = this.cells;
    buf.set(this.y, 2);
    buf.set(this.yPrev, 2 + this.cells);
    const bytes = new Uint8Array(1 + buf.byteLength);
    bytes[0] = 9;
    bytes.set(new Uint8Array(buf.buffer), 1);
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 4 + this.cells * 8) return;
    const buf = new Float32Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + bytes.byteLength),
    );
    if (Math.round(buf[1] ?? 0) !== this.cells) return;
    this.timeSec = buf[0] ?? 0;
    this.y.set(buf.subarray(2, 2 + this.cells));
    this.yPrev.set(buf.subarray(2 + this.cells, 2 + 2 * this.cells));
    this.yNext.fill(0);
  }
}

export interface MembraneOptions {
  readonly sizeM?: number;
  readonly waveSpeedMps?: number;
  readonly modeM?: number;
  readonly modeN?: number;
}

export class MembraneSystem {
  readonly sizeM: number;
  readonly waveSpeedMps: number;
  readonly modeM: number;
  readonly modeN: number;

  constructor(options?: MembraneOptions) {
    this.sizeM = options?.sizeM ?? 1;
    this.waveSpeedMps = options?.waveSpeedMps ?? 120;
    this.modeM = options?.modeM ?? 1;
    this.modeN = options?.modeN ?? 1;
  }

  frequency(m: number, n: number): number {
    return membraneFrequency(this.waveSpeedMps, this.sizeM, this.sizeM, m, n);
  }

  modes(
    mMax: number,
    nMax: number,
  ): readonly { readonly m: number; readonly n: number; readonly frequencyHz: number }[] {
    const out: { m: number; n: number; frequencyHz: number }[] = [];
    for (let m = 1; m <= mMax; m += 1) {
      for (let n = 1; n <= nMax; n += 1) out.push({ m, n, frequencyHz: this.frequency(m, n) });
    }
    return out.sort((a, b) => a.frequencyHz - b.frequencyHz);
  }

  /** Nodal pattern sampled on a grid in [-1,1] (sign of mode shape). */
  nodalPattern(m = this.modeM, n = this.modeN, cells = 48): Float32Array {
    const out = new Float32Array(cells * cells);
    for (let iz = 0; iz < cells; iz += 1) {
      for (let ix = 0; ix < cells; ix += 1) {
        const x = (ix + 0.5) / cells;
        const z = (iz + 0.5) / cells;
        out[iz * cells + ix] = Math.sin(m * Math.PI * x) * Math.sin(n * Math.PI * z);
      }
    }
    return out;
  }
}
