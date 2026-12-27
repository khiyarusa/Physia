//! Physia simulation core — Rust/WebAssembly foundation (v2 owner directive).
//!
//! Zero-dependency crate exposing a small `extern "C"` ABI so the TypeScript
//! boundary needs no wasm-bindgen/wasm-pack. Determinism contract:
//! - no wall-clock, no randomness, no threads, no imports
//! - IEEE-754 f64 arithmetic without FMA (parity with the v1 TS core)
//! - mulberry32 RNG, FNV-1a 64-bit quantized state hash, analytic solvers.

use std::alloc::{alloc, dealloc, Layout};
use std::slice;

mod fluids;
mod waves;

const STATE_STRIDE: usize = 13;
const PARAM_STRIDE: usize = 5;

const MULBERRY_INCREMENT: u32 = 0x6d2b_79f5;
const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;
const QUANTIZE_SCALE: f64 = 1e9;
const UINT32_RANGE: f64 = 4_294_967_296.0;

// ── Memory helpers ──────────────────────────────────────────────────────────

#[no_mangle]
pub extern "C" fn physia_alloc(size: usize) -> *mut u8 {
    if size == 0 {
        return std::ptr::null_mut();
    }
    match Layout::from_size_align(size, 8) {
        Ok(layout) => unsafe { alloc(layout) },
        Err(_) => std::ptr::null_mut(),
    }
}

#[no_mangle]
pub extern "C" fn physia_dealloc(ptr: *mut u8, size: usize) {
    if ptr.is_null() || size == 0 {
        return;
    }
    if let Ok(layout) = Layout::from_size_align(size, 8) {
        unsafe { dealloc(ptr, layout) };
    }
}

/// ABI version marker for the TS boundary (`1` = stage-21 foundations).
#[no_mangle]
pub extern "C" fn physia_abi_version() -> u32 {
    1
}

// ── Deterministic RNG (mulberry32, exact parity with TS createSimRng) ───────

fn mulberry_step(state: u32) -> (u32, f64) {
    let next = state.wrapping_add(MULBERRY_INCREMENT);
    let mut t = next;
    t = (t ^ (t >> 15)).wrapping_mul(t | 1);
    t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
    let unit = ((t ^ (t >> 14)) as f64) / UINT32_RANGE;
    (next, unit)
}

/// Advance the RNG state and write the new state to `out_state`.
#[no_mangle]
pub extern "C" fn physia_rng_next(state: u32, out_state: *mut u32) -> f64 {
    let (next, unit) = mulberry_step(state);
    if !out_state.is_null() {
        unsafe { *out_state = next };
    }
    unit
}

// ── FNV-1a 64-bit quantized state hash ──────────────────────────────────────

fn mix_byte(hash: &mut u64, byte: u8) {
    *hash ^= u64::from(byte);
    *hash = hash.wrapping_mul(FNV_PRIME);
}

/// JS `Math.round` semantics (ties toward +infinity) for finite scaled values.
fn js_round(value: f64) -> f64 {
    (value + 0.5).floor()
}

/// Low 64 bits of the integer value of a finite integer-valued f64, matching
/// `BigInt(quantized)` + mask in the TS `hashState`.
fn quantized_low64(value: f64) -> u64 {
    let scaled = value * QUANTIZE_SCALE;
    if !scaled.is_finite() {
        return 0;
    }
    let rounded = js_round(scaled);
    if rounded == 0.0 {
        return 0;
    }
    let negative = rounded < 0.0;
    let abs = rounded.abs();
    let bits = abs.to_bits();
    let exp_bits = ((bits >> 52) & 0x7ff) as i32;
    let mantissa = (bits & ((1u64 << 52) - 1)) | (1u64 << 52);
    let exponent = exp_bits - 1023;
    let magnitude = if exponent < 0 {
        // Rounded values are integers; a negative exponent can only be 0 here.
        0
    } else if exponent <= 52 {
        mantissa >> (52 - exponent)
    } else {
        let shift = exponent - 52;
        if shift >= 64 {
            0
        } else {
            mantissa << shift
        }
    };
    if negative {
        magnitude.wrapping_neg()
    } else {
        magnitude
    }
}

fn mix_number(hash: &mut u64, value: f64) {
    let n = quantized_low64(value);
    for byte in 0..8 {
        mix_byte(hash, ((n >> (byte * 8)) & 0xff) as u8);
    }
}

fn hash_slice(state: &[f64], step_index: f64) -> u64 {
    let mut hash = FNV_OFFSET;
    for value in state {
        mix_number(&mut hash, *value);
    }
    mix_number(&mut hash, step_index);
    hash
}

#[no_mangle]
pub extern "C" fn physia_hash_state(ptr: *const f64, len: usize, step_index: f64) -> u64 {
    if len == 0 || ptr.is_null() {
        return hash_slice(&[], step_index);
    }
    let values = unsafe { slice::from_raw_parts(ptr, len) };
    hash_slice(values, step_index)
}

#[no_mangle]
pub extern "C" fn physia_hash_utf16(ptr: *const u16, len: usize) -> u64 {
    let mut hash = FNV_OFFSET;
    if !ptr.is_null() && len > 0 {
        let units = unsafe { slice::from_raw_parts(ptr, len) };
        for code in units {
            mix_byte(&mut hash, (*code & 0xff) as u8);
            mix_byte(&mut hash, ((*code >> 8) & 0xff) as u8);
        }
    }
    hash
}

// ── Analytic solver (projectile RK4 + drag, spring mass Euler/RK4) ──────────

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Inert,
    Projectile,
    Spring,
}

impl Kind {
    fn from_u8(value: u8) -> Self {
        match value {
            1 => Kind::Projectile,
            2 => Kind::Spring,
            _ => Kind::Inert,
        }
    }
}

#[derive(Clone, Copy)]
struct SlotParams {
    mass: f64,
    drag_k: f64,
    spring_k: f64,
    damping: f64,
    rest_x: f64,
}

pub struct Analytic {
    n: usize,
    kinds: Vec<Kind>,
    params: Vec<SlotParams>,
    initial_pos: Vec<f64>,
    current: Vec<f64>,
    previous: Vec<f64>,
    frozen: Vec<u8>,
    newly: Vec<u32>,
    gravity: [f64; 3],
    rk4: bool,
    step_index: f64,
    rng_state: u32,
}

fn hypot3(x: f64, y: f64, z: f64) -> f64 {
    // Exact V8 Math.hypot semantics: Infinity wins over NaN, normalization by
    // max abs value, Kahan-compensated sum of normalized squares. Bit-exact
    // with the TS reference so snapshot bytes stay identical.
    if x.is_infinite() || y.is_infinite() || z.is_infinite() {
        return f64::INFINITY;
    }
    if x.is_nan() || y.is_nan() || z.is_nan() {
        return f64::NAN;
    }
    let max = x.abs().max(y.abs()).max(z.abs());
    if max == 0.0 {
        return 0.0;
    }
    let mut sum = 0.0_f64;
    let mut compensation = 0.0_f64;
    for value in [x, y, z] {
        let n = value / max;
        let summand = n * n - compensation;
        let preliminary = sum + summand;
        compensation = (preliminary - sum) - summand;
        sum = preliminary;
    }
    sum.sqrt() * max
}

impl Analytic {
    fn step_projectile(&mut self, index: usize, dt: f64) {
        let base = index * STATE_STRIDE;
        let slot = self.params[index];
        let n = &mut self.current;
        let x = n[base];
        let y = n[base + 1];
        let z = n[base + 2];
        let vx = n[base + 7];
        let vy = n[base + 8];
        let vz = n[base + 9];
        let drag = if slot.mass > 0.0 { slot.drag_k / slot.mass } else { 0.0 };
        let gx = self.gravity[0];
        let gy = self.gravity[1];
        let gz = self.gravity[2];
        let s1 = hypot3(vx, vy, vz);
        let a1x = gx - drag * s1 * vx;
        let a1y = gy - drag * s1 * vy;
        let a1z = gz - drag * s1 * vz;
        let half = dt * 0.5;
        let v2x = vx + a1x * half;
        let v2y = vy + a1y * half;
        let v2z = vz + a1z * half;
        let s2 = hypot3(v2x, v2y, v2z);
        let a2x = gx - drag * s2 * v2x;
        let a2y = gy - drag * s2 * v2y;
        let a2z = gz - drag * s2 * v2z;
        let v3x = vx + a2x * half;
        let v3y = vy + a2y * half;
        let v3z = vz + a2z * half;
        let s3 = hypot3(v3x, v3y, v3z);
        let a3x = gx - drag * s3 * v3x;
        let a3y = gy - drag * s3 * v3y;
        let a3z = gz - drag * s3 * v3z;
        let v4x = vx + a3x * dt;
        let v4y = vy + a3y * dt;
        let v4z = vz + a3z * dt;
        let s4 = hypot3(v4x, v4y, v4z);
        let a4x = gx - drag * s4 * v4x;
        let a4y = gy - drag * s4 * v4y;
        let a4z = gz - drag * s4 * v4z;
        let sixth = dt / 6.0;
        n[base] = x + sixth * (vx + 2.0 * v2x + 2.0 * v3x + v4x);
        n[base + 1] = y + sixth * (vy + 2.0 * v2y + 2.0 * v3y + v4y);
        n[base + 2] = z + sixth * (vz + 2.0 * v2z + 2.0 * v3z + v4z);
        n[base + 7] = vx + sixth * (a1x + 2.0 * a2x + 2.0 * a3x + a4x);
        n[base + 8] = vy + sixth * (a1y + 2.0 * a2y + 2.0 * a3y + a4y);
        n[base + 9] = vz + sixth * (a1z + 2.0 * a2z + 2.0 * a3z + a4z);
    }

    fn step_spring(&mut self, index: usize, dt: f64) {
        let base = index * STATE_STRIDE;
        let slot = self.params[index];
        let x = self.current[base];
        let v = self.current[base + 7];
        let m = if slot.mass > 0.0 { slot.mass } else { 1.0 };
        let accel = |px: f64, pv: f64| -> f64 {
            -(slot.spring_k / m) * (px - slot.rest_x) - (slot.damping / m) * pv
        };
        if self.rk4 {
            let a1 = accel(x, v);
            let v2 = v + a1 * dt * 0.5;
            let x2 = x + v * dt * 0.5;
            let a2 = accel(x2, v2);
            let v3 = v + a2 * dt * 0.5;
            let x3 = x + v2 * dt * 0.5;
            let a3 = accel(x3, v3);
            let v4 = v + a3 * dt;
            let x4 = x + v3 * dt;
            let a4 = accel(x4, v4);
            self.current[base] = x + (dt / 6.0) * (v + 2.0 * v2 + 2.0 * v3 + v4);
            self.current[base + 7] = v + (dt / 6.0) * (a1 + 2.0 * a2 + 2.0 * a3 + a4);
        } else {
            let next_v = v + accel(x, v) * dt;
            let next_x = x + next_v * dt;
            self.current[base] = next_x;
            self.current[base + 7] = next_v;
        }
    }
}

/// Create an empty analytic solver handle. Returns null on failure.
#[no_mangle]
pub extern "C" fn physia_analytic_new() -> *mut Analytic {
    let solver = Analytic {
        n: 0,
        kinds: Vec::new(),
        params: Vec::new(),
        initial_pos: Vec::new(),
        current: Vec::new(),
        previous: Vec::new(),
        frozen: Vec::new(),
        newly: Vec::new(),
        gravity: [0.0, -9.81, 0.0],
        rk4: false,
        step_index: 0.0,
        rng_state: 1,
    };
    Box::into_raw(Box::new(solver))
}

#[no_mangle]
pub extern "C" fn physia_analytic_free(handle: *mut Analytic) {
    if !handle.is_null() {
        unsafe { drop(Box::from_raw(handle)) };
    }
}

/// Populate a solver handle. Returns 0 on success, non-zero on invalid input.
///
/// Memory layouts (little-endian f64/u8):
/// - kinds_ptr: n bytes (0 inert, 1 projectile, 2 spring)
/// - params_ptr: n * 5 f64 (mass, dragK, springK, damping, restX)
/// - positions_ptr: n * 3 f64
/// - velocities_ptr: n * 3 f64
/// - gravity_ptr: 3 f64
#[no_mangle]
pub extern "C" fn physia_analytic_init(
    handle: *mut Analytic,
    n: usize,
    kinds_ptr: *const u8,
    params_ptr: *const f64,
    positions_ptr: *const f64,
    velocities_ptr: *const f64,
    gravity_ptr: *const f64,
    rk4: u32,
    seed: u32,
) -> u32 {
    if handle.is_null() {
        return 1;
    }
    if n > 0 && (kinds_ptr.is_null() || params_ptr.is_null() || positions_ptr.is_null() || velocities_ptr.is_null()) {
        return 2;
    }
    if n > 4_000_000 {
        return 3;
    }
    let solver = unsafe { &mut *handle };
    solver.n = n;
    solver.kinds.clear();
    solver.params.clear();
    solver.initial_pos.clear();
    solver.frozen.clear();
    solver.newly.clear();
    solver.kinds.reserve(n);
    solver.params.reserve(n);
    solver.initial_pos.reserve(n * 3);
    solver.current = vec![0.0; n * STATE_STRIDE];
    solver.previous = vec![0.0; n * STATE_STRIDE];
    solver.frozen = vec![0; n];
    if n > 0 {
        let kinds = unsafe { slice::from_raw_parts(kinds_ptr, n) };
        let params = unsafe { slice::from_raw_parts(params_ptr, n * PARAM_STRIDE) };
        let positions = unsafe { slice::from_raw_parts(positions_ptr, n * 3) };
        let velocities = unsafe { slice::from_raw_parts(velocities_ptr, n * 3) };
        for i in 0..n {
            solver.kinds.push(Kind::from_u8(kinds[i]));
            let p = i * PARAM_STRIDE;
            solver.params.push(SlotParams {
                mass: params[p],
                drag_k: params[p + 1],
                spring_k: params[p + 2],
                damping: params[p + 3],
                rest_x: params[p + 4],
            });
            let base = i * STATE_STRIDE;
            for axis in 0..3 {
                let position = positions[i * 3 + axis];
                solver.initial_pos.push(position);
                solver.current[base + axis] = position;
                solver.current[base + 7 + axis] = velocities[i * 3 + axis];
            }
            solver.current[base + 3] = 0.0;
            solver.current[base + 4] = 0.0;
            solver.current[base + 5] = 0.0;
            solver.current[base + 6] = 1.0;
        }
    }
    solver.previous.copy_from_slice(&solver.current);
    if !gravity_ptr.is_null() {
        let gravity = unsafe { slice::from_raw_parts(gravity_ptr, 3) };
        solver.gravity = [gravity[0], gravity[1], gravity[2]];
    } else {
        solver.gravity = [0.0, -9.81, 0.0];
    }
    solver.rk4 = rk4 != 0;
    solver.step_index = 0.0;
    solver.rng_state = seed;
    0
}

/// Update slot kinds/params/gravity/integrator keeping current state (same order).
#[no_mangle]
pub extern "C" fn physia_analytic_set_params(
    handle: *mut Analytic,
    n: usize,
    kinds_ptr: *const u8,
    params_ptr: *const f64,
    gravity_ptr: *const f64,
    rk4: u32,
) -> u32 {
    if handle.is_null() {
        return 1;
    }
    let solver = unsafe { &mut *handle };
    if n != solver.n {
        return 2;
    }
    if n > 0 {
        if kinds_ptr.is_null() || params_ptr.is_null() {
            return 3;
        }
        let kinds = unsafe { slice::from_raw_parts(kinds_ptr, n) };
        let params = unsafe { slice::from_raw_parts(params_ptr, n * PARAM_STRIDE) };
        for i in 0..n {
            solver.kinds[i] = Kind::from_u8(kinds[i]);
            let p = i * PARAM_STRIDE;
            solver.params[i] = SlotParams {
                mass: params[p],
                drag_k: params[p + 1],
                spring_k: params[p + 2],
                damping: params[p + 3],
                rest_x: params[p + 4],
            };
        }
    }
    if !gravity_ptr.is_null() {
        let gravity = unsafe { slice::from_raw_parts(gravity_ptr, 3) };
        solver.gravity = [gravity[0], gravity[1], gravity[2]];
    }
    solver.rk4 = rk4 != 0;
    0
}

/// Set clock/rng snapshot metadata (used after remapping slots on document update).
#[no_mangle]
pub extern "C" fn physia_analytic_set_clock(handle: *mut Analytic, step_index: f64, rng_state: u32) {
    if !handle.is_null() {
        let solver = unsafe { &mut *handle };
        solver.step_index = step_index;
        solver.rng_state = rng_state;
    }
}

/// Advance one fixed step. Returns the number of entities newly flagged non-finite.
#[no_mangle]
pub extern "C" fn physia_analytic_step(handle: *mut Analytic, dt: f64) -> u32 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &mut *handle };
    if dt <= 0.0 {
        return 0;
    }
    solver.newly.clear();
    solver.previous.copy_from_slice(&solver.current);
    for i in 0..solver.n {
        let kind = solver.kinds[i];
        if kind == Kind::Inert || solver.frozen[i] != 0 {
            continue;
        }
        match kind {
            Kind::Projectile => solver.step_projectile(i, dt),
            Kind::Spring => solver.step_spring(i, dt),
            Kind::Inert => {}
        }
        let base = i * STATE_STRIDE;
        let mut non_finite = false;
        for k in 0..STATE_STRIDE {
            if !solver.current[base + k].is_finite() {
                non_finite = true;
                break;
            }
        }
        if non_finite {
            solver.frozen[i] = 1;
            solver.newly.push(i as u32);
            for axis in 0..3 {
                solver.current[base + axis] = solver.initial_pos[i * 3 + axis];
                solver.current[base + 7 + axis] = 0.0;
            }
        }
    }
    solver.step_index += 1.0;
    solver.newly.len() as u32
}

#[no_mangle]
pub extern "C" fn physia_analytic_nonfinite_at(handle: *const Analytic, index: u32) -> i32 {
    if handle.is_null() {
        return -1;
    }
    let solver = unsafe { &*handle };
    match solver.newly.get(index as usize) {
        Some(value) => *value as i32,
        None => -1,
    }
}

#[no_mangle]
pub extern "C" fn physia_analytic_set_frozen(handle: *mut Analytic, index: u32, frozen: u32) {
    if !handle.is_null() {
        let solver = unsafe { &mut *handle };
        if let Some(slot) = solver.frozen.get_mut(index as usize) {
            *slot = if frozen != 0 { 1 } else { 0 };
        }
    }
}

#[no_mangle]
pub extern "C" fn physia_analytic_is_frozen(handle: *const Analytic, index: u32) -> u32 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    solver.frozen.get(index as usize).copied().unwrap_or(0) as u32
}

#[no_mangle]
pub extern "C" fn physia_analytic_read_state(handle: *const Analytic, out_ptr: *mut f64) -> u32 {
    if handle.is_null() || out_ptr.is_null() {
        return 1;
    }
    let solver = unsafe { &*handle };
    let len = solver.current.len();
    if len > 0 {
        unsafe { std::ptr::copy_nonoverlapping(solver.current.as_ptr(), out_ptr, len) };
    }
    0
}

#[no_mangle]
pub extern "C" fn physia_analytic_read_previous(handle: *const Analytic, out_ptr: *mut f64) -> u32 {
    if handle.is_null() || out_ptr.is_null() {
        return 1;
    }
    let solver = unsafe { &*handle };
    let len = solver.previous.len();
    if len > 0 {
        unsafe { std::ptr::copy_nonoverlapping(solver.previous.as_ptr(), out_ptr, len) };
    }
    0
}

/// Write current state into wasm memory from a JS-provided buffer (used for remap).
#[no_mangle]
pub extern "C" fn physia_analytic_write_state(handle: *mut Analytic, src_ptr: *const f64, len: usize) -> u32 {
    if handle.is_null() || src_ptr.is_null() {
        return 1;
    }
    let solver = unsafe { &mut *handle };
    if len != solver.current.len() {
        return 2;
    }
    if len > 0 {
        let values = unsafe { slice::from_raw_parts(src_ptr, len) };
        solver.current.copy_from_slice(values);
        solver.previous.copy_from_slice(values);
    }
    0
}

#[no_mangle]
pub extern "C" fn physia_analytic_step_index(handle: *const Analytic) -> f64 {
    if handle.is_null() {
        return 0.0;
    }
    unsafe { (*handle).step_index }
}

#[no_mangle]
pub extern "C" fn physia_analytic_rng_state(handle: *const Analytic) -> u32 {
    if handle.is_null() {
        return 0;
    }
    unsafe { (*handle).rng_state }
}

#[no_mangle]
pub extern "C" fn physia_analytic_hash(handle: *const Analytic) -> u64 {
    if handle.is_null() {
        return FNV_OFFSET;
    }
    let solver = unsafe { &*handle };
    hash_slice(&solver.current, solver.step_index)
}

/// Snapshot bytes: 16-byte header (f64 stepIndex LE, u32 rngState LE, 4 pad)
/// followed by current f64 state LE — identical to the v1 AnalyticSolver format.
#[no_mangle]
pub extern "C" fn physia_analytic_snapshot(
    handle: *const Analytic,
    out_ptr: *mut u8,
    capacity: usize,
) -> usize {
    if handle.is_null() || out_ptr.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    let bytes = 16 + solver.current.len() * 8;
    if capacity < bytes {
        return 0;
    }
    unsafe {
        let header = slice::from_raw_parts_mut(out_ptr, 16);
        header[..8].copy_from_slice(&solver.step_index.to_le_bytes());
        header[8..12].copy_from_slice(&solver.rng_state.to_le_bytes());
        header[12..16].fill(0);
        if !solver.current.is_empty() {
            let out_values = out_ptr.add(16) as *mut f64;
            std::ptr::copy_nonoverlapping(solver.current.as_ptr(), out_values, solver.current.len());
        }
    }
    bytes
}

#[no_mangle]
pub extern "C" fn physia_analytic_snapshot_bytes(handle: *const Analytic) -> usize {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    16 + solver.current.len() * 8
}

#[no_mangle]
pub extern "C" fn physia_analytic_restore(
    handle: *mut Analytic,
    bytes_ptr: *const u8,
    len: usize,
) -> u32 {
    if handle.is_null() || bytes_ptr.is_null() || len < 16 {
        return 0;
    }
    let solver = unsafe { &mut *handle };
    let bytes = unsafe { slice::from_raw_parts(bytes_ptr, len) };
    let step_index = f64::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7]]);
    let rng_state = u32::from_le_bytes([bytes[8], bytes[9], bytes[10], bytes[11]]);
    solver.step_index = step_index;
    solver.rng_state = rng_state;
    let saved_len = (len - 16) / 8;
    let expected_len = solver.current.len();
    if saved_len == expected_len {
        if expected_len > 0 {
            let saved_ptr = unsafe { bytes_ptr.add(16) } as *const f64;
            let saved = unsafe { slice::from_raw_parts(saved_ptr, expected_len) };
            solver.current.copy_from_slice(saved);
            solver.previous.copy_from_slice(saved);
        }
    }
    1
}

// ── Fixed-step accumulator helper ───────────────────────────────────────────

/// Compute how many fixed steps fit into `acc + frame_dt` with a max guard.
/// Writes the remaining accumulator to `out_acc` and returns step count.
#[no_mangle]
pub extern "C" fn physia_accumulate_fixed(
    acc: f64,
    frame_dt: f64,
    dt: f64,
    max_steps: u32,
    out_acc: *mut f64,
) -> u32 {
    if !(frame_dt > 0.0) || !(dt > 0.0) || !dt.is_finite() || !frame_dt.is_finite() {
        if !out_acc.is_null() {
            unsafe { *out_acc = acc };
        }
        return 0;
    }
    let total = acc + frame_dt;
    let raw_steps = (total / dt).floor();
    let steps = if raw_steps <= 0.0 {
        0
    } else if raw_steps >= f64::from(max_steps) {
        max_steps
    } else {
        raw_steps as u32
    };
    let next_acc = total - f64::from(steps) * dt;
    if !out_acc.is_null() {
        unsafe { *out_acc = next_acc };
    }
    steps
}

// ── Gravity direct N-body core (stage 24) ───────────────────────────────────

struct Gravity {
    n: usize,
    px: Vec<f64>,
    py: Vec<f64>,
    pz: Vec<f64>,
    vx: Vec<f64>,
    vy: Vec<f64>,
    vz: Vec<f64>,
    mass: Vec<f64>,
    ax: Vec<f64>,
    ay: Vec<f64>,
    az: Vec<f64>,
    fixed: Vec<u8>,
    alive: Vec<u8>,
    g: f64,
    softening: f64,
    uniform: Option<f64>,
    integrator: u32,
    step_index: u64,
    time: f64,
    accel_valid: bool,
}

impl Gravity {
    fn new(n: usize) -> Self {
        Gravity {
            n,
            px: vec![0.0; n],
            py: vec![0.0; n],
            pz: vec![0.0; n],
            vx: vec![0.0; n],
            vy: vec![0.0; n],
            vz: vec![0.0; n],
            mass: vec![0.0; n],
            ax: vec![0.0; n],
            ay: vec![0.0; n],
            az: vec![0.0; n],
            fixed: vec![0; n],
            alive: vec![0; n],
            g: 0.0,
            softening: 0.0,
            uniform: None,
            integrator: 0,
            step_index: 0,
            time: 0.0,
            accel_valid: false,
        }
    }

    fn compute_accelerations(&mut self) {
        let n = self.n;
        for v in self.ax.iter_mut() { *v = 0.0; }
        for v in self.ay.iter_mut() { *v = 0.0; }
        for v in self.az.iter_mut() { *v = 0.0; }
        let eps2 = self.softening * self.softening;
        let g = self.g;
        for i in 0..n {
            if self.alive[i] == 0 { continue; }
            let xi = self.px[i];
            let yi = self.py[i];
            let zi = self.pz[i];
            let mi = self.mass[i];
            for j in (i + 1)..n {
                if self.alive[j] == 0 { continue; }
                let dx = self.px[j] - xi;
                let dy = self.py[j] - yi;
                let dz = self.pz[j] - zi;
                let d2 = dx * dx + dy * dy + dz * dz;
                let sqrt_denom = (d2 + eps2).sqrt();
                let denom = (d2 + eps2) * sqrt_denom;
                if !(denom > 0.0) { continue; }
                let f = g / denom;
                let mj = self.mass[j];
                self.ax[i] += f * mj * dx;
                self.ay[i] += f * mj * dy;
                self.az[i] += f * mj * dz;
                self.ax[j] -= f * mi * dx;
                self.ay[j] -= f * mi * dy;
                self.az[j] -= f * mi * dz;
            }
        }
        for i in 0..n {
            if self.alive[i] == 0 || self.fixed[i] != 0 {
                self.ax[i] = 0.0;
                self.ay[i] = 0.0;
                self.az[i] = 0.0;
            } else if let Some(uniform) = self.uniform {
                self.ax[i] = 0.0;
                self.ay[i] = uniform;
                self.az[i] = 0.0;
            }
        }
        self.accel_valid = true;
    }

    fn leapfrog(&mut self, h: f64) {
        let half_h = h / 2.0;
        let n = self.n;
        for i in 0..n {
            if self.alive[i] == 0 || self.fixed[i] != 0 { continue; }
            self.vx[i] += self.ax[i] * half_h;
            self.vy[i] += self.ay[i] * half_h;
            self.vz[i] += self.az[i] * half_h;
            self.px[i] += self.vx[i] * h;
            self.py[i] += self.vy[i] * h;
            self.pz[i] += self.vz[i] * h;
        }
        self.compute_accelerations();
        for i in 0..n {
            if self.alive[i] == 0 || self.fixed[i] != 0 { continue; }
            self.vx[i] += self.ax[i] * half_h;
            self.vy[i] += self.ay[i] * half_h;
            self.vz[i] += self.az[i] * half_h;
        }
    }

    fn yoshida(&mut self, h: f64) {
        let cbrt2 = 2.0f64.cbrt();
        let w1 = 1.0 / (2.0 - cbrt2);
        let w0 = -cbrt2 / (2.0 - cbrt2);
        self.leapfrog(w1 * h);
        self.leapfrog(w0 * h);
        self.leapfrog(w1 * h);
    }

    fn step(&mut self, dt: f64) -> u32 {
        if !dt.is_finite() || !(dt > 0.0) {
            return 1;
        }
        if !self.accel_valid {
            self.compute_accelerations();
            self.accel_valid = true;
        }
        if self.integrator == 1 {
            self.yoshida(dt);
        } else {
            self.leapfrog(dt);
        }
        self.step_index += 1;
        self.time += dt;
        let n = self.n;
        for i in 0..n {
            if self.alive[i] == 0 { continue; }
            if !self.px[i].is_finite()
                || !self.py[i].is_finite()
                || !self.pz[i].is_finite()
                || !self.vx[i].is_finite()
                || !self.vy[i].is_finite()
                || !self.vz[i].is_finite()
            {
                self.accel_valid = false;
                return 2;
            }
        }
        0
    }
}

#[no_mangle]
pub extern "C" fn physia_gravity_new(n: u32) -> *mut Gravity {
    let count = n as usize;
    if count > 1_000_000 {
        return std::ptr::null_mut();
    }
    Box::into_raw(Box::new(Gravity::new(count)))
}

#[no_mangle]
pub extern "C" fn physia_gravity_free(handle: *mut Gravity) {
    if !handle.is_null() {
        unsafe {
            drop(Box::from_raw(handle));
        }
    }
}

#[no_mangle]
pub extern "C" fn physia_gravity_init(
    handle: *mut Gravity,
    px_ptr: *const f64,
    py_ptr: *const f64,
    pz_ptr: *const f64,
    vx_ptr: *const f64,
    vy_ptr: *const f64,
    vz_ptr: *const f64,
    mass_ptr: *const f64,
    fixed_ptr: *const u8,
    alive_ptr: *const u8,
    g: f64,
    softening: f64,
    uniform: f64,
    integrator: u32,
) -> u32 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &mut *handle };
    let n = solver.n;
    unsafe {
        std::ptr::copy_nonoverlapping(px_ptr, solver.px.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(py_ptr, solver.py.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(pz_ptr, solver.pz.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(vx_ptr, solver.vx.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(vy_ptr, solver.vy.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(vz_ptr, solver.vz.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(mass_ptr, solver.mass.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(fixed_ptr, solver.fixed.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(alive_ptr, solver.alive.as_mut_ptr(), n);
    }
    solver.g = if g.is_finite() { g } else { 0.0 };
    solver.softening = if softening.is_finite() && softening > 0.0 { softening } else { 0.0 };
    solver.uniform = if uniform.is_finite() { Some(uniform) } else { None };
    solver.integrator = if integrator == 1 { 1 } else { 0 };
    solver.step_index = 0;
    solver.time = 0.0;
    solver.compute_accelerations();
    solver.accel_valid = true;
    1
}

#[no_mangle]
pub extern "C" fn physia_gravity_step(handle: *mut Gravity, dt: f64) -> u32 {
    if handle.is_null() {
        return 3;
    }
    let solver = unsafe { &mut *handle };
    solver.step(dt)
}

#[no_mangle]
pub extern "C" fn physia_gravity_read_state(
    handle: *const Gravity,
    px_out: *mut f64,
    py_out: *mut f64,
    pz_out: *mut f64,
    vx_out: *mut f64,
    vy_out: *mut f64,
    vz_out: *mut f64,
) -> u32 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    let n = solver.n;
    unsafe {
        std::ptr::copy_nonoverlapping(solver.px.as_ptr(), px_out, n);
        std::ptr::copy_nonoverlapping(solver.py.as_ptr(), py_out, n);
        std::ptr::copy_nonoverlapping(solver.pz.as_ptr(), pz_out, n);
        std::ptr::copy_nonoverlapping(solver.vx.as_ptr(), vx_out, n);
        std::ptr::copy_nonoverlapping(solver.vy.as_ptr(), vy_out, n);
        std::ptr::copy_nonoverlapping(solver.vz.as_ptr(), vz_out, n);
    }
    1
}

#[no_mangle]
pub extern "C" fn physia_gravity_write_state(
    handle: *mut Gravity,
    px_in: *const f64,
    py_in: *const f64,
    pz_in: *const f64,
    vx_in: *const f64,
    vy_in: *const f64,
    vz_in: *const f64,
    step_index: f64,
    time: f64,
) -> u32 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &mut *handle };
    let n = solver.n;
    unsafe {
        std::ptr::copy_nonoverlapping(px_in, solver.px.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(py_in, solver.py.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(pz_in, solver.pz.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(vx_in, solver.vx.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(vy_in, solver.vy.as_mut_ptr(), n);
        std::ptr::copy_nonoverlapping(vz_in, solver.vz.as_mut_ptr(), n);
    }
    solver.step_index = if step_index.is_finite() && step_index >= 0.0 { step_index as u64 } else { 0 };
    solver.time = if time.is_finite() { time } else { 0.0 };
    solver.compute_accelerations();
    solver.accel_valid = true;
    1
}

#[no_mangle]
pub extern "C" fn physia_gravity_step_index(handle: *const Gravity) -> f64 {
    if handle.is_null() {
        return 0.0;
    }
    let solver = unsafe { &*handle };
    solver.step_index as f64
}

#[no_mangle]
pub extern "C" fn physia_gravity_time(handle: *const Gravity) -> f64 {
    if handle.is_null() {
        return 0.0;
    }
    let solver = unsafe { &*handle };
    solver.time
}

#[no_mangle]
pub extern "C" fn physia_gravity_alive_count(handle: *const Gravity) -> u32 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    solver.alive.iter().filter(|v| **v != 0).count() as u32
}

#[no_mangle]
pub extern "C" fn physia_gravity_read_mass(handle: *const Gravity, out_ptr: *mut f64) -> u32 {
    if handle.is_null() || out_ptr.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    unsafe {
        std::ptr::copy_nonoverlapping(solver.mass.as_ptr(), out_ptr, solver.n);
    }
    1
}

#[no_mangle]
pub extern "C" fn physia_gravity_hash(handle: *const Gravity) -> u64 {
    if handle.is_null() {
        return 0;
    }
    let solver = unsafe { &*handle };
    let mut state: u64 = 0xcbf29ce484222325;
    let mut mix = |value: f64| {
        let bits = if value.is_nan() {
            0x7ff8_0000_0000_0000u64
        } else if value == 0.0 {
            0u64
        } else {
            value.to_bits()
        };
        state ^= bits;
        state = state.wrapping_mul(0x100000001b3);
    };
    for i in 0..solver.n {
        if solver.alive[i] == 0 { continue; }
        mix(solver.px[i]);
        mix(solver.py[i]);
        mix(solver.pz[i]);
        mix(solver.vx[i]);
        mix(solver.vy[i]);
        mix(solver.vz[i]);
    }
    state
}
