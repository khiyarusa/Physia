import { FLUIDS_CONFIG } from '../../config/fluids';

export interface HeightfieldFloatSpec {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly density: number;
  readonly color?: string;
}

export interface HeightfieldFloatState {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly vy: number;
  readonly width: number;
  readonly height: number;
  readonly density: number;
  readonly submergedFraction: number;
  readonly buoyancyN: number;
  readonly color: string;
}

export interface HeightfieldOptions {
  readonly sizeM?: number;
  readonly depthM?: number;
  readonly gridSize?: number;
  readonly damping?: number;
  readonly reflectiveWalls?: boolean;
  readonly gravity?: number;
  readonly seed?: number;
  readonly maxSubsteps?: number;
}

export interface HeightfieldDiagnostics {
  readonly gridSize: number;
  readonly timeSec: number;
  readonly celerity: number;
  readonly waveMakerAmplitude: number;
  readonly waveMakerFrequency: number;
  readonly waveMakerOn: boolean;
  readonly maxEta: number;
  readonly minEta: number;
  readonly energy: number;
  readonly dtLast: number;
  readonly substepsLast: number;
  readonly slowed: boolean;
  readonly nonFinite: boolean;
  readonly floats: readonly HeightfieldFloatState[];
  readonly eta: Float32Array;
  readonly stepMs: number;
}

interface FloatInternal {
  id: string;
  x: number;
  z: number;
  y: number;
  vy: number;
  width: number;
  height: number;
  density: number;
  submergedFraction: number;
  buoyancyN: number;
  color: string;
}

export class HeightfieldSystem {
  readonly sizeM: number;
  readonly depthM: number;
  readonly gridSize: number;
  damping: number;
  readonly reflectiveWalls: boolean;
  readonly gravity: number;
  readonly celerity: number;
  readonly dx: number;
  readonly maxSubsteps: number;
  eta: Float32Array;
  etaPrev: Float32Array;
  etaNext: Float32Array;
  timeSec = 0;
  waveMakerOn = false;
  waveMakerAmplitude: number = FLUIDS_CONFIG.heightfield.waveAmplitudeM;
  waveMakerFrequency: number = FLUIDS_CONFIG.heightfield.waveFrequencyHz;
  rainRate = 0;
  dtLast = 0;
  substepsLast = 0;
  slowed = false;
  nonFinite = false;
  floats: FloatInternal[] = [];
  private readonly sponge: Float32Array;
  private rngState: number;
  private rainAccumulator = 0;
  private sourceScratch: Float32Array;
  private readonly cellSize: number;

  constructor(options?: HeightfieldOptions) {
    const cfg = FLUIDS_CONFIG.heightfield;
    this.sizeM = options?.sizeM ?? cfg.defaultSizeM;
    this.depthM = options?.depthM ?? cfg.defaultDepthM;
    this.gridSize = options?.gridSize ?? 128;
    this.damping = options?.damping ?? cfg.defaultDamping;
    this.reflectiveWalls = options?.reflectiveWalls ?? false;
    this.gravity = options?.gravity ?? cfg.gravityMps2;
    this.celerity = Math.sqrt(this.gravity * this.depthM);
    this.dx = this.sizeM / this.gridSize;
    this.maxSubsteps = options?.maxSubsteps ?? cfg.maxSubstepsPerTick;
    this.rngState = (options?.seed ?? 11) >>> 0;
    const n = this.gridSize * this.gridSize;
    this.eta = new Float32Array(n);
    this.etaPrev = new Float32Array(n);
    this.etaNext = new Float32Array(n);
    this.sourceScratch = new Float32Array(n);
    this.sponge = new Float32Array(n);
    this.cellSize = this.dx;
    if (!this.reflectiveWalls) {
      const cells = Math.min(cfg.spongeCells, Math.floor(this.gridSize / 6));
      for (let iz = 0; iz < this.gridSize; iz += 1) {
        for (let ix = 0; ix < this.gridSize; ix += 1) {
          const dist = Math.min(ix, iz, this.gridSize - 1 - ix, this.gridSize - 1 - iz);
          this.sponge[iz * this.gridSize + ix] = dist < cells ? 1 - dist / cells : 0;
        }
      }
    }
  }

  private nextRandom(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  sampleEta(x: number, z: number): number {
    const gx = Math.max(0, Math.min(this.gridSize - 1, x / this.dx));
    const gz = Math.max(0, Math.min(this.gridSize - 1, z / this.dx));
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const ix1 = Math.min(this.gridSize - 1, ix + 1);
    const iz1 = Math.min(this.gridSize - 1, iz + 1);
    const e00 = this.eta[iz * this.gridSize + ix] ?? 0;
    const e10 = this.eta[iz * this.gridSize + ix1] ?? 0;
    const e01 = this.eta[iz1 * this.gridSize + ix] ?? 0;
    const e11 = this.eta[iz1 * this.gridSize + ix1] ?? 0;
    return (e00 * (1 - fx) + e10 * fx) * (1 - fz) + (e01 * (1 - fx) + e11 * fx) * fz;
  }

  setWaveMaker(enabled: boolean, amplitude?: number, frequencyHz?: number): void {
    this.waveMakerOn = enabled;
    if (amplitude !== undefined) this.waveMakerAmplitude = amplitude;
    if (frequencyHz !== undefined) this.waveMakerFrequency = frequencyHz;
  }

  setRain(ratePerSec: number): void {
    this.rainRate = ratePerSec;
  }

  pulse(x: number, z: number, amplitude: number, radiusM: number): void {
    const n = this.gridSize;
    const r2 = radiusM * radiusM;
    const ix0 = Math.max(0, Math.floor((x - radiusM) / this.dx));
    const ix1 = Math.min(n - 1, Math.ceil((x + radiusM) / this.dx));
    const iz0 = Math.max(0, Math.floor((z - radiusM) / this.dx));
    const iz1 = Math.min(n - 1, Math.ceil((z + radiusM) / this.dx));
    for (let iz = iz0; iz <= iz1; iz += 1) {
      for (let ix = ix0; ix <= ix1; ix += 1) {
        const px = (ix + 0.5) * this.dx - x;
        const pz = (iz + 0.5) * this.dx - z;
        const d2 = px * px + pz * pz;
        if (d2 > r2) continue;
        const w = Math.exp(-(d2 / (0.35 * r2)));
        this.eta[iz * n + ix] = (this.eta[iz * n + ix] ?? 0) + amplitude * w;
        this.etaPrev[iz * n + ix] = this.eta[iz * n + ix] ?? 0;
      }
    }
  }

  addFloat(spec: HeightfieldFloatSpec): HeightfieldFloatState {
    const ratio = spec.density / 1000;
    const yEq = this.sampleEta(spec.x, spec.z) + spec.height * (0.5 - Math.min(1, ratio));
    const f: FloatInternal = {
      id: spec.id,
      x: spec.x,
      z: spec.z,
      y: yEq,
      vy: 0,
      width: spec.width,
      height: spec.height,
      density: spec.density,
      submergedFraction: ratio,
      buoyancyN: 1000 * spec.width * spec.height * this.depthM * ratio * this.gravity,
      color: spec.color ?? '#B45309',
    };
    this.floats.push(f);
    return this.floatState(f);
  }

  removeFloat(id: string): void {
    this.floats = this.floats.filter((f) => f.id !== id);
  }

  private floatState(f: FloatInternal): HeightfieldFloatState {
    const surf = this.sampleEta(f.x, f.z);
    const bottom = f.y - f.height / 2;
    const submerged = Math.max(0, Math.min(1, (surf - bottom) / f.height));
    return {
      id: f.id,
      x: f.x,
      z: f.z,
      y: f.y,
      vy: f.vy,
      width: f.width,
      height: f.height,
      density: f.density,
      submergedFraction: submerged,
      buoyancyN: 1000 * f.width * f.height * this.depthM * submerged * this.gravity,
      color: f.color,
    };
  }

  private updateFloats(dt: number): void {
    const cfg = FLUIDS_CONFIG.heightfield;
    for (const f of this.floats) {
      const surf = this.sampleEta(f.x, f.z);
      const ratio = Math.min(1, f.density / 1000);
      const yEq = surf + f.height * (0.5 - ratio);
      // spring-damper toward Archimedean equilibrium (documented shallow-water buoyancy model)
      const omega = Math.sqrt((this.gravity * Math.min(1, ratio)) / Math.max(f.height, 0.05)) * 2.4;
      const stiffness = omega * omega;
      const damping = 2 * 0.7 * omega;
      const ay = -stiffness * (f.y - yEq) - damping * f.vy;
      f.vy += ay * dt;
      f.y += f.vy * dt;
      // keep bounded within water column
      if (!Number.isFinite(f.y + f.vy)) {
        this.nonFinite = true;
        f.vy = 0;
        f.y = yEq;
      }
      const bottom = f.y - f.height / 2;
      f.submergedFraction = Math.max(0, Math.min(1, (surf - bottom) / f.height));
      f.buoyancyN = 1000 * f.width * f.height * this.depthM * f.submergedFraction * this.gravity;
      void cfg;
    }
  }

  step(dtTarget: number, options?: { readonly maxSubsteps?: number }): HeightfieldDiagnostics {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = FLUIDS_CONFIG.heightfield;
    const c = this.celerity;
    const dtCfl = (0.9 * this.dx) / (c * Math.SQRT2);
    const cap = options?.maxSubsteps ?? this.maxSubsteps;
    const needed = Math.max(1, Math.ceil(dtTarget / dtCfl));
    const substeps = Math.min(needed, cap);
    const dt = Math.min(dtCfl, dtTarget / substeps);
    this.slowed = needed > cap;
    this.substepsLast = substeps;
    this.dtLast = dt;
    const n = this.gridSize;
    const c2 = c * c;
    const dx2 = this.dx * this.dx;
    const innov = this.etaNext;
    for (let s = 0; s < substeps; s += 1) {
      const t = this.timeSec;
      this.sourceScratch.fill(0);
      if (this.rainRate > 0) {
        this.rainAccumulator += this.rainRate * dt;
        while (this.rainAccumulator >= 1) {
          this.rainAccumulator -= 1;
          const rx = 0.15 * this.sizeM + this.nextRandom() * 0.7 * this.sizeM;
          const rz = 0.15 * this.sizeM + this.nextRandom() * 0.7 * this.sizeM;
          this.pulse(rx, rz, -0.004, 0.12);
        }
      }
      for (let iz = 1; iz < n - 1; iz += 1) {
        const row = iz * n;
        for (let ix = 1; ix < n - 1; ix += 1) {
          const idx = row + ix;
          const e = this.eta[idx]!;
          const ep = this.etaPrev[idx]!;
          const lap =
            (this.eta[idx - 1]! +
              this.eta[idx + 1]! +
              this.eta[idx - n]! +
              this.eta[idx + n]! -
              4 * e) /
            dx2;
          let eNext = 2 * e - ep + dt * dt * (c2 * lap) - this.damping * dt * (e - ep);
          if (!this.reflectiveWalls) {
            const sp = this.sponge[idx]!;
            if (sp > 0) eNext -= sp * cfg.spongeStrength * (e - ep);
          }
          // wave maker paddle on the left boundary columns
          if (this.waveMakerOn && ix <= 2) {
            const target =
              this.waveMakerAmplitude * Math.sin(2 * Math.PI * this.waveMakerFrequency * (t + dt));
            const blend = ix === 1 ? 1 : 0.5;
            eNext = eNext * (1 - blend) + target * blend;
          }
          if (ix === 0 || iz === 0 || ix === n - 1 || iz === n - 1) {
            eNext = this.reflectiveWalls ? e : 0;
          }
          if (!Number.isFinite(eNext)) {
            this.nonFinite = true;
            eNext = 0;
          }
          innov[idx] = eNext;
        }
      }
      // copy boundary values
      for (let ix = 0; ix < n; ix += 1) {
        innov[ix] = this.reflectiveWalls ? (this.eta[ix] ?? 0) : 0;
        innov[(n - 1) * n + ix] = this.reflectiveWalls ? (this.eta[(n - 1) * n + ix] ?? 0) : 0;
      }
      for (let iz = 0; iz < n; iz += 1) {
        innov[iz * n] = this.reflectiveWalls ? (this.eta[iz * n] ?? 0) : 0;
        innov[iz * n + n - 1] = this.reflectiveWalls ? (this.eta[iz * n + n - 1] ?? 0) : 0;
      }
      const tmp = this.etaPrev;
      this.etaPrev = this.eta;
      this.eta = innov;
      this.etaNext = tmp;
      this.timeSec += dt;
      this.updateFloats(dt);
    }
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return this.diagnostics(ended - started);
  }

  diagnostics(stepMs = 0): HeightfieldDiagnostics {
    let maxEta = -Infinity;
    let minEta = Infinity;
    let energy = 0;
    const n = this.gridSize;
    for (let i = 0; i < this.eta.length; i += 1) {
      const e = this.eta[i]!;
      if (e > maxEta) maxEta = e;
      if (e < minEta) minEta = e;
      const v = (e - (this.etaPrev[i] ?? 0)) / Math.max(this.dtLast, 1e-6);
      energy += e * e * this.gravity * this.depthM + v * v * this.dx * this.dx * 0.5;
    }
    void n;
    return {
      gridSize: this.gridSize,
      timeSec: this.timeSec,
      celerity: this.celerity,
      waveMakerAmplitude: this.waveMakerAmplitude,
      waveMakerFrequency: this.waveMakerFrequency,
      waveMakerOn: this.waveMakerOn,
      maxEta,
      minEta,
      energy,
      dtLast: this.dtLast,
      substepsLast: this.substepsLast,
      slowed: this.slowed,
      nonFinite: this.nonFinite,
      floats: this.floats.map((f) => this.floatState(f)),
      eta: this.eta,
      stepMs,
    };
  }

  waveHeightAt(x: number, z: number): number {
    return this.sampleEta(x, z);
  }

  voidNoop(): void {
    void this.cellSize;
  }

  snapshot(): Uint8Array {
    const header = new Float32Array(8 + this.floats.length * 8);
    let p = 0;
    header[p++] = this.gridSize;
    header[p++] = this.timeSec;
    header[p++] = this.waveMakerOn ? 1 : 0;
    header[p++] = this.waveMakerAmplitude;
    header[p++] = this.waveMakerFrequency;
    header[p++] = this.damping;
    header[p++] = this.rainRate;
    header[p++] = this.floats.length;
    for (const f of this.floats) {
      header[p++] = f.x;
      header[p++] = f.z;
      header[p++] = f.y;
      header[p++] = f.vy;
      header[p++] = f.width;
      header[p++] = f.height;
      header[p++] = f.density;
      header[p++] = f.color.length;
    }
    const bytes = new Uint8Array(
      1 + header.byteLength + this.eta.byteLength + this.etaPrev.byteLength,
    );
    bytes[0] = 7;
    bytes.set(new Uint8Array(header.buffer), 1);
    bytes.set(new Uint8Array(this.eta.buffer), 1 + header.byteLength);
    bytes.set(new Uint8Array(this.etaPrev.buffer), 1 + header.byteLength + this.eta.byteLength);
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 32) return;
    const headerFloats = 8 + this.floats.length * 8;
    const headerBytes = headerFloats * 4;
    const header = new Float32Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + 1 + headerBytes),
    );
    const gridSize = header[0] ?? 0;
    if (gridSize !== this.gridSize) return;
    this.timeSec = header[1] ?? 0;
    this.waveMakerOn = (header[2] ?? 0) > 0.5;
    this.waveMakerAmplitude = header[3] ?? this.waveMakerAmplitude;
    this.waveMakerFrequency = header[4] ?? this.waveMakerFrequency;
    this.damping = header[5] ?? this.damping;
    this.rainRate = header[6] ?? 0;
    const etaStart = 1 + headerBytes;
    this.eta = new Float32Array(
      bytes.buffer.slice(
        bytes.byteOffset + etaStart,
        bytes.byteOffset + etaStart + this.eta.byteLength,
      ),
    );
    this.etaPrev = new Float32Array(
      bytes.buffer.slice(
        bytes.byteOffset + etaStart + this.eta.byteLength,
        bytes.byteOffset + etaStart + 2 * this.eta.byteLength,
      ),
    );
    this.etaNext = new Float32Array(this.eta.length);
  }

  hash(): string {
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    const mix = (v: number) => {
      const q = Number.isFinite(v) ? Math.round(v * 1e5) : 0;
      h ^= BigInt.asUintN(64, BigInt(q));
      h = (h * prime) & mask;
    };
    mix(this.timeSec);
    for (let i = 0; i < this.eta.length; i += 17) mix(this.eta[i]!);
    for (const f of this.floats) {
      mix(f.x);
      mix(f.y);
      mix(f.vy);
    }
    return h.toString(16).padStart(16, '0');
  }
}

/** Measure crest travel speed between two probes from recorded time series (crest tracking with parabolic interpolation). */
export function waveCelerityFromSeries(
  times: readonly number[],
  etaA: readonly number[],
  etaB: readonly number[],
  distanceM: number,
): number | null {
  const n = times.length;
  if (n < 24 || etaA.length !== n || etaB.length !== n) return null;
  const start = Math.max(2, Math.floor(n * 0.2));
  const crestTimes = (series: readonly number[]): number[] => {
    let maxAbs = 0;
    for (let i = start; i < n; i += 1) maxAbs = Math.max(maxAbs, Math.abs(series[i] ?? 0));
    if (!(maxAbs > 1e-9)) return [];
    const peaks: number[] = [];
    for (let i = start; i < n - 1; i += 1) {
      const a = series[i - 1] ?? 0;
      const b = series[i] ?? 0;
      const c = series[i + 1] ?? 0;
      if (b > a && b >= c && b > 0.35 * maxAbs) {
        const denom = a - 2 * b + c;
        const offset =
          Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
        const dt = (times[1] ?? 0) - (times[0] ?? 0);
        peaks.push((times[i] ?? 0) + offset * dt);
      }
    }
    return peaks;
  };
  const peaksA = crestTimes(etaA);
  const peaksB = crestTimes(etaB);
  if (peaksA.length === 0 || peaksB.length === 0) return null;
  const lags: number[] = [];
  for (const ta of peaksA) {
    let best: number | null = null;
    for (const tb of peaksB) {
      const lag = tb - ta;
      if (lag > 0 && (best === null || lag < best)) best = lag;
    }
    if (best !== null && best < 2 * (peaksA[1] && peaksA[0] ? peaksA[1] - peaksA[0] : 1))
      lags.push(best);
  }
  if (lags.length === 0) return null;
  lags.sort((a, b) => a - b);
  const lag = lags[Math.floor(lags.length / 2)] ?? lags[0]!;
  if (!(lag > 0) || !(distanceM > 0)) return null;
  return distanceM / lag;
}
