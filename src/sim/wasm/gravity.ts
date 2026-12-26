import type { PhysiaCore } from './core';

const DEFAULT_UNIFORM_NONE = Number.NaN;

export interface GravityWasmInit {
  readonly px: Float64Array;
  readonly py: Float64Array;
  readonly pz: Float64Array;
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  readonly vz: Float64Array;
  readonly mass: Float64Array;
  readonly fixed: Uint8Array;
  readonly alive: Uint8Array;
  readonly G: number;
  readonly softening: number;
  readonly uniformGravity?: number | null;
  readonly integrator?: 'leapfrog' | 'yoshida4';
}

/** Zero-allocation Wasm handle wrapper for direct N-body gravity stepping. */
export class WasmGravityDirect {
  private readonly core: PhysiaCore;
  private readonly n: number;
  private readonly handle: number;
  private readonly pxPtr: number;
  private readonly pyPtr: number;
  private readonly pzPtr: number;
  private readonly vxPtr: number;
  private readonly vyPtr: number;
  private readonly vzPtr: number;
  private readonly massPtr: number;
  private readonly fixedPtr: number;
  private readonly alivePtr: number;
  private readonly bytesF64: number;
  private disposed = false;

  constructor(core: PhysiaCore, state: GravityWasmInit) {
    this.core = core;
    this.n = state.px.length;
    this.handle = core.gravityNew(this.n);
    this.bytesF64 = Math.max(1, this.n) * 8;
    const bytesU8 = Math.max(1, this.n);
    this.pxPtr = core.alloc(this.bytesF64);
    this.pyPtr = core.alloc(this.bytesF64);
    this.pzPtr = core.alloc(this.bytesF64);
    this.vxPtr = core.alloc(this.bytesF64);
    this.vyPtr = core.alloc(this.bytesF64);
    this.vzPtr = core.alloc(this.bytesF64);
    this.massPtr = core.alloc(this.bytesF64);
    this.fixedPtr = core.alloc(bytesU8);
    this.alivePtr = core.alloc(bytesU8);
    this.writeArrays(state);
    core.gravityInit(
      this.handle,
      this.pxPtr,
      this.pyPtr,
      this.pzPtr,
      this.vxPtr,
      this.vyPtr,
      this.vzPtr,
      this.massPtr,
      this.fixedPtr,
      this.alivePtr,
      state.G,
      state.softening,
      state.uniformGravity ?? DEFAULT_UNIFORM_NONE,
      state.integrator === 'yoshida4' ? 1 : 0,
    );
  }

  private writeArrays(state: GravityWasmInit): void {
    this.core.f64View(this.pxPtr, this.n).set(state.px);
    this.core.f64View(this.pyPtr, this.n).set(state.py);
    this.core.f64View(this.pzPtr, this.n).set(state.pz);
    this.core.f64View(this.vxPtr, this.n).set(state.vx);
    this.core.f64View(this.vyPtr, this.n).set(state.vy);
    this.core.f64View(this.vzPtr, this.n).set(state.vz);
    this.core.f64View(this.massPtr, this.n).set(state.mass);
    this.core.u8View(this.fixedPtr, this.n).set(state.fixed);
    this.core.u8View(this.alivePtr, this.n).set(state.alive);
  }

  /** Advances one fixed step; 0 = ok, 1 invalid dt, 2 non-finite state. */
  step(dt: number): number {
    return this.core.gravityStep(this.handle, dt);
  }

  readState(out: {
    readonly px: Float64Array;
    readonly py: Float64Array;
    readonly pz: Float64Array;
    readonly vx: Float64Array;
    readonly vy: Float64Array;
    readonly vz: Float64Array;
  }): void {
    this.core.gravityReadState(
      this.handle,
      this.pxPtr,
      this.pyPtr,
      this.pzPtr,
      this.vxPtr,
      this.vyPtr,
      this.vzPtr,
    );
    out.px.set(this.core.f64View(this.pxPtr, this.n));
    out.py.set(this.core.f64View(this.pyPtr, this.n));
    out.pz.set(this.core.f64View(this.pzPtr, this.n));
    out.vx.set(this.core.f64View(this.vxPtr, this.n));
    out.vy.set(this.core.f64View(this.vyPtr, this.n));
    out.vz.set(this.core.f64View(this.vzPtr, this.n));
  }

  writeState(
    state: {
      readonly px: Float64Array;
      readonly py: Float64Array;
      readonly pz: Float64Array;
      readonly vx: Float64Array;
      readonly vy: Float64Array;
      readonly vz: Float64Array;
    },
    stepIndex: number,
    time: number,
  ): void {
    this.core.f64View(this.pxPtr, this.n).set(state.px);
    this.core.f64View(this.pyPtr, this.n).set(state.py);
    this.core.f64View(this.pzPtr, this.n).set(state.pz);
    this.core.f64View(this.vxPtr, this.n).set(state.vx);
    this.core.f64View(this.vyPtr, this.n).set(state.vy);
    this.core.f64View(this.vzPtr, this.n).set(state.vz);
    this.core.gravityWriteState(
      this.handle,
      this.pxPtr,
      this.pyPtr,
      this.pzPtr,
      this.vxPtr,
      this.vyPtr,
      this.vzPtr,
      stepIndex,
      time,
    );
  }

  readMass(out: Float64Array): void {
    this.core.gravityReadMass(this.handle, this.massPtr);
    out.set(this.core.f64View(this.massPtr, this.n));
  }

  get stepIndex(): number {
    return this.core.gravityStepIndex(this.handle);
  }

  get time(): number {
    return this.core.gravityTime(this.handle);
  }

  get aliveCount(): number {
    return this.core.gravityAliveCount(this.handle);
  }

  hash(): string {
    return this.core.gravityHash(this.handle);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.core.gravityFree(this.handle);
    this.core.free(this.pxPtr, this.bytesF64);
    this.core.free(this.pyPtr, this.bytesF64);
    this.core.free(this.pzPtr, this.bytesF64);
    this.core.free(this.vxPtr, this.bytesF64);
    this.core.free(this.vyPtr, this.bytesF64);
    this.core.free(this.vzPtr, this.bytesF64);
    this.core.free(this.massPtr, this.bytesF64);
    this.core.free(this.fixedPtr, Math.max(1, this.n));
    this.core.free(this.alivePtr, Math.max(1, this.n));
  }
}
