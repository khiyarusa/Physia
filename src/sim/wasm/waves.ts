import type { PhysiaCore } from './core';

/** Parameters layout must match `physia_wave_step` docs (13 f64 values). */
export interface WaveStepParams {
  readonly dt: number;
  readonly coeff: number;
  readonly damp: number;
  readonly spongeK: number;
  readonly mur: number;
  readonly cosPhase: number;
  readonly sinPhase: number;
  readonly demodSteps: number;
  readonly incoherent: boolean;
  readonly alpha: number;
  readonly reflective: boolean;
  readonly demodActive: boolean;
}

const PARAM_COUNT = 13;

/** Typed handle over the Rust/WASM scalar 2D wave-tank step kernel. */
export class WasmWaveTank {
  private readonly core: PhysiaCore;
  private readonly gridSize: number;
  private readonly cells: number;
  private readonly handle: number;
  private readonly paramsPtr: number;
  private readonly maskPtr: number;
  private readonly spongePtr: number;
  private readonly curPtr: number;
  private readonly prevPtr: number;
  private readonly nextPtr: number;
  private readonly avgPtr: number;
  private readonly sourcePtr: number;
  private disposed = false;

  constructor(core: PhysiaCore, gridSize: number) {
    this.core = core;
    this.gridSize = gridSize;
    this.cells = gridSize * gridSize;
    this.handle = core.waveNew(gridSize);
    this.paramsPtr = core.alloc(PARAM_COUNT * 8);
    this.maskPtr = core.alloc(this.cells);
    this.spongePtr = core.alloc(this.cells * 4);
    this.curPtr = core.alloc(this.cells * 4);
    this.prevPtr = core.alloc(this.cells * 4);
    this.nextPtr = core.alloc(this.cells * 4);
    this.avgPtr = core.alloc(this.cells * 4);
    this.sourcePtr = core.alloc(this.cells * 4);
  }

  syncStatic(mask: Uint8Array, sponge: Float32Array): void {
    this.core.u8View(this.maskPtr, this.cells).set(mask);
    this.core.f32View(this.spongePtr, this.cells).set(sponge);
    this.core.waveInitStatic(this.handle, this.maskPtr, this.spongePtr);
  }

  syncState(currentEta: Float32Array, prevEta: Float32Array): void {
    this.core.f32View(this.curPtr, this.cells).set(currentEta);
    this.core.f32View(this.prevPtr, this.cells).set(prevEta);
    this.core.waveWriteState(this.handle, this.curPtr, this.prevPtr);
  }

  resetAverage(): void {
    this.core.waveResetAvg(this.handle);
  }

  /** Advance one substep; returns true when a non-finite cell was clamped. */
  substep(params: WaveStepParams, sourceScratch: Float32Array): boolean {
    const p = this.core.f64View(this.paramsPtr, PARAM_COUNT);
    p[0] = params.dt;
    p[1] = params.coeff;
    p[2] = params.damp;
    p[3] = params.spongeK;
    p[4] = params.mur;
    p[5] = params.cosPhase;
    p[6] = params.sinPhase;
    p[7] = params.demodSteps;
    p[8] = params.incoherent ? 1 : 0;
    p[9] = params.alpha;
    p[10] = params.reflective ? 1 : 0;
    p[11] = params.demodActive ? 1 : 0;
    p[12] = 0;
    this.core.f32View(this.sourcePtr, this.cells).set(sourceScratch);
    return this.core.waveStep(this.handle, this.gridSize, this.paramsPtr, this.sourcePtr) !== 0;
  }

  readOut(currentEta: Float32Array, prevEta: Float32Array, avgIntensity: Float32Array): void {
    this.core.waveReadState(this.handle, this.curPtr, this.prevPtr, this.avgPtr);
    currentEta.set(this.core.f32View(this.curPtr, this.cells));
    prevEta.set(this.core.f32View(this.prevPtr, this.cells));
    avgIntensity.set(this.core.f32View(this.avgPtr, this.cells));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.core.waveFree(this.handle);
    this.core.free(this.paramsPtr, PARAM_COUNT * 8);
    this.core.free(this.maskPtr, this.cells);
    for (const ptr of [
      this.spongePtr,
      this.curPtr,
      this.prevPtr,
      this.nextPtr,
      this.avgPtr,
      this.sourcePtr,
    ]) {
      this.core.free(ptr, this.cells * 4);
    }
  }
}
