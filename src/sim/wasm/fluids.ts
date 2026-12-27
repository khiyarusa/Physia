import type { PhysiaCore } from './core';

export interface SphWasmParams {
  readonly h: number;
  readonly support: number;
  readonly kernelAlpha: number;
  readonly restDensity: number;
  readonly particleMass: number;
  readonly c0: number;
  readonly gamma: number;
  readonly alpha: number;
  readonly viscosityModel: 0 | 1;
  readonly viscosity: number;
  readonly xsph: number;
  readonly surfaceTension: number;
  readonly gravity: number;
  readonly gridW: number;
  readonly gridH: number;
  readonly cellSize: number;
  readonly originX: number;
  readonly originY: number;
  readonly minDensityRatio: number;
}

export interface SphWasmInput {
  readonly n: number;
  readonly px: Float32Array;
  readonly py: Float32Array;
  readonly vx: Float32Array;
  readonly vy: Float32Array;
  readonly type: Uint8Array;
  readonly bodyOf: Int32Array;
}

export interface SphWasmOutput {
  readonly rho: Float32Array;
  readonly pressure: Float32Array;
  readonly ax: Float32Array;
  readonly ay: Float32Array;
  readonly dvx: Float32Array;
  readonly dvy: Float32Array;
}

const PARAM_COUNT = 20;

/** Zero-allocation WASM handle wrapper for the WCSPH density/pressure/force hot loop. */
export class WasmSphFluid {
  private readonly core: PhysiaCore;
  private readonly maxParticles: number;
  private readonly maxBodies: number;
  private readonly handle: number;
  private readonly paramsPtr: number;
  private readonly typePtr: number;
  private readonly pxPtr: number;
  private readonly pyPtr: number;
  private readonly vxPtr: number;
  private readonly vyPtr: number;
  private readonly rhoPtr: number;
  private readonly pressurePtr: number;
  private readonly axPtr: number;
  private readonly ayPtr: number;
  private readonly dvxPtr: number;
  private readonly dvyPtr: number;
  private readonly bodyOfPtr: number;
  private readonly bodyXPtr: number;
  private readonly bodyYPtr: number;
  private readonly bodyFxPtr: number;
  private readonly bodyFyPtr: number;
  private readonly bodyTqPtr: number;
  private readonly f32Bytes: number;
  private readonly bodyBytes: number;
  private disposed = false;

  constructor(core: PhysiaCore, maxParticles: number, maxBodies: number) {
    this.core = core;
    this.maxParticles = Math.max(1, maxParticles);
    this.maxBodies = Math.max(1, maxBodies);
    this.handle = core.sphNew(this.maxParticles, this.maxBodies);
    this.f32Bytes = this.maxParticles * 4;
    this.bodyBytes = this.maxBodies * 8;
    this.paramsPtr = core.alloc(PARAM_COUNT * 8);
    this.typePtr = core.alloc(this.maxParticles);
    this.pxPtr = core.alloc(this.f32Bytes);
    this.pyPtr = core.alloc(this.f32Bytes);
    this.vxPtr = core.alloc(this.f32Bytes);
    this.vyPtr = core.alloc(this.f32Bytes);
    this.rhoPtr = core.alloc(this.f32Bytes);
    this.pressurePtr = core.alloc(this.f32Bytes);
    this.axPtr = core.alloc(this.f32Bytes);
    this.ayPtr = core.alloc(this.f32Bytes);
    this.dvxPtr = core.alloc(this.f32Bytes);
    this.dvyPtr = core.alloc(this.f32Bytes);
    this.bodyOfPtr = core.alloc(this.maxParticles * 4);
    this.bodyXPtr = core.alloc(this.bodyBytes);
    this.bodyYPtr = core.alloc(this.bodyBytes);
    this.bodyFxPtr = core.alloc(this.bodyBytes);
    this.bodyFyPtr = core.alloc(this.bodyBytes);
    this.bodyTqPtr = core.alloc(this.bodyBytes);
  }

  /** Runs one WCSPH substep kernel; returns bit0 density NaN, bit1 pressure NaN. */
  run(
    input: SphWasmInput,
    params: SphWasmParams,
    bodyX: readonly number[],
    bodyY: readonly number[],
    out: SphWasmOutput,
  ): number {
    const n = input.n;
    const bodyCount = Math.min(bodyX.length, this.maxBodies);
    if (n > this.maxParticles) {
      throw new Error('physia-core: sph particle count exceeds capacity');
    }
    const p = this.core.f64View(this.paramsPtr, PARAM_COUNT);
    p[0] = params.h;
    p[1] = params.support;
    p[2] = params.kernelAlpha;
    p[3] = params.restDensity;
    p[4] = params.particleMass;
    p[5] = params.c0;
    p[6] = params.gamma;
    p[7] = params.alpha;
    p[8] = params.viscosityModel;
    p[9] = params.viscosity;
    p[10] = params.xsph;
    p[11] = params.surfaceTension;
    p[12] = params.gravity;
    p[13] = params.gridW;
    p[14] = params.gridH;
    p[15] = params.cellSize;
    p[16] = params.originX;
    p[17] = params.originY;
    p[18] = params.minDensityRatio;
    p[19] = bodyCount;
    if (n > 0) {
      this.core.u8View(this.typePtr, n).set(input.type.subarray(0, n));
      this.core.f32View(this.pxPtr, n).set(input.px.subarray(0, n));
      this.core.f32View(this.pyPtr, n).set(input.py.subarray(0, n));
      this.core.f32View(this.vxPtr, n).set(input.vx.subarray(0, n));
      this.core.f32View(this.vyPtr, n).set(input.vy.subarray(0, n));
      this.core.i32View(this.bodyOfPtr, n).set(input.bodyOf.subarray(0, n));
    }
    if (bodyCount > 0) {
      const bx = this.core.f64View(this.bodyXPtr, bodyCount);
      const by = this.core.f64View(this.bodyYPtr, bodyCount);
      for (let b = 0; b < bodyCount; b += 1) {
        bx[b] = bodyX[b] ?? 0;
        by[b] = bodyY[b] ?? 0;
      }
    }
    const flags = this.core.sphForces(
      this.handle,
      n,
      this.paramsPtr,
      this.typePtr,
      this.pxPtr,
      this.pyPtr,
      this.vxPtr,
      this.vyPtr,
      this.rhoPtr,
      this.pressurePtr,
      this.axPtr,
      this.ayPtr,
      this.dvxPtr,
      this.dvyPtr,
      this.bodyOfPtr,
      this.bodyXPtr,
      this.bodyYPtr,
      this.bodyFxPtr,
      this.bodyFyPtr,
      this.bodyTqPtr,
    );
    if (n > 0) {
      out.rho.set(this.core.f32View(this.rhoPtr, n));
      out.pressure.set(this.core.f32View(this.pressurePtr, n));
      out.ax.set(this.core.f32View(this.axPtr, n));
      out.ay.set(this.core.f32View(this.ayPtr, n));
      out.dvx.set(this.core.f32View(this.dvxPtr, n));
      out.dvy.set(this.core.f32View(this.dvyPtr, n));
    }
    return flags;
  }

  readBodyForces(
    bodyCount: number,
    fx: Float64Array,
    fy: Float64Array,
    torque: Float64Array,
  ): void {
    const count = Math.min(bodyCount, this.maxBodies);
    if (count <= 0) return;
    fx.set(this.core.f64View(this.bodyFxPtr, count));
    fy.set(this.core.f64View(this.bodyFyPtr, count));
    torque.set(this.core.f64View(this.bodyTqPtr, count));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.core.sphFree(this.handle);
    this.core.free(this.paramsPtr, PARAM_COUNT * 8);
    this.core.free(this.typePtr, this.maxParticles);
    for (const ptr of [
      this.pxPtr,
      this.pyPtr,
      this.vxPtr,
      this.vyPtr,
      this.rhoPtr,
      this.pressurePtr,
      this.axPtr,
      this.ayPtr,
      this.dvxPtr,
      this.dvyPtr,
    ]) {
      this.core.free(ptr, this.f32Bytes);
    }
    this.core.free(this.bodyOfPtr, this.maxParticles * 4);
    for (const ptr of [
      this.bodyXPtr,
      this.bodyYPtr,
      this.bodyFxPtr,
      this.bodyFyPtr,
      this.bodyTqPtr,
    ]) {
      this.core.free(ptr, this.bodyBytes);
    }
  }
}
