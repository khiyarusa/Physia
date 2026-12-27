import { FLUIDS_CONFIG } from '../../config/fluids';
import { mulberry32 } from '../../render/random';
import { WasmSphFluid } from '../wasm/fluids';
import type { PhysiaCore } from '../wasm/core';

export interface SphBodySpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly density: number;
  readonly fixed?: boolean;
  readonly color?: string;
  readonly kind?: string;
}

export interface SphBodyState {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly angle: number;
  readonly omega: number;
  readonly width: number;
  readonly height: number;
  readonly density: number;
  readonly massKg: number;
  readonly fixed: boolean;
  readonly color: string;
  readonly kind: string;
  readonly submergedFraction: number;
  readonly buoyancyN: number;
  readonly onFloor: boolean;
  readonly impulseClamped: boolean;
}

export interface SphEmitterSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly ratePerSec: number;
  readonly spreadDeg: number;
  readonly dye: number;
  enabled: boolean;
  readonly color?: string;
}

export interface SphDrainSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly ratePerSec: number;
  enabled: boolean;
}

export interface SphPumpSpec {
  readonly id: string;
  readonly inletX: number;
  readonly inletY: number;
  readonly outletX: number;
  readonly outletY: number;
  readonly radius: number;
  readonly ratePerSec: number;
  readonly outletVx: number;
  readonly outletVy: number;
  enabled: boolean;
}

export interface SphStirrerSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly omega: number;
  enabled: boolean;
}

export interface SphRainSpec {
  readonly id: string;
  readonly ratePerSec: number;
  readonly dropSpeed: number;
  readonly dye: number;
  enabled: boolean;
}

export interface SphProbeResult {
  readonly pressurePa: number;
  readonly densityKgM3: number;
  readonly sampleCount: number;
  readonly depthM: number;
}

export interface SphOptions {
  readonly tankWidth: number;
  readonly tankHeight: number;
  readonly fillHeight: number;
  readonly spacingM?: number;
  readonly restDensity?: number;
  readonly c0?: number;
  readonly alpha?: number;
  readonly viscosityModel?: 'morris' | 'artificial';
  readonly viscosity?: number;
  readonly xsph?: number;
  readonly surfaceTension?: number;
  readonly gravity?: number;
  readonly thickness?: number;
  readonly maxParticles?: number;
  readonly maxSubsteps?: number;
  readonly seed?: number;
  readonly collidingWalls?: boolean;
  readonly reflectiveTop?: boolean;
  readonly waveMaker?: {
    readonly amplitudeM: number;
    readonly frequencyHz: number;
    readonly side: 'left' | 'right';
  };
  readonly outlet?: {
    readonly side: 'left' | 'right';
    readonly yMin: number;
    readonly yMax: number;
  };
  readonly overflowY?: number;
  readonly overflowOffsetM?: number;
  /** Optional Rust/WASM core: accelerates the WCSPH density/pressure/force loop. */
  readonly wasmCore?: PhysiaCore | null;
}

interface SphBodyForce {
  fx: number;
  fy: number;
  torque: number;
}

const WASM_MAX_BODIES = 64;
const EMPTY_BODY_FORCE: SphBodyForce = { fx: 0, fy: 0, torque: 0 };

function integerPow(base: number, exp: number): number {
  let result = 1;
  for (let e = 0; e < exp; e += 1) result *= base;
  return result;
}

export interface SphDiagnostics {
  readonly count: number;
  readonly fluidCount: number;
  readonly boundaryCount: number;
  readonly bodyParticleCount: number;
  readonly maxSpeed: number;
  readonly meanDensity: number;
  readonly maxDensityFluctuation: number;
  readonly densityFluctuationRms: number;
  readonly dtLast: number;
  readonly substepsLast: number;
  readonly simulatedTime: number;
  readonly slowed: boolean;
  readonly capped: boolean;
  readonly recycled: number;
  readonly emitted: number;
  readonly drained: number;
  readonly escaped: number;
  readonly overflowed: number;
  readonly couplingClamped: number;
  readonly nonFinite: boolean;
  readonly bodies: readonly SphBodyState[];
  readonly particles: Float32Array;
  readonly particleStride: number;
  readonly particleVolumeM3: number;
  readonly stepMs: number;
}

interface BodyInternal {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  width: number;
  height: number;
  density: number;
  massKg: number;
  fixed: boolean;
  color: string;
  kind: string;
  boundaryStart: number;
  boundaryCount: number;
  submergedFraction: number;
  buoyancyN: number;
  onFloor: boolean;
  impulseClamped: boolean;
}

const TWO_PI = Math.PI * 2;

export class SphSystem {
  readonly tankWidth: number;
  readonly tankHeight: number;
  readonly spacing: number;
  readonly h: number;
  readonly support: number;
  readonly kernelAlpha: number;
  readonly restDensity: number;
  readonly particleMass: number;
  readonly thickness: number;
  readonly c0: number;
  readonly gamma: number;
  alpha: number;
  viscosityModel: 'morris' | 'artificial';
  viscosity: number;
  readonly xsph: number;
  surfaceTension: number;
  gravity: number;
  readonly maxParticles: number;
  readonly maxSubsteps: number;
  readonly wallThickness: number;
  readonly outlet: {
    readonly side: 'left' | 'right';
    readonly yMin: number;
    readonly yMax: number;
  } | null;
  readonly overflowY: number | null;
  readonly overflowOffsetM: number;

  // SoA particle arrays (capacity = maxParticles)
  count = 0;
  staticCount = 0;
  fluidEnd = 0;
  px = new Float32Array(0);
  py = new Float32Array(0);
  vx = new Float32Array(0);
  vy = new Float32Array(0);
  rho = new Float32Array(0);
  pressure = new Float32Array(0);
  dye = new Float32Array(0);
  type = new Uint8Array(0);
  ax = new Float32Array(0);
  ay = new Float32Array(0);
  dvx = new Float32Array(0);
  dvy = new Float32Array(0);
  private corrMxx = new Float32Array(0);
  private corrMxy = new Float32Array(0);
  private corrMyx = new Float32Array(0);
  private corrMyy = new Float32Array(0);
  private corrOk = new Uint8Array(0);
  private cellHead = new Int32Array(0);
  private cellNext = new Int32Array(0);
  private gridW = 0;
  private gridH = 0;
  private cellSize = 0;
  private originX = 0;
  private originY = 0;
  bodies: BodyInternal[] = [];
  emitters: SphEmitterSpec[] = [];
  drains: SphDrainSpec[] = [];
  pumps: SphPumpSpec[] = [];
  stirrers: SphStirrerSpec[] = [];
  rain: SphRainSpec[] = [];
  waveMakerOn = false;
  readonly waveMakerAmplitude: number;
  readonly waveMakerFrequency: number;
  readonly waveMakerSide: 'left' | 'right';
  private tankBaseX = new Float32Array(0);
  private rainAcc = 0;
  recycled = 0;
  emitted = 0;
  drained = 0;
  escaped = 0;
  overflowed = 0;
  couplingClamped = 0;
  simulatedTime = 0;
  substepsLast = 0;
  dtLast = 0;
  slowed = false;
  nonFinite = false;
  private rng: ReturnType<typeof mulberry32>;
  private wasm: WasmSphFluid | null = null;
  private bodyOf = new Int32Array(0);
  private readonly wasmBodyFx = new Float64Array(WASM_MAX_BODIES);
  private readonly wasmBodyFy = new Float64Array(WASM_MAX_BODIES);
  private readonly wasmBodyTq = new Float64Array(WASM_MAX_BODIES);
  private readonly wasmOut = {
    rho: new Float32Array(0),
    pressure: new Float32Array(0),
    ax: new Float32Array(0),
    ay: new Float32Array(0),
    dvx: new Float32Array(0),
    dvy: new Float32Array(0),
  };
  private emitterAcc = 0;
  private drainAcc = 0;
  private pumpAcc = 0;

  constructor(options: SphOptions) {
    const cfg = FLUIDS_CONFIG.sph;
    this.tankWidth = options.tankWidth;
    this.tankHeight = options.tankHeight;
    this.spacing = options.spacingM ?? cfg.defaultSpacingM;
    this.h = cfg.smoothingRatio * this.spacing;
    this.support = 2 * this.h;
    this.kernelAlpha = 7 / (4 * Math.PI * this.h * this.h);
    this.restDensity = options.restDensity ?? FLUIDS_CONFIG.water.restDensity;
    this.thickness = options.thickness ?? 1;
    // Normalise particle mass so a regular cubic lattice has bulk density exactly rho0.
    let latticeSum = 0;
    const reach = Math.ceil(this.support / this.spacing) + 1;
    for (let ix = -reach; ix <= reach; ix += 1) {
      for (let iy = -reach; iy <= reach; iy += 1) {
        const r = Math.hypot(ix * this.spacing, iy * this.spacing);
        if (r >= this.support) continue;
        const q = r / this.h;
        const t = 1 - q / 2;
        if (t > 0)
          latticeSum +=
            this.kernelAlpha * t * t * t * t * (2 * q + 1) * this.spacing * this.spacing;
      }
    }
    this.particleMass =
      (this.restDensity * this.spacing * this.spacing * this.thickness) /
      Math.max(1e-9, latticeSum);
    this.c0 = options.c0 ?? cfg.defaultC0;
    this.gamma = cfg.gamma;
    this.alpha = options.alpha ?? cfg.defaultAlpha;
    this.viscosityModel = options.viscosityModel ?? 'artificial';
    this.viscosity = options.viscosity ?? 0.001;
    this.xsph = options.xsph ?? cfg.defaultXsph;
    this.surfaceTension = options.surfaceTension ?? cfg.defaultSigmaModel;
    this.gravity = options.gravity ?? 9.81;
    this.maxParticles = options.maxParticles ?? 2000;
    this.maxSubsteps = options.maxSubsteps ?? 8;
    this.wallThickness = Math.max(2 * this.support, cfg.boundaryLayers * this.spacing);
    this.outlet = options.outlet ?? null;
    this.overflowY = options.overflowY ?? null;
    this.overflowOffsetM = options.overflowOffsetM ?? -0.5 * this.spacing;
    this.waveMakerAmplitude = options.waveMaker?.amplitudeM ?? 0;
    this.waveMakerFrequency = options.waveMaker?.frequencyHz ?? 0.8;
    this.waveMakerSide = options.waveMaker?.side ?? 'left';
    this.rng = mulberry32(options.seed ?? 17);
    this.allocate(this.maxParticles);
    if (options.wasmCore) {
      try {
        this.wasm = new WasmSphFluid(options.wasmCore, this.maxParticles, WASM_MAX_BODIES);
      } catch {
        this.wasm = null;
      }
    }
    this.buildTankBoundary();
    this.staticCount = this.count;
    this.tankBaseX = this.px.slice(0, this.staticCount);
    this.fluidEnd = this.count;
    if (options.fillHeight > 0) this.fillFluid(options.fillHeight);
  }

  /** Live model tuning (viscosity model / surface tension) with honest SI units. */
  setModelParams(patch: {
    readonly alpha?: number;
    readonly viscosityModel?: 'morris' | 'artificial';
    readonly viscosity?: number;
    readonly surfaceTension?: number;
  }): void {
    const ranges = FLUIDS_CONFIG.sph.modelRanges;
    if (patch.alpha !== undefined && Number.isFinite(patch.alpha)) {
      this.alpha = Math.max(ranges.alphaMin, Math.min(ranges.alphaMax, patch.alpha));
    }
    if (patch.viscosityModel === 'morris' || patch.viscosityModel === 'artificial') {
      this.viscosityModel = patch.viscosityModel;
    }
    if (patch.viscosity !== undefined && Number.isFinite(patch.viscosity)) {
      this.viscosity = Math.max(
        ranges.viscosityMin,
        Math.min(ranges.viscosityMax, patch.viscosity),
      );
    }
    if (patch.surfaceTension !== undefined && Number.isFinite(patch.surfaceTension)) {
      this.surfaceTension = Math.max(
        ranges.surfaceTensionMin,
        Math.min(ranges.surfaceTensionMax, patch.surfaceTension),
      );
    }
  }

  /** True when density/pressure/force kernels run on the Rust/WASM core. */
  get wasmAccelerated(): boolean {
    return this.wasm !== null;
  }

  private allocate(cap: number): void {
    this.px = new Float32Array(cap);
    this.py = new Float32Array(cap);
    this.vx = new Float32Array(cap);
    this.vy = new Float32Array(cap);
    this.rho = new Float32Array(cap);
    this.pressure = new Float32Array(cap);
    this.dye = new Float32Array(cap);
    this.type = new Uint8Array(cap);
    this.ax = new Float32Array(cap);
    this.ay = new Float32Array(cap);
    this.dvx = new Float32Array(cap);
    this.dvy = new Float32Array(cap);
    this.cellNext = new Int32Array(cap);
    this.corrMxx = new Float32Array(cap);
    this.corrMxy = new Float32Array(cap);
    this.corrMyx = new Float32Array(cap);
    this.corrMyy = new Float32Array(cap);
    this.corrOk = new Uint8Array(cap);
    this.bodyOf = new Int32Array(cap);
    this.cellSize = this.support;
    this.gridW = Math.ceil((this.tankWidth + 2 * this.wallThickness) / this.cellSize) + 2;
    this.gridH = Math.ceil((this.tankHeight + 2 * this.wallThickness) / this.cellSize) + 2;
    this.originX = -this.wallThickness - this.cellSize;
    this.originY = -this.wallThickness - this.cellSize;
    this.cellHead = new Int32Array(this.gridW * this.gridH);
  }

  private addParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    typeVal: number,
    dyeVal = 0,
  ): number {
    if (this.count >= this.maxParticles) return -1;
    const i = this.count;
    this.px[i] = x;
    this.py[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.type[i] = typeVal;
    this.dye[i] = dyeVal;
    this.rho[i] = this.restDensity;
    this.pressure[i] = 0;
    this.count += 1;
    return i;
  }

  private buildTankBoundary(): void {
    const dx = this.spacing;
    const L = Math.ceil(this.support / dx) + 1;
    const cols = Math.ceil(this.tankWidth / dx);
    const rows = Math.ceil((this.tankHeight + this.support) / dx);
    for (let c = -L; c < cols + L; c += 1) {
      const x = (c + 0.5) * dx;
      for (let r = -L; r < rows; r += 1) {
        const y = (r + 0.5) * dx;
        if (x >= 0 && x <= this.tankWidth && y >= 0) continue;
        if (this.outlet) {
          const inGapY = y >= this.outlet.yMin && y <= this.outlet.yMax;
          if (
            inGapY &&
            ((this.outlet.side === 'right' && x > this.tankWidth) ||
              (this.outlet.side === 'left' && x < 0))
          )
            continue;
        }
        this.addParticle(x, y, 0, 0, 1);
      }
    }
  }

  private addInitialFluid(x: number, y: number): number {
    const i = this.count;
    if (i >= this.maxParticles) return -1;
    this.px[i] = x;
    this.py[i] = y;
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.type[i] = 0;
    this.dye[i] = 0;
    this.rho[i] = this.restDensity;
    this.pressure[i] = 0;
    this.count += 1;
    this.fluidEnd += 1;
    return i;
  }

  /** Insert a fluid particle before the body-boundary block (keeps body ranges valid). */
  private addFluidParticle(x: number, y: number, vx: number, vy: number, dyeVal = 0): number {
    if (this.count >= this.maxParticles) return -1;
    const at = this.fluidEnd;
    for (let k = this.count; k > at; k -= 1) {
      this.px[k] = this.px[k - 1]!;
      this.py[k] = this.py[k - 1]!;
      this.vx[k] = this.vx[k - 1]!;
      this.vy[k] = this.vy[k - 1]!;
      this.rho[k] = this.rho[k - 1]!;
      this.pressure[k] = this.pressure[k - 1]!;
      this.dye[k] = this.dye[k - 1]!;
      this.type[k] = this.type[k - 1]!;
    }
    for (const body of this.bodies) {
      if (body.boundaryStart >= at) body.boundaryStart += 1;
    }
    this.px[at] = x;
    this.py[at] = y;
    this.vx[at] = vx;
    this.vy[at] = vy;
    this.rho[at] = this.restDensity;
    this.pressure[at] = 0;
    this.dye[at] = dyeVal;
    this.type[at] = 0;
    this.count += 1;
    this.fluidEnd += 1;
    return at;
  }

  /** Remove a fluid particle by shifting the tail (fluid + body boundary blocks) left by one. */
  private removeFluidAt(i: number): void {
    if (i < this.staticCount || i >= this.fluidEnd) return;
    for (let k = i; k < this.count - 1; k += 1) {
      this.px[k] = this.px[k + 1]!;
      this.py[k] = this.py[k + 1]!;
      this.vx[k] = this.vx[k + 1]!;
      this.vy[k] = this.vy[k + 1]!;
      this.rho[k] = this.rho[k + 1]!;
      this.pressure[k] = this.pressure[k + 1]!;
      this.dye[k] = this.dye[k + 1]!;
      this.type[k] = this.type[k + 1]!;
    }
    for (const body of this.bodies) {
      if (body.boundaryStart > i) body.boundaryStart -= 1;
    }
    this.fluidEnd -= 1;
    this.count -= 1;
  }

  private fillFluid(fillHeight: number): void {
    const dx = this.spacing;
    const jitter = this.spacing * FLUIDS_CONFIG.sph.jitterFraction;
    const rows = Math.floor(fillHeight / dx + 1e-6);
    const cols = Math.round(this.tankWidth / dx);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const x = (c + 0.5) * dx + (this.rng.next() - 0.5) * jitter;
        const y = (r + 0.5) * dx + (this.rng.next() - 0.5) * jitter;
        this.addInitialFluid(x, y);
      }
    }
  }

  addBody(spec: SphBodySpec): SphBodyState {
    const dx = this.spacing;
    const massKg = spec.density * spec.width * spec.height * this.thickness;
    const body: BodyInternal = {
      id: spec.id,
      x: spec.x,
      y: spec.y,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      width: spec.width,
      height: spec.height,
      density: spec.density,
      massKg,
      fixed: spec.fixed === true,
      color: spec.color ?? '#B45309',
      kind: spec.kind ?? 'box',
      boundaryStart: 0,
      boundaryCount: 0,
      submergedFraction: 0,
      buoyancyN: 0,
      onFloor: false,
      impulseClamped: false,
    };
    const start = this.count;
    const nx = Math.max(2, Math.round(spec.width / dx));
    const ny = Math.max(2, Math.round(spec.height / dx));
    for (let iy = 0; iy < ny; iy += 1) {
      for (let ix = 0; ix < nx; ix += 1) {
        this.addParticle(spec.x, spec.y, 0, 0, 2);
      }
    }
    body.boundaryStart = start;
    body.boundaryCount = this.count - start;
    this.bodies.push(body);
    this.updateBodyParticles(body, 0, 0);
    return this.bodyState(body);
  }

  removeBody(id: string): void {
    const idx = this.bodies.findIndex((b) => b.id === id);
    if (idx < 0) return;
    const body = this.bodies[idx]!;
    const start = body.boundaryStart;
    const n = body.boundaryCount;
    for (let k = start; k < start + n; k += 1) {
      for (let m = k; m < this.count - 1; m += 1) {
        this.px[m] = this.px[m + 1]!;
        this.py[m] = this.py[m + 1]!;
        this.vx[m] = this.vx[m + 1]!;
        this.vy[m] = this.vy[m + 1]!;
        this.rho[m] = this.rho[m + 1]!;
        this.pressure[m] = this.pressure[m + 1]!;
        this.dye[m] = this.dye[m + 1]!;
        this.type[m] = this.type[m + 1]!;
      }
      this.count -= 1;
    }
    for (const other of this.bodies) {
      if (other === body) continue;
      if (other.boundaryStart > start) other.boundaryStart -= n;
    }
    this.bodies.splice(idx, 1);
  }

  private bodyState(body: BodyInternal): SphBodyState {
    const g = this.gravity;
    const bottom = body.y - body.height / 2;
    const submergedH = Math.max(
      0,
      Math.min(body.height, this.surfaceHeightNear(body.x, body.width) - bottom),
    );
    const submergedFraction = Math.max(0, Math.min(1, submergedH / body.height));
    const fluidDensity = this.restDensity;
    const buoyancyN = fluidDensity * body.width * submergedH * this.thickness * g;
    return {
      id: body.id,
      x: body.x,
      y: body.y,
      vx: body.vx,
      vy: body.vy,
      angle: body.angle,
      omega: body.omega,
      width: body.width,
      height: body.height,
      density: body.density,
      massKg: body.massKg,
      fixed: body.fixed,
      color: body.color,
      kind: body.kind,
      submergedFraction,
      buoyancyN,
      onFloor: body.onFloor,
      impulseClamped: body.impulseClamped,
    };
  }

  surfaceHeightNear(x: number, bodyWidth = 0): number {
    const dx = this.spacing;
    const offsets = bodyWidth > 0 ? [-(bodyWidth / 2 + 2.5 * dx), bodyWidth / 2 + 2.5 * dx] : [0];
    let total = 0;
    let used = 0;
    for (const off of offsets) {
      const probeX = Math.max(dx, Math.min(this.tankWidth - dx, x + off));
      let top = -Infinity;
      let topCount = 0;
      for (let i = 0; i < this.count; i += 1) {
        if (this.type[i] !== 0) continue;
        const px = this.px[i]!;
        if (Math.abs(px - probeX) > dx * 0.75) continue;
        const py = this.py[i]!;
        if (py > top) {
          top = py;
          topCount = 1;
        }
      }
      if (topCount > 0) {
        total += top;
        used += 1;
      }
    }
    if (used === 0) return this.freeSurfaceFromVolume();
    return Math.max(0, total / used + dx * 0.5);
  }

  private updateBodyParticles(body: BodyInternal, _dt: number, _time: number): void {
    const hw = body.width / 2;
    const hh = body.height / 2;
    const start = body.boundaryStart;
    const dx = this.spacing;
    const nx = Math.max(2, Math.round(body.width / dx));
    const ny = Math.max(2, Math.round(body.height / dx));
    let k = start;
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    for (let iy = 0; iy < ny; iy += 1) {
      const ly = -hh + (iy + 0.5) * (body.height / ny);
      for (let ix = 0; ix < nx; ix += 1) {
        const lx = -hw + (ix + 0.5) * (body.width / nx);
        if (k >= this.count) break;
        const wx = body.x + lx * cos - ly * sin;
        const wy = body.y + lx * sin + ly * cos;
        this.px[k] = wx;
        this.py[k] = wy;
        this.vx[k] = body.vx - body.omega * (wy - body.y);
        this.vy[k] = body.vy + body.omega * (wx - body.x);
        this.dye[k] = 0;
        k += 1;
      }
    }
  }

  private buildGrid(): void {
    this.cellHead.fill(-1);
    const inv = 1 / this.cellSize;
    for (let i = 0; i < this.count; i += 1) {
      const cx = Math.max(
        0,
        Math.min(this.gridW - 1, Math.floor((this.px[i]! - this.originX) * inv)),
      );
      const cy = Math.max(
        0,
        Math.min(this.gridH - 1, Math.floor((this.py[i]! - this.originY) * inv)),
      );
      const cell = cy * this.gridW + cx;
      this.cellNext[i] = this.cellHead[cell]!;
      this.cellHead[cell] = i;
    }
  }

  private forNeighbors(
    x: number,
    y: number,
    fn: (j: number, dx: number, dy: number, r2: number) => void,
  ): void {
    const inv = 1 / this.cellSize;
    const cx = Math.floor((x - this.originX) * inv);
    const cy = Math.floor((y - this.originY) * inv);
    const r2max = this.support * this.support;
    for (let oy = -1; oy <= 1; oy += 1) {
      const gy = cy + oy;
      if (gy < 0 || gy >= this.gridH) continue;
      for (let ox = -1; ox <= 1; ox += 1) {
        const gx = cx + ox;
        if (gx < 0 || gx >= this.gridW) continue;
        let j = this.cellHead[gy * this.gridW + gx]!;
        while (j !== -1) {
          const dx = this.px[j]! - x;
          const dy = this.py[j]! - y;
          const r2 = dx * dx + dy * dy;
          if (r2 < r2max) fn(j, dx, dy, r2);
          j = this.cellNext[j]!;
        }
      }
    }
  }

  /** Kernel weighted pressure/density probe; returns gauge pressure (Pa). */
  probe(x: number, y: number, depthM = 0): SphProbeResult {
    let sumW = 0;
    let sumP = 0;
    let sumRho = 0;
    let samples = 0;
    const h = this.h;
    const r2max = this.support * this.support;
    for (let j = 0; j < this.count; j += 1) {
      if (this.type[j] !== 0) continue;
      const dx = x - this.px[j]!;
      const dy = y - this.py[j]!;
      const r2 = dx * dx + dy * dy;
      if (r2 >= r2max) continue;
      const r = Math.sqrt(r2);
      const q = r / h;
      const t = 1 - q / 2;
      const w = t > 0 ? this.kernelAlpha * t * t * t * t * (2 * q + 1) : 0;
      sumW += w;
      sumP += w * this.pressure[j]!;
      sumRho += w * this.rho[j]!;
      samples += 1;
    }
    if (sumW <= 0) {
      return { pressurePa: 0, densityKgM3: this.restDensity, sampleCount: 0, depthM };
    }
    return {
      pressurePa: sumP / sumW,
      densityKgM3: sumRho / sumW,
      sampleCount: samples,
      depthM,
    };
  }

  surfaceProfile(): { readonly level: number; readonly min: number; readonly max: number } {
    let minY = Infinity;
    let maxY = -Infinity;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) continue;
      const y = this.py[i]!;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      sum += y;
      n += 1;
    }
    if (n === 0) return { level: 0, min: 0, max: 0 };
    return { level: sum / n, min: minY, max: maxY };
  }

  private computeDensityPressure(): void {
    const h = this.h;
    const r2max = this.support * this.support;
    const m = this.particleMass;
    const B = (this.restDensity * this.c0 * this.c0) / this.gamma;
    const gamma = this.gamma;
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) {
        this.rho[i] = this.restDensity;
        this.pressure[i] = 0;
        continue;
      }
      const xi = this.px[i]!;
      const yi = this.py[i]!;
      let rho = 0;
      this.forNeighbors(xi, yi, (_j, _dx, _dy, r2) => {
        if (r2 >= r2max) return;
        const r = Math.sqrt(r2);
        const q = r / h;
        if (q >= 2) return;
        const t = 1 - q / 2;
        const w = this.kernelAlpha * t * t * t * t * (2 * q + 1);
        rho += m * w;
      });
      if (!(rho > 0) || !Number.isFinite(rho)) {
        rho = this.restDensity * FLUIDS_CONFIG.sph.minDensityRatio;
        this.nonFinite = true;
      }
      this.rho[i] = rho;
      const ratio = rho / this.restDensity;
      let p = B * (integerPow(ratio, gamma) - 1);
      if (!Number.isFinite(p)) {
        p = 0;
        this.nonFinite = true;
      }
      this.pressure[i] = p > 0 ? p : 0;
    }
    // Extrapolate boundary / body boundary pressure from nearby fluid (Akinci-style ghost pressure)
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] === 0) continue;
      const xi = this.px[i]!;
      const yi = this.py[i]!;
      let sumW = 0;
      let sumPW = 0;
      let sumRhoW = 0;
      this.forNeighbors(xi, yi, (j, _dx, _dy, r2) => {
        if (this.type[j] !== 0 || r2 >= r2max) return;
        const r = Math.sqrt(r2);
        const q = r / h;
        if (q >= 2) return;
        const t = 1 - q / 2;
        const w = this.kernelAlpha * t * t * t * t * (2 * q + 1);
        sumW += w;
        sumPW += w * this.pressure[j]!;
        sumRhoW += w * this.rho[j]!;
      });
      if (sumW > 0) {
        this.pressure[i] = sumPW / sumW;
        this.rho[i] = sumRhoW / sumW;
      } else {
        this.pressure[i] = 0;
        this.rho[i] = this.restDensity;
      }
    }
  }

  private computeForcesLegacy(): SphBodyForce[] {
    const h = this.h;
    const r2max = this.support * this.support;
    const m = this.particleMass;
    const alpha = this.alpha;
    const c0 = this.c0;
    const g = -this.gravity;
    for (let i = 0; i < this.count; i += 1) {
      this.ax[i] = 0;
      this.ay[i] = this.type[i] === 0 ? g : 0;
      this.dvx[i] = 0;
      this.dvy[i] = 0;
    }
    const bodyFx: SphBodyForce[] = this.bodies.map(() => ({ fx: 0, fy: 0, torque: 0 }));
    const gradCoeffBase = (-5 * this.kernelAlpha) / (h * h);
    const h2 = h * h;
    // Kernel gradient correction matrix per fluid particle (linear-field exactness, improves hydrostatics)
    this.corrOk.fill(0);
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) continue;
      const xi = this.px[i]!;
      const yi = this.py[i]!;
      let mxx = 0,
        mxy = 0,
        myx = 0,
        myy = 0;
      this.forNeighbors(xi, yi, (j, dxj, dyj, r2) => {
        if (r2 >= r2max || r2 < 1e-12) return;
        const r = Math.sqrt(r2);
        const q = r / h;
        if (q >= 2) return;
        const t = 1 - q / 2;
        const gcoeff = gradCoeffBase * t * t * t;
        // ∇_i W = -gcoeff * (x_j - x_i) = gradCoeffBase*t3*(-dxj)? Check earlier: gx = -coeff*dxj with coeff negative => +5alpha t3/h2*dxj; gradCoeffBase = -5alpha/h2; so gx = gradCoeffBase * t3 * (-dxj) = +5alpha t3/h2 dxj
        const gx = -gcoeff * dxj;
        const gy = -gcoeff * dyj;
        const vol = this.particleMass / Math.max(this.rho[j]!, this.restDensity * 0.2);
        mxx += vol * dxj * gx;
        mxy += vol * dxj * gy;
        myx += vol * dyj * gx;
        myy += vol * dyj * gy;
      });
      const det = mxx * myy - mxy * myx;
      if (det > 0.35 && Math.abs(mxy) < 0.2 && Math.abs(myx) < 0.2) {
        this.corrMxx[i] = myy / det;
        this.corrMxy[i] = -myx / det;
        this.corrMyx[i] = -mxy / det;
        this.corrMyy[i] = mxx / det;
        this.corrOk[i] = 1;
      } else {
        this.corrMxx[i] = 1;
        this.corrMxy[i] = 0;
        this.corrMyx[i] = 0;
        this.corrMyy[i] = 1;
        this.corrOk[i] = 0;
      }
    }
    for (let i = 0; i < this.count; i += 1) {
      const typeI = this.type[i]!;
      if (typeI === 1) continue; // static boundary force irrelevant
      const xi = this.px[i]!;
      const yi = this.py[i]!;
      const vxi = this.vx[i]!;
      const vyi = this.vy[i]!;
      const rhoi = this.rho[i]!;
      const pi = this.pressure[i]!;
      const pinv = 1 / (rhoi * rhoi);
      let axi = 0;
      let ayi = 0;
      this.forNeighbors(xi, yi, (j, dxj, dyj, r2) => {
        // dxj = x_j - x_i
        if (r2 >= r2max || r2 < 1e-12) return;
        const r = Math.sqrt(r2);
        const q = r / h;
        if (q >= 2) return;
        const t = 1 - q / 2;
        const t3 = t * t * t;
        // grad_i W = dW/dr * (x_i - x_j)/r = (+?) ; dW/dr = -5 q (1-q/2)^3 * alpha/h; times -(dxj)/r
        // grad wrt i = (x_i - x_j)/r * dW/dr = (-dxj/r)*(-5 q t3 alpha/h) = +5 q t3 alpha/h * dxj/r = +5 alpha t3/h^2 * dxj
        const coeff = gradCoeffBase * t3; // -5 alpha t3 / h^2
        // ∇_i W = coeff * (dxj) ? check: dW/dr negative; direction i-j = -(dxj)/r; product positive along dxj/r? Wait dW/dr * (r_i-r_j)/r = (-5 alpha q t3/h) * (-dxj/r) = +5 alpha t3/h^2 dxj. Our coeff is negative, so multiply by -dxj.
        let gx = -coeff * dxj;
        let gy = -coeff * dyj;
        if (this.corrOk[i] === 1) {
          const gxOld = gx;
          const gyOld = gy;
          // Half-blend of the corrected and raw kernel gradient keeps free-surface behaviour stable.
          const cx = this.corrMxx[i]! * gxOld + this.corrMxy[i]! * gyOld;
          const cy = this.corrMyx[i]! * gxOld + this.corrMyy[i]! * gyOld;
          gx = 0.5 * (cx + gxOld);
          gy = 0.5 * (cy + gyOld);
        }
        const rhoj = this.rho[j]!;
        const pj = this.pressure[j]!;
        const pTerm = -(pi * pinv + pj / (rhoj * rhoj));
        // acceleration contribution = m_j * (...) * gradW
        let fxi = m * pTerm * gx;
        let fyi = m * pTerm * gy;
        // artificial viscosity
        const rvx = vxi - this.vx[j]!;
        const rvy = vyi - this.vy[j]!;
        // dxj = x_j - x_i; approaching pairs have (v_i - v_j)·dxj > 0
        const approachRate = rvx * dxj + rvy * dyj;
        const typeJ = this.type[j]!;
        if (approachRate > 0) {
          if (this.viscosityModel === 'artificial') {
            const rhobar = 0.5 * (rhoi + rhoj);
            const mu = (-h * approachRate) / (r2 + 0.01 * h2);
            const PI = (-alpha * c0 * mu) / rhobar;
            fxi += -m * PI * gx;
            fyi += -m * PI * gy;
          }
        }
        if (this.viscosityModel === 'morris') {
          const muVisc = this.viscosity;
          const rhoProd = rhoi * rhoj;
          const lap = -approachRate / (r2 + 0.01 * h2);
          const coeffV = m * ((2 * muVisc) / rhoProd) * lap;
          fxi += coeffV * gx;
          fyi += coeffV * gy;
        }
        // surface tension cohesion approximation (qualitative)
        if (this.surfaceTension > 0 && typeI === 0 && typeJ === 0) {
          const coh = ((this.surfaceTension * 2) / (h * h)) * (1 - r / this.support);
          fxi += coh * dxj;
          fyi += coh * dyj;
        }
        axi += fxi;
        ayi += fyi;
        // opposite force on j (for pressure + viscosity; cohesion symmetric opposite? pair force should be opposite; we add to j only if j fluid or body boundary)
        if (typeJ === 2) {
          const b = (this.bodyOf[j] ?? 0) - 1;
          if (b >= 0) {
            const acc = bodyFx[b]!;
            const forceFx = -fxi * m;
            const forceFy = -fyi * m;
            acc.fx += forceFx;
            acc.fy += forceFy;
            const body = this.bodies[b]!;
            const rx = this.px[j]! - body.x;
            const ry = this.py[j]! - body.y;
            acc.torque += rx * forceFy - ry * forceFx;
          }
        }
      });
      if (typeI === 0) {
        this.ax[i] = (this.ax[i] ?? 0) + axi;
        this.ay[i] = (this.ay[i] ?? 0) + ayi;
      }
    }
    // XSPH velocity smoothing accumulation
    if (this.xsph > 0) {
      const eps = this.xsph;
      for (let i = 0; i < this.count; i += 1) {
        if (this.type[i] !== 0) continue;
        let sx = 0;
        let sy = 0;
        const xi = this.px[i]!;
        const yi = this.py[i]!;
        this.forNeighbors(xi, yi, (j, _dxj, _dyj, r2) => {
          if (j === i || r2 >= r2max) return;
          if (this.type[j] === 1 && this.type[i] !== 0) return;
          const r = Math.sqrt(r2);
          const q = r / h;
          if (q >= 2) return;
          const t = 1 - q / 2;
          const w = this.kernelAlpha * t * t * t * t * (2 * q + 1);
          const rhoAvg = 0.5 * (this.rho[i]! + this.rho[j]!);
          if (!(rhoAvg > 0)) return;
          const massRatio = this.particleMass / rhoAvg;
          sx += (this.vx[j]! - this.vx[i]!) * massRatio * w;
          sy += (this.vy[j]! - this.vy[i]!) * massRatio * w;
        });
        this.dvx[i] = sx;
        this.dvy[i] = sy;
        void eps;
      }
    }
    return bodyFx;
  }

  private integrateSubstep(dt: number, bodyFx: readonly SphBodyForce[]): void {
    // integrate fluid particles (semi-implicit Euler) and apply XSPH smoothing
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) continue;
      let vxi = this.vx[i]! + this.ax[i]! * dt;
      let vyi = this.vy[i]! + this.ay[i]! * dt;
      if (this.xsph > 0) {
        vxi += this.xsph * (this.dvx[i] ?? 0);
        vyi += this.xsph * (this.dvy[i] ?? 0);
      }
      const speed = Math.hypot(vxi, vyi);
      if (speed > FLUIDS_CONFIG.sph.maxSpeedClamp) {
        const k = FLUIDS_CONFIG.sph.maxSpeedClamp / speed;
        vxi *= k;
        vyi *= k;
      }
      if (!Number.isFinite(vxi + vyi)) {
        this.nonFinite = true;
        vxi = 0;
        vyi = 0;
      }
      this.vx[i] = vxi;
      this.vy[i] = vyi;
      let x = this.px[i]! + vxi * dt;
      let y = this.py[i]! + vyi * dt;
      // tank wall clamps with inelastic reflection; outlet gaps let fluid leave
      const outlet = this.outlet;
      const inOutletY = outlet !== null && y >= outlet.yMin && y <= outlet.yMax;
      const openLeft = inOutletY && outlet?.side === 'left';
      const openRight = inOutletY && outlet?.side === 'right';
      if (x < 0.25 * this.spacing && !openLeft) {
        x = 0.25 * this.spacing;
        this.vx[i] = Math.abs(this.vx[i]!) * 0.1;
      } else if (x > this.tankWidth - 0.25 * this.spacing && !openRight) {
        x = this.tankWidth - 0.25 * this.spacing;
        this.vx[i] = -Math.abs(this.vx[i]!) * 0.1;
      }
      if (y < 0.25 * this.spacing) {
        y = 0.25 * this.spacing;
        this.vy[i] = Math.abs(this.vy[i]!) * 0.05;
      }
      this.px[i] = x;
      this.py[i] = y;
    }
    // integrate bodies
    for (let b = 0; b < this.bodies.length; b += 1) {
      const body = this.bodies[b]!;
      const acc = bodyFx[b] ?? EMPTY_BODY_FORCE;
      if (body.fixed) continue;
      let fx = acc.fx;
      let fy = acc.fy;
      const clamp = body.massKg * FLUIDS_CONFIG.sph.couplingImpulseClampFactor;
      const fMag = Math.hypot(fx, fy);
      if (fMag > clamp && clamp > 0) {
        const k = clamp / fMag;
        fx *= k;
        fy *= k;
        body.impulseClamped = true;
        this.couplingClamped += 1;
      } else {
        body.impulseClamped = false;
      }
      const vx = body.vx + (fx / body.massKg) * dt;
      const vy = body.vy + (fy / body.massKg - this.gravity) * dt;
      let x = body.x + vx * dt;
      let y = body.y + vy * dt;
      // floor / wall AABB collision (box aligned simplification)
      const hw = body.width / 2;
      const hh = body.height / 2;
      const floor = hh + 0.25 * this.spacing;
      body.onFloor = false;
      if (y < floor) {
        y = floor;
        body.onFloor = true;
        if (vy < 0) body.vy = 0;
      } else {
        body.vy = vy;
      }
      if (x < hw + 0.25 * this.spacing) {
        x = hw + 0.25 * this.spacing;
        body.vx = Math.max(0, vx) * 0.1;
      } else if (x > this.tankWidth - hw - 0.25 * this.spacing) {
        x = this.tankWidth - hw - 0.25 * this.spacing;
        body.vx = Math.min(0, vx) * 0.1;
      } else {
        body.vx = vx;
      }
      body.x = x;
      body.y = y;
      // mild rotation from torque (draft boxes stay near level)
      const inertia = (body.massKg * (body.width * body.width + body.height * body.height)) / 12;
      const alphaAng = inertia > 0 ? acc.torque / inertia : 0;
      body.omega = (body.omega + alphaAng * dt) * 0.98;
      body.angle += body.omega * dt;
      // keep angle small for AABB floor model
      if (Math.abs(body.angle) > 0.15) {
        body.angle = Math.sign(body.angle) * 0.15;
        body.omega = 0;
      }
      this.updateBodyParticles(body, dt, this.simulatedTime);
    }
    // process tools (emitters/drains/pumps) after integration
    this.processTools(dt);
  }

  private computeSubstep(dt: number): void {
    this.bodyOf.fill(0, 0, this.count);
    for (let b = 0; b < this.bodies.length; b += 1) {
      const body = this.bodies[b]!;
      const end = Math.min(this.count, body.boundaryStart + body.boundaryCount);
      for (let k = body.boundaryStart; k < end; k += 1) this.bodyOf[k] = b + 1;
    }
    if (this.wasm && this.bodies.length <= WASM_MAX_BODIES) {
      if (this.wasmOut.rho.length < this.maxParticles) {
        const cap = this.maxParticles;
        this.wasmOut.rho = new Float32Array(cap);
        this.wasmOut.pressure = new Float32Array(cap);
        this.wasmOut.ax = new Float32Array(cap);
        this.wasmOut.ay = new Float32Array(cap);
        this.wasmOut.dvx = new Float32Array(cap);
        this.wasmOut.dvy = new Float32Array(cap);
      }
      const bodyX = this.bodies.map((b) => b.x);
      const bodyY = this.bodies.map((b) => b.y);
      const flags = this.wasm.run(
        {
          n: this.count,
          px: this.px,
          py: this.py,
          vx: this.vx,
          vy: this.vy,
          type: this.type,
          bodyOf: this.bodyOf,
        },
        {
          h: this.h,
          support: this.support,
          kernelAlpha: this.kernelAlpha,
          restDensity: this.restDensity,
          particleMass: this.particleMass,
          c0: this.c0,
          gamma: this.gamma,
          alpha: this.alpha,
          viscosityModel: this.viscosityModel === 'morris' ? 1 : 0,
          viscosity: this.viscosity,
          xsph: this.xsph,
          surfaceTension: this.surfaceTension,
          gravity: this.gravity,
          gridW: this.gridW,
          gridH: this.gridH,
          cellSize: this.cellSize,
          originX: this.originX,
          originY: this.originY,
          minDensityRatio: FLUIDS_CONFIG.sph.minDensityRatio,
        },
        bodyX,
        bodyY,
        this.wasmOut,
      );
      if ((flags & 1) !== 0 || (flags & 2) !== 0) this.nonFinite = true;
      this.rho.set(this.wasmOut.rho.subarray(0, this.count));
      this.pressure.set(this.wasmOut.pressure.subarray(0, this.count));
      this.ax.set(this.wasmOut.ax.subarray(0, this.count));
      this.ay.set(this.wasmOut.ay.subarray(0, this.count));
      this.dvx.set(this.wasmOut.dvx.subarray(0, this.count));
      this.dvy.set(this.wasmOut.dvy.subarray(0, this.count));
      this.wasm.readBodyForces(
        this.bodies.length,
        this.wasmBodyFx,
        this.wasmBodyFy,
        this.wasmBodyTq,
      );
      const bodyFx: SphBodyForce[] = this.bodies.map((_b, idx) => ({
        fx: this.wasmBodyFx[idx] ?? 0,
        fy: this.wasmBodyFy[idx] ?? 0,
        torque: this.wasmBodyTq[idx] ?? 0,
      }));
      this.integrateSubstep(dt, bodyFx);
      return;
    }
    this.buildGrid();
    this.computeDensityPressure();
    const bodyFx = this.computeForcesLegacy();
    this.integrateSubstep(dt, bodyFx);
  }

  private processTools(dt: number): void {
    for (const em of this.emitters) {
      if (!em.enabled) continue;
      this.emitterAcc += em.ratePerSec * dt;
      const n = Math.floor(this.emitterAcc);
      if (n <= 0) continue;
      this.emitterAcc -= n;
      const spread = (em.spreadDeg * Math.PI) / 180;
      const baseAngle = Math.atan2(em.vy, em.vx);
      const speed = Math.hypot(em.vx, em.vy);
      for (let k = 0; k < n; k += 1) {
        const ang = baseAngle + (this.rng.next() - 0.5) * spread;
        const idx = this.addFluidParticle(
          em.x + (this.rng.next() - 0.5) * this.spacing * 0.4,
          em.y + (this.rng.next() - 0.5) * this.spacing * 0.4,
          Math.cos(ang) * speed,
          Math.sin(ang) * speed,
          em.dye,
        );
        if (idx < 0) {
          this.recycled += 1;
          break;
        }
        this.emitted += 1;
      }
    }
    for (const dr of this.drains) {
      if (!dr.enabled) continue;
      this.drainAcc += dr.ratePerSec * dt;
      const maxRemove = Math.floor(this.drainAcc);
      if (maxRemove <= 0) continue;
      let removed = 0;
      const r2 = dr.radius * dr.radius;
      for (let i = this.fluidEnd - 1; i >= this.staticCount && removed < maxRemove; i -= 1) {
        if (this.type[i] !== 0) continue;
        const dx = this.px[i]! - dr.x;
        const dy = this.py[i]! - dr.y;
        if (dx * dx + dy * dy <= r2) {
          this.removeFluidAt(i);
          removed += 1;
          this.drained += 1;
          this.recycled += 1;
        }
      }
      this.drainAcc -= removed;
      if (this.drainAcc > maxRemove) this.drainAcc = maxRemove;
    }
    for (const pump of this.pumps) {
      if (!pump.enabled) continue;
      this.pumpAcc += pump.ratePerSec * dt;
      const n = Math.floor(this.pumpAcc);
      if (n <= 0) continue;
      this.pumpAcc -= n;
      const r2 = pump.radius * pump.radius;
      let moved = 0;
      for (let i = this.count - 1; i >= 0 && moved < n; i -= 1) {
        if (this.type[i] !== 0) continue;
        const dx = this.px[i]! - pump.inletX;
        const dy = this.py[i]! - pump.inletY;
        if (dx * dx + dy * dy <= r2) {
          // teleport particle to outlet with outlet velocity; pool accounting unchanged
          this.px[i] = pump.outletX + (this.rng.next() - 0.5) * this.spacing * 0.5;
          this.py[i] = pump.outletY + (this.rng.next() - 0.5) * this.spacing * 0.5;
          this.vx[i] = pump.outletVx;
          this.vy[i] = pump.outletVy;
          moved += 1;
        }
      }
    }
    // stirrer paddles: blend nearby fluid velocity toward rigid rotation direction
    for (const st of this.stirrers) {
      if (!st.enabled) continue;
      const r2 = st.radius * st.radius;
      const blend = Math.min(1, 6 * dt);
      for (let i = 0; i < this.fluidEnd; i += 1) {
        if (this.type[i] !== 0) continue;
        const dx = this.px[i]! - st.x;
        const dy = this.py[i]! - st.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const weight = 1 - Math.sqrt(d2) / st.radius;
        const targetVx = -st.omega * dy;
        const targetVy = st.omega * dx;
        const k = blend * weight;
        this.vx[i] = this.vx[i]! + (targetVx - this.vx[i]!) * k;
        this.vy[i] = this.vy[i]! + (targetVy - this.vy[i]!) * k;
      }
    }
    // rain: random drops across the tank width (seeded)
    for (const rn of this.rain) {
      if (!rn.enabled) continue;
      this.rainAcc += rn.ratePerSec * dt;
      const drops = Math.floor(this.rainAcc);
      if (drops <= 0) continue;
      this.rainAcc -= drops;
      for (let d = 0; d < drops; d += 1) {
        const x = this.spacing + this.rng.next() * Math.max(0, this.tankWidth - 2 * this.spacing);
        const y = this.tankHeight - this.spacing * 0.5;
        const idx = this.addFluidParticle(x, y, 0, -rn.dropSpeed, rn.dye);
        if (idx < 0) {
          this.recycled += 1;
          break;
        }
        this.emitted += 1;
      }
    }
    // overflow weir: remove particles rising past the brim and count them as displaced volume
    if (this.overflowY !== null) {
      for (let i = this.fluidEnd - 1; i >= this.staticCount; i -= 1) {
        if (this.type[i] !== 0) continue;
        if (this.py[i]! > this.overflowY + this.overflowOffsetM) {
          this.removeFluidAt(i);
          this.overflowed += 1;
          this.escaped += 1;
        }
      }
    }
    // recycle escaped particles (outside safety bounds)
    const margin = 0.5 * this.spacing;
    for (let i = this.count - 1; i >= 0; i -= 1) {
      if (this.type[i] !== 0) continue;
      const x = this.px[i]!;
      const y = this.py[i]!;
      if (!Number.isFinite(x + y)) {
        this.nonFinite = true;
        this.removeFluidAt(i);
        this.escaped += 1;
        this.recycled += 1;
        continue;
      }
      const outLeft = this.outlet?.side === 'left' && x < -0.35;
      const outRight = this.outlet?.side === 'right' && x > this.tankWidth + 0.35;
      if (x < -margin || x > this.tankWidth + margin || y < -margin || y > this.tankHeight + 0.5) {
        if (
          outLeft ||
          outRight ||
          x < -0.2 ||
          x > this.tankWidth + 0.2 ||
          y < -0.2 ||
          y > this.tankHeight + 0.5
        ) {
          this.removeFluidAt(i);
          this.escaped += 1;
          this.recycled += 1;
        }
      }
    }
  }

  private estimateCflDt(): number {
    let vmax = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) continue;
      const s = Math.hypot(this.vx[i]!, this.vy[i]!);
      if (s > vmax) vmax = s;
    }
    const cfg = FLUIDS_CONFIG.sph;
    const dtCfl = (cfg.cfl * this.h) / (this.c0 + vmax);
    let dtVisc = Infinity;
    if (this.viscosityModel === 'morris' && this.viscosity > 0) {
      const nu = this.viscosity / this.restDensity;
      dtVisc = (cfg.viscousCfl * this.h * this.h) / Math.max(nu, 1e-12);
    }
    return Math.max(1e-7, Math.min(dtCfl, dtVisc));
  }

  step(dtTarget: number, options?: { readonly maxSubsteps?: number }): SphDiagnostics {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtCfl = this.estimateCflDt();
    const cap = options?.maxSubsteps ?? this.maxSubsteps;
    const needed = Math.max(1, Math.ceil(dtTarget / dtCfl));
    const substeps = Math.min(needed, cap);
    const dt = Math.min(dtCfl, dtTarget / substeps);
    this.slowed = needed > cap;
    this.substepsLast = substeps;
    this.dtLast = dt;
    for (let s = 0; s < substeps; s += 1) {
      if (this.waveMakerOn && this.waveMakerAmplitude > 0) {
        const offset =
          this.waveMakerAmplitude *
          Math.sin(2 * Math.PI * this.waveMakerFrequency * this.simulatedTime);
        for (let k = 0; k < this.staticCount; k += 1) {
          const bx = this.tankBaseX[k]!;
          const isSide = this.waveMakerSide === 'left' ? bx < 0 : bx > this.tankWidth;
          if (isSide) this.px[k] = bx + offset;
        }
      }
      this.computeSubstep(dt);
      this.simulatedTime += dt;
    }
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return this.diagnostics(ended - started);
  }

  diagnostics(stepMs = 0): SphDiagnostics {
    let maxSpeed = 0;
    let meanDensity = 0;
    let maxFluct = 0;
    let fluidCount = 0;
    let boundaryCount = 0;
    let bodyParticleCount = 0;
    for (let i = 0; i < this.count; i += 1) {
      const t = this.type[i]!;
      if (t === 0) fluidCount += 1;
      else if (t === 1) boundaryCount += 1;
      else bodyParticleCount += 1;
      if (t === 0) {
        const s = Math.hypot(this.vx[i]!, this.vy[i]!);
        if (s > maxSpeed) maxSpeed = s;
        const fluct = Math.abs(this.rho[i]! / this.restDensity - 1);
        if (fluct > maxFluct) maxFluct = fluct;
        meanDensity += this.rho[i]!;
      }
    }
    if (fluidCount > 0) meanDensity /= fluidCount;
    let bulkSum = 0;
    let bulkCount = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) continue;
      if (this.rho[i]! < 0.9 * this.restDensity) continue;
      const dev = this.rho[i]! / this.restDensity - 1;
      bulkSum += dev * dev;
      bulkCount += 1;
    }
    const fluctRms = bulkCount > 0 ? Math.sqrt(bulkSum / bulkCount) : 0;
    const stride = 7;
    const particles = new Float32Array(fluidCount * stride);
    let k = 0;
    for (let i = 0; i < this.count; i += 1) {
      if (this.type[i] !== 0) continue;
      particles[k] = this.px[i]!;
      particles[k + 1] = this.py[i]!;
      particles[k + 2] = this.vx[i]!;
      particles[k + 3] = this.vy[i]!;
      particles[k + 4] = this.pressure[i]!;
      particles[k + 5] = this.dye[i]!;
      particles[k + 6] = this.rho[i]!;
      k += stride;
    }
    return {
      count: this.count,
      fluidCount,
      boundaryCount,
      bodyParticleCount,
      maxSpeed,
      meanDensity,
      maxDensityFluctuation: maxFluct,
      densityFluctuationRms: fluctRms,
      dtLast: this.dtLast,
      substepsLast: this.substepsLast,
      simulatedTime: this.simulatedTime,
      slowed: this.slowed,
      capped: this.count >= this.maxParticles,
      recycled: this.recycled,
      emitted: this.emitted,
      drained: this.drained,
      escaped: this.escaped,
      overflowed: this.overflowed,
      couplingClamped: this.couplingClamped,
      nonFinite: this.nonFinite,
      bodies: this.bodies.map((b) => this.bodyState(b)),
      particles,
      particleStride: stride,
      particleVolumeM3: this.particleMass / this.restDensity,
      stepMs,
    };
  }

  snapshot(): Uint8Array {
    const bodyCount = this.bodies.length;
    const header = new Float64Array(14 + bodyCount * 10);
    let p = 0;
    header[p++] = this.count;
    header[p++] = this.simulatedTime;
    header[p++] = this.recycled;
    header[p++] = this.emitted;
    header[p++] = this.drained;
    header[p++] = this.escaped;
    header[p++] = this.overflowed;
    header[p++] = this.couplingClamped;
    header[p++] = this.nonFinite ? 1 : 0;
    header[p++] = bodyCount;
    header[p++] = this.rng.state();
    header[p++] = this.emitterAcc;
    header[p++] = this.drainAcc;
    header[p++] = this.pumpAcc;
    for (const body of this.bodies) {
      header[p++] = body.x;
      header[p++] = body.y;
      header[p++] = body.vx;
      header[p++] = body.vy;
      header[p++] = body.angle;
      header[p++] = body.omega;
      header[p++] = body.boundaryStart;
      header[p++] = body.boundaryCount;
      header[p++] = body.submergedFraction;
      header[p++] = body.buoyancyN;
    }
    const particles = new Float32Array(this.count * 8);
    let q = 0;
    for (let i = 0; i < this.count; i += 1) {
      particles[q++] = this.px[i]!;
      particles[q++] = this.py[i]!;
      particles[q++] = this.vx[i]!;
      particles[q++] = this.vy[i]!;
      particles[q++] = this.rho[i]!;
      particles[q++] = this.pressure[i]!;
      particles[q++] = this.dye[i]!;
      particles[q++] = this.type[i]!;
    }
    const headerBytes = header.byteLength;
    const particleBytes = particles.byteLength;
    const bytes = new Uint8Array(1 + headerBytes + particleBytes);
    bytes[0] = 6;
    bytes.set(new Uint8Array(header.buffer), 1);
    bytes.set(new Uint8Array(particles.buffer), 1 + headerBytes);
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 112) return;
    const dv = new DataView(bytes.buffer, bytes.byteOffset + 1, bytes.byteLength - 1);
    const count = Math.floor(dv.getFloat64(0, true));
    if (!(count >= 0) || count > this.maxParticles) return;
    const bodyCount = Math.floor(dv.getFloat64(9 * 8, true));
    const headerFloats = 14 + bodyCount * 10;
    const headerBytes = headerFloats * 8;
    if (bytes.length < 1 + headerBytes + count * 8 * 4) return;
    const header = new Float64Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + 1 + headerBytes),
    );
    const particles = new Float32Array(
      bytes.buffer.slice(
        bytes.byteOffset + 1 + headerBytes,
        bytes.byteOffset + 1 + headerBytes + count * 8 * 4,
      ),
    );
    let p = 0;
    this.count = Math.floor(header[p++] ?? 0);
    this.simulatedTime = header[p++] ?? 0;
    this.recycled = header[p++] ?? 0;
    this.emitted = header[p++] ?? 0;
    this.drained = header[p++] ?? 0;
    this.escaped = header[p++] ?? 0;
    this.overflowed = header[p++] ?? 0;
    this.couplingClamped = header[p++] ?? 0;
    this.nonFinite = (header[p++] ?? 0) > 0.5;
    p += 1; // body count
    const rngState = header[p++] ?? 0;
    this.rng = mulberry32(rngState);
    this.emitterAcc = header[p++] ?? 0;
    this.drainAcc = header[p++] ?? 0;
    this.pumpAcc = header[p++] ?? 0;
    for (let b = 0; b < bodyCount && b < this.bodies.length; b += 1) {
      const body = this.bodies[b]!;
      body.x = header[p++] ?? body.x;
      body.y = header[p++] ?? body.y;
      body.vx = header[p++] ?? 0;
      body.vy = header[p++] ?? 0;
      body.angle = header[p++] ?? 0;
      body.omega = header[p++] ?? 0;
      body.boundaryStart = header[p++] ?? body.boundaryStart;
      body.boundaryCount = header[p++] ?? body.boundaryCount;
      body.submergedFraction = header[p++] ?? 0;
      body.buoyancyN = header[p++] ?? 0;
    }
    let fluidCountRestored = 0;
    let q = 0;
    for (let i = 0; i < this.count; i += 1) {
      this.px[i] = particles[q++] ?? 0;
      this.py[i] = particles[q++] ?? 0;
      this.vx[i] = particles[q++] ?? 0;
      this.vy[i] = particles[q++] ?? 0;
      this.rho[i] = particles[q++] ?? this.restDensity;
      this.pressure[i] = particles[q++] ?? 0;
      this.dye[i] = particles[q++] ?? 0;
      const tval = particles[q++] ?? 0;
      this.type[i] = tval;
      if (tval === 0) fluidCountRestored += 1;
    }
    this.fluidEnd = this.staticCount + fluidCountRestored;
  }

  hash(): string {
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    const mix = (v: number) => {
      const q = Number.isFinite(v) ? Math.round(v * 1e6) : 0;
      h ^= BigInt.asUintN(64, BigInt(q));
      h = (h * prime) & mask;
    };
    mix(this.count);
    mix(this.simulatedTime);
    for (let i = 0; i < this.count; i += 1) {
      mix(this.px[i]!);
      mix(this.py[i]!);
      mix(this.vx[i]!);
      mix(this.vy[i]!);
    }
    for (const b of this.bodies) {
      mix(b.x);
      mix(b.y);
      mix(b.vx);
      mix(b.vy);
    }
    return h.toString(16).padStart(16, '0');
  }

  /** Fill a rectangular region with fluid particles (before bodies are added, or with body-block shifting). */
  fillRegion(x0: number, x1: number, y0: number, y1: number) {
    const dx = this.spacing;
    const jitter = dx * FLUIDS_CONFIG.sph.jitterFraction;
    for (let y = y0 + dx / 2; y <= y1; y += dx) {
      for (let x = x0 + dx / 2; x <= x1; x += dx) {
        this.addFluidParticle(
          x + (this.rng.next() - 0.5) * jitter,
          y + (this.rng.next() - 0.5) * jitter,
          0,
          0,
          0,
        );
      }
    }
  }

  densityFluctuationRms(): number {
    const bulk: number[] = [];
    for (let i = 0; i < this.fluidEnd; i += 1) {
      if (this.type[i] !== 0) continue;
      if (this.rho[i]! < 0.9 * this.restDensity) continue;
      bulk.push(this.rho[i]! / this.restDensity - 1);
    }
    if (bulk.length === 0) return 0;
    let sum = 0;
    for (const v of bulk) sum += v * v;
    return Math.sqrt(sum / bulk.length);
  }

  meanVelocityInRegion(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
  ): { readonly count: number; readonly vx: number; readonly vy: number; readonly speed: number } {
    let count = 0;
    let sx = 0;
    let sy = 0;
    let ss = 0;
    for (let i = 0; i < this.fluidEnd; i += 1) {
      if (this.type[i] !== 0) continue;
      const x = this.px[i]!;
      const y = this.py[i]!;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      const vx = this.vx[i]!;
      const vy = this.vy[i]!;
      sx += vx;
      sy += vy;
      ss += Math.hypot(vx, vy);
      count += 1;
    }
    if (count === 0) return { count: 0, vx: 0, vy: 0, speed: 0 };
    return { count, vx: sx / count, vy: sy / count, speed: ss / count };
  }

  regionMeanPressure(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
  ): {
    readonly count: number;
    readonly pressurePa: number;
    readonly vx: number;
    readonly vy: number;
    readonly speed: number;
  } {
    let count = 0;
    let sumP = 0;
    let sx = 0;
    let sy = 0;
    let ss = 0;
    for (let i = 0; i < this.fluidEnd; i += 1) {
      if (this.type[i] !== 0) continue;
      const x = this.px[i]!;
      const y = this.py[i]!;
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      sumP += this.pressure[i]!;
      sx += this.vx[i]!;
      sy += this.vy[i]!;
      ss += Math.hypot(this.vx[i]!, this.vy[i]!);
      count += 1;
    }
    if (count === 0) return { count: 0, pressurePa: 0, vx: 0, vy: 0, speed: 0 };
    return { count, pressurePa: sumP / count, vx: sx / count, vy: sy / count, speed: ss / count };
  }

  setWaveMaker(enabled: boolean, amplitude?: number, frequencyHz?: number): void {
    this.waveMakerOn = enabled;
    if (amplitude !== undefined)
      (this as unknown as { waveMakerAmplitude: number }).waveMakerAmplitude = amplitude;
    if (frequencyHz !== undefined)
      (this as unknown as { waveMakerFrequency: number }).waveMakerFrequency = frequencyHz;
  }

  addStirrer(spec: SphStirrerSpec): void {
    this.stirrers.push(spec);
  }

  addRain(spec: SphRainSpec): void {
    this.rain.push(spec);
  }

  setToolEnabled(id: string, enabled: boolean): boolean {
    for (const em of this.emitters)
      if (em.id === id) {
        em.enabled = enabled;
        return true;
      }
    for (const dr of this.drains)
      if (dr.id === id) {
        dr.enabled = enabled;
        return true;
      }
    for (const p of this.pumps)
      if (p.id === id) {
        p.enabled = enabled;
        return true;
      }
    for (const st of this.stirrers)
      if (st.id === id) {
        st.enabled = enabled;
        return true;
      }
    for (const r of this.rain)
      if (r.id === id) {
        r.enabled = enabled;
        return true;
      }
    if (id === 'waveMaker') {
      this.setWaveMaker(enabled);
      return true;
    }
    return false;
  }

  setToolRate(id: string, ratePerSec: number): boolean {
    for (let k = 0; k < this.emitters.length; k += 1) {
      const em = this.emitters[k]!;
      if (em.id === id) {
        this.emitters[k] = { ...em, ratePerSec };
        return true;
      }
    }
    for (let k = 0; k < this.drains.length; k += 1) {
      const dr = this.drains[k]!;
      if (dr.id === id) {
        this.drains[k] = { ...dr, ratePerSec };
        return true;
      }
    }
    for (let k = 0; k < this.pumps.length; k += 1) {
      const p = this.pumps[k]!;
      if (p.id === id) {
        this.pumps[k] = { ...p, ratePerSec };
        return true;
      }
    }
    return false;
  }

  addEmitter(
    spec: Omit<SphEmitterSpec, 'ratePerSec'> & { readonly ratePerSec?: number },
  ): SphEmitterSpec {
    const em: SphEmitterSpec = {
      id: spec.id,
      x: spec.x,
      y: spec.y,
      vx: spec.vx,
      vy: spec.vy,
      ratePerSec: spec.ratePerSec ?? FLUIDS_CONFIG.tools.emitterDefaultRate,
      spreadDeg: spec.spreadDeg,
      dye: spec.dye,
      enabled: spec.enabled,
      ...(spec.color ? { color: spec.color } : {}),
    };
    this.emitters.push(em);
    return em;
  }

  addDrain(spec: SphDrainSpec): void {
    this.drains.push(spec);
  }

  addPump(spec: SphPumpSpec): void {
    this.pumps.push(spec);
  }

  /** Measure pressure at several depths in the fluid column (gauge Pa). */
  pressureProfile(
    x: number,
    depths: readonly number[],
    surfaceY: number,
  ): readonly SphProbeResult[] {
    return depths.map((depth) => this.probe(x, surfaceY - depth, depth));
  }

  /** Toggle deterministic modes or query particle count. */
  dispose(): void {
    this.wasm?.dispose();
    this.wasm = null;
  }

  fluidCount(): number {
    let n = 0;
    for (let i = 0; i < this.count; i += 1) if (this.type[i] === 0) n += 1;
    return n;
  }

  freeSurfaceFromVolume(): number {
    return (this.fluidCount() * this.spacing * this.spacing) / (this.tankWidth * this.thickness);
  }

  /** Viscous/CFL utility used by tests. */
  cflDt(): number {
    return this.estimateCflDt();
  }
}

export const TAU = TWO_PI;
