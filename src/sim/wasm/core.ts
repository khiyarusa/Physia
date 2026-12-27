/**
 * Typed boundary over the Rust/WebAssembly Physia core (`crates/physia-core`).
 * No `wasm-bindgen`: a tiny import-free module with linear-memory buffers.
 * All numeric buffers are caller-owned; hot steps perform zero JS allocations.
 */

type WasmFn = (...args: number[]) => number | bigint;

const HEX_WIDTH = 16;
const FNV_OFFSET_HEX = 'cbf29ce484222325';

function formatHash(value: number | bigint): string {
  const unsigned = BigInt.asUintN(64, BigInt(value));
  return unsigned.toString(16).padStart(HEX_WIDTH, '0');
}

export interface RngStepResult {
  readonly state: number;
  readonly value: number;
}

export interface AccumulateResult {
  readonly acc: number;
  readonly steps: number;
}

export class PhysiaCore {
  private readonly raw: Record<string, unknown>;
  private readonly memory: WebAssembly.Memory;
  private scratch = 0;

  constructor(instance: WebAssembly.Instance) {
    this.raw = instance.exports as unknown as Record<string, unknown>;
    const memory = this.raw.memory;
    if (!(memory instanceof WebAssembly.Memory)) {
      throw new Error('physia-core: missing exported linear memory');
    }
    this.memory = memory;
    this.scratch = this.alloc(16);
    const version = this.callNumber('physia_abi_version');
    if (version !== 1) {
      throw new Error(`physia-core: unsupported ABI version ${String(version)}`);
    }
  }

  private fn(name: string): WasmFn {
    const value = this.raw[name];
    if (typeof value !== 'function') {
      throw new Error(`physia-core: missing export ${name}`);
    }
    return value as WasmFn;
  }

  private callNumber(name: string, ...args: number[]): number {
    const fn = this.fn(name);
    const result = fn(...args);
    return typeof result === 'bigint' ? Number(result) : result;
  }

  private callBigInt(name: string, ...args: number[]): bigint {
    const fn = this.fn(name);
    const result = fn(...args);
    return BigInt.asUintN(64, typeof result === 'bigint' ? result : BigInt(result));
  }

  alloc(size: number): number {
    if (!(size > 0)) {
      return 0;
    }
    const ptr = this.callNumber('physia_alloc', size);
    if (!ptr) {
      throw new Error('physia-core: out of memory');
    }
    return ptr;
  }

  free(ptr: number, size: number): void {
    if (ptr && size > 0) {
      this.callNumber('physia_dealloc', ptr, size);
    }
  }

  u8View(ptr: number, len: number): Uint8Array {
    return new Uint8Array(this.memory.buffer, ptr, len);
  }

  u16View(ptr: number, len: number): Uint16Array {
    return new Uint16Array(this.memory.buffer, ptr, len);
  }

  u32View(ptr: number, len: number): Uint32Array {
    return new Uint32Array(this.memory.buffer, ptr, len);
  }

  i32View(ptr: number, len: number): Int32Array {
    return new Int32Array(this.memory.buffer, ptr, len);
  }

  f64View(ptr: number, len: number): Float64Array {
    return new Float64Array(this.memory.buffer, ptr, len);
  }

  f32View(ptr: number, len: number): Float32Array {
    return new Float32Array(this.memory.buffer, ptr, len);
  }

  // ── Deterministic core ────────────────────────────────────────────────────

  /** FNV-1a 64-bit hash of quantized doubles + step index (exact TS parity). */
  hashState(values: ArrayLike<number>, stepIndex: number): string {
    const len = values.length;
    if (len === 0) {
      return formatHash(this.callBigInt('physia_hash_state', 0, 0, stepIndex));
    }
    const bytes = len * 8;
    const ptr = this.alloc(bytes);
    try {
      const view = this.f64View(ptr, len);
      for (let i = 0; i < len; i += 1) {
        view[i] = values[i] ?? 0;
      }
      return formatHash(this.callBigInt('physia_hash_state', ptr, len, stepIndex));
    } finally {
      this.free(ptr, bytes);
    }
  }

  /** FNV-1a 64-bit hash of UTF-16 code units (exact TS hashText parity). */
  hashText(text: string): string {
    const len = text.length;
    if (len === 0) {
      return formatHash(this.callBigInt('physia_hash_utf16', 0, 0));
    }
    const bytes = len * 2;
    const ptr = this.alloc(bytes);
    try {
      const view = this.u16View(ptr, len);
      for (let i = 0; i < len; i += 1) {
        view[i] = text.charCodeAt(i);
      }
      return formatHash(this.callBigInt('physia_hash_utf16', ptr, len));
    } finally {
      this.free(ptr, bytes);
    }
  }

  rngNext(state: number): RngStepResult {
    const value = this.callNumber('physia_rng_next', state >>> 0, this.scratch);
    const nextState = this.u32View(this.scratch, 1)[0] ?? 0;
    return { state: nextState, value };
  }

  accumulateFixed(
    acc: number,
    frameDtSeconds: number,
    dtSeconds: number,
    maxSteps: number,
  ): AccumulateResult {
    const steps = this.callNumber(
      'physia_accumulate_fixed',
      acc,
      frameDtSeconds,
      dtSeconds,
      maxSteps,
      this.scratch,
    );
    const nextAcc = this.f64View(this.scratch, 1)[0] ?? acc;
    return { acc: nextAcc, steps };
  }

  /** Deterministic unavailable fallback hash (mirrors Rust default constant). */
  static fallbackHash(): string {
    return FNV_OFFSET_HEX;
  }

  // ── Analytic solver handle ABI ────────────────────────────────────────────

  analyticNew(): number {
    const handle = this.callNumber('physia_analytic_new');
    if (!handle) {
      throw new Error('physia-core: failed to allocate analytic solver');
    }
    return handle;
  }

  analyticFree(handle: number): void {
    if (handle) {
      this.callNumber('physia_analytic_free', handle);
    }
  }

  analyticInit(
    handle: number,
    kinds: Uint8Array,
    params: Float64Array,
    positions: Float64Array,
    velocities: Float64Array,
    gravity: readonly [number, number, number],
    rk4: boolean,
    seed: number,
  ): void {
    const n = kinds.length;
    const kindsBytes = Math.max(1, n);
    const paramsBytes = Math.max(1, params.length) * 8;
    const vecBytes = Math.max(1, n * 3) * 8;
    const gravityBytes = 3 * 8;
    const kindsPtr = this.alloc(kindsBytes);
    const paramsPtr = this.alloc(paramsBytes);
    const posPtr = this.alloc(vecBytes);
    const velPtr = this.alloc(vecBytes);
    const gravityPtr = this.alloc(gravityBytes);
    try {
      if (n > 0) {
        this.u8View(kindsPtr, n).set(kinds);
        this.f64View(paramsPtr, params.length).set(params);
        this.f64View(posPtr, n * 3).set(positions);
        this.f64View(velPtr, n * 3).set(velocities);
      }
      this.f64View(gravityPtr, 3).set(gravity);
      const code = this.callNumber(
        'physia_analytic_init',
        handle,
        n,
        kindsPtr,
        paramsPtr,
        posPtr,
        velPtr,
        gravityPtr,
        rk4 ? 1 : 0,
        seed >>> 0,
      );
      if (code !== 0) {
        throw new Error(`physia-core: analytic init failed (${code})`);
      }
    } finally {
      this.free(kindsPtr, kindsBytes);
      this.free(paramsPtr, paramsBytes);
      this.free(posPtr, vecBytes);
      this.free(velPtr, vecBytes);
      this.free(gravityPtr, gravityBytes);
    }
  }

  analyticSetParams(
    handle: number,
    kinds: Uint8Array,
    params: Float64Array,
    gravity: readonly [number, number, number],
    rk4: boolean,
  ): void {
    const n = kinds.length;
    const kindsBytes = Math.max(1, n);
    const paramsBytes = Math.max(1, params.length) * 8;
    const gravityBytes = 3 * 8;
    const kindsPtr = this.alloc(kindsBytes);
    const paramsPtr = this.alloc(paramsBytes);
    const gravityPtr = this.alloc(gravityBytes);
    try {
      if (n > 0) {
        this.u8View(kindsPtr, n).set(kinds);
        this.f64View(paramsPtr, params.length).set(params);
      }
      this.f64View(gravityPtr, 3).set(gravity);
      const code = this.callNumber(
        'physia_analytic_set_params',
        handle,
        n,
        kindsPtr,
        paramsPtr,
        gravityPtr,
        rk4 ? 1 : 0,
      );
      if (code !== 0) {
        throw new Error(`physia-core: analytic set_params failed (${code})`);
      }
    } finally {
      this.free(kindsPtr, kindsBytes);
      this.free(paramsPtr, paramsBytes);
      this.free(gravityPtr, gravityBytes);
    }
  }

  analyticSetClock(handle: number, stepIndex: number, rngState: number): void {
    this.callNumber('physia_analytic_set_clock', handle, stepIndex, rngState >>> 0);
  }

  analyticStep(handle: number, dt: number): number {
    return this.callNumber('physia_analytic_step', handle, dt);
  }

  analyticNonfiniteAt(handle: number, index: number): number {
    return this.callNumber('physia_analytic_nonfinite_at', handle, index);
  }

  analyticSetFrozen(handle: number, index: number, frozen: boolean): void {
    this.callNumber('physia_analytic_set_frozen', handle, index, frozen ? 1 : 0);
  }

  analyticIsFrozen(handle: number, index: number): boolean {
    return this.callNumber('physia_analytic_is_frozen', handle, index) !== 0;
  }

  analyticReadStateRaw(handle: number, ptr: number): void {
    this.callNumber('physia_analytic_read_state', handle, ptr);
  }

  analyticReadPreviousRaw(handle: number, ptr: number): void {
    this.callNumber('physia_analytic_read_previous', handle, ptr);
  }

  analyticWriteStateRaw(handle: number, ptr: number, len: number): void {
    const code = this.callNumber('physia_analytic_write_state', handle, ptr, len);
    if (code !== 0) {
      throw new Error(`physia-core: analytic write_state failed (${code})`);
    }
  }

  analyticStepIndex(handle: number): number {
    return this.callNumber('physia_analytic_step_index', handle);
  }

  analyticRngState(handle: number): number {
    return this.callNumber('physia_analytic_rng_state', handle);
  }

  analyticHash(handle: number): string {
    return formatHash(this.callBigInt('physia_analytic_hash', handle));
  }

  analyticSnapshotBytes(handle: number): number {
    return this.callNumber('physia_analytic_snapshot_bytes', handle);
  }

  analyticSnapshotRaw(handle: number, ptr: number, capacity: number): number {
    return this.callNumber('physia_analytic_snapshot', handle, ptr, capacity);
  }

  analyticRestoreRaw(handle: number, ptr: number, len: number): void {
    this.callNumber('physia_analytic_restore', handle, ptr, len);
  }

  // ── Gravity direct N-body handle ABI (stage 24) ───────────────────────────

  gravityNew(n: number): number {
    const handle = this.callNumber('physia_gravity_new', n >>> 0);
    if (!handle) {
      throw new Error('physia-core: failed to allocate gravity solver');
    }
    return handle;
  }

  gravityFree(handle: number): void {
    if (handle) this.callNumber('physia_gravity_free', handle);
  }

  gravityInit(
    handle: number,
    pxPtr: number,
    pyPtr: number,
    pzPtr: number,
    vxPtr: number,
    vyPtr: number,
    vzPtr: number,
    massPtr: number,
    fixedPtr: number,
    alivePtr: number,
    g: number,
    softening: number,
    uniform: number,
    integrator: 0 | 1,
  ): void {
    const code = this.callNumber(
      'physia_gravity_init',
      handle,
      pxPtr,
      pyPtr,
      pzPtr,
      vxPtr,
      vyPtr,
      vzPtr,
      massPtr,
      fixedPtr,
      alivePtr,
      g,
      softening,
      uniform,
      integrator,
    );
    if (code !== 1) {
      throw new Error(`physia-core: gravity init failed (${code})`);
    }
  }

  gravityStep(handle: number, dt: number): number {
    return this.callNumber('physia_gravity_step', handle, dt);
  }

  gravityReadState(
    handle: number,
    pxPtr: number,
    pyPtr: number,
    pzPtr: number,
    vxPtr: number,
    vyPtr: number,
    vzPtr: number,
  ): void {
    this.callNumber('physia_gravity_read_state', handle, pxPtr, pyPtr, pzPtr, vxPtr, vyPtr, vzPtr);
  }

  gravityWriteState(
    handle: number,
    pxPtr: number,
    pyPtr: number,
    pzPtr: number,
    vxPtr: number,
    vyPtr: number,
    vzPtr: number,
    stepIndex: number,
    time: number,
  ): void {
    this.callNumber(
      'physia_gravity_write_state',
      handle,
      pxPtr,
      pyPtr,
      pzPtr,
      vxPtr,
      vyPtr,
      vzPtr,
      stepIndex,
      time,
    );
  }

  gravityStepIndex(handle: number): number {
    return this.callNumber('physia_gravity_step_index', handle);
  }

  gravityTime(handle: number): number {
    return this.callNumber('physia_gravity_time', handle);
  }

  gravityAliveCount(handle: number): number {
    return this.callNumber('physia_gravity_alive_count', handle);
  }

  gravityReadMass(handle: number, outPtr: number): void {
    this.callNumber('physia_gravity_read_mass', handle, outPtr);
  }

  gravityHash(handle: number): string {
    return formatHash(this.callBigInt('physia_gravity_hash', handle));
  }

  // ── WCSPH fluids hot-loop handle ABI (stage 24) ───────────────────────────

  sphNew(cap: number, maxBodies: number): number {
    const handle = this.callNumber('physia_sph_new', cap >>> 0, maxBodies >>> 0);
    if (!handle) {
      throw new Error('physia-core: failed to allocate sph solver');
    }
    return handle;
  }

  sphFree(handle: number): void {
    if (handle) this.callNumber('physia_sph_free', handle);
  }

  waveNew(n: number): number {
    const handle = this.callNumber('physia_wave_new', n >>> 0);
    if (!handle) throw new Error('physia-core: failed to allocate wave solver');
    return handle;
  }

  waveFree(handle: number): void {
    if (handle) this.callNumber('physia_wave_free', handle);
  }

  waveInitStatic(handle: number, maskPtr: number, spongePtr: number): void {
    const code = this.callNumber('physia_wave_init_static', handle, maskPtr, spongePtr);
    if (code !== 0) throw new Error(`physia-core: wave init_static failed (${code})`);
  }

  waveWriteState(handle: number, curPtr: number, prevPtr: number): void {
    const code = this.callNumber('physia_wave_write_state', handle, curPtr, prevPtr);
    if (code !== 0) throw new Error(`physia-core: wave write_state failed (${code})`);
  }

  waveReadState(handle: number, curPtr: number, prevPtr: number, avgPtr: number): void {
    this.callNumber('physia_wave_read_state', handle, curPtr, prevPtr, avgPtr);
  }

  waveStep(handle: number, grid: number, paramsPtr: number, sourcePtr: number): number {
    return this.callNumber('physia_wave_step', handle, grid >>> 0, paramsPtr, sourcePtr);
  }

  waveResetAvg(handle: number): void {
    this.callNumber('physia_wave_reset_avg', handle);
  }

  sphForces(
    handle: number,
    n: number,
    paramsPtr: number,
    typePtr: number,
    pxPtr: number,
    pyPtr: number,
    vxPtr: number,
    vyPtr: number,
    rhoPtr: number,
    pressurePtr: number,
    axPtr: number,
    ayPtr: number,
    dvxPtr: number,
    dvyPtr: number,
    bodyOfPtr: number,
    bodyXPtr: number,
    bodyYPtr: number,
    bodyFxPtr: number,
    bodyFyPtr: number,
    bodyTqPtr: number,
  ): number {
    return this.callNumber(
      'physia_sph_forces',
      handle,
      n,
      paramsPtr,
      typePtr,
      pxPtr,
      pyPtr,
      vxPtr,
      vyPtr,
      rhoPtr,
      pressurePtr,
      axPtr,
      ayPtr,
      dvxPtr,
      dvyPtr,
      bodyOfPtr,
      bodyXPtr,
      bodyYPtr,
      bodyFxPtr,
      bodyFyPtr,
      bodyTqPtr,
    );
  }
}
