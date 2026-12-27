//! Scalar 2D wave-tank grid kernel (stage 25) ported to Rust/WASM.
//! Mirrors `WaveTank.step` grid update, Mur/reflective edges, and lock-in
//! intensity accumulation with f32 storage parity.

pub struct WaveAccel {
    cap: usize,
    cur: Vec<f32>,
    prev: Vec<f32>,
    next: Vec<f32>,
    avg_re: Vec<f32>,
    avg_im: Vec<f32>,
    avg: Vec<f32>,
    mask: Vec<u8>,
    sponge: Vec<f32>,
    source: Vec<f32>,
    avg_count: u32,
}

#[no_mangle]
pub extern "C" fn physia_wave_new(n: u32) -> *mut WaveAccel {
    let grid = n as usize;
    if grid < 3 {
        return std::ptr::null_mut();
    }
    let cells = grid * grid;
    if cells > 64_000_000 {
        return std::ptr::null_mut();
    }
    Box::into_raw(Box::new(WaveAccel {
        cap: cells,
        cur: vec![0.0; cells],
        prev: vec![0.0; cells],
        next: vec![0.0; cells],
        avg_re: vec![0.0; cells],
        avg_im: vec![0.0; cells],
        avg: vec![0.0; cells],
        mask: vec![0; cells],
        sponge: vec![0.0; cells],
        source: vec![0.0; cells],
        avg_count: 0,
    }))
}

#[no_mangle]
pub extern "C" fn physia_wave_free(handle: *mut WaveAccel) {
    if !handle.is_null() {
        unsafe {
            drop(Box::from_raw(handle));
        }
    }
}

/// Copy mask/sponge static fields into the WASM handle.
#[no_mangle]
pub extern "C" fn physia_wave_init_static(
    handle: *mut WaveAccel,
    mask_ptr: *const u8,
    sponge_ptr: *const f32,
) -> u32 {
    if handle.is_null() || mask_ptr.is_null() || sponge_ptr.is_null() {
        return 1;
    }
    let accel = unsafe { &mut *handle };
    let cells = accel.cap;
    accel.mask.copy_from_slice(unsafe { std::slice::from_raw_parts(mask_ptr, cells) });
    accel.sponge.copy_from_slice(unsafe { std::slice::from_raw_parts(sponge_ptr, cells) });
    0
}

/// Copy current/previous wave fields into the WASM handle (load/restore/reset).
#[no_mangle]
pub extern "C" fn physia_wave_write_state(
    handle: *mut WaveAccel,
    cur_ptr: *const f32,
    prev_ptr: *const f32,
) -> u32 {
    if handle.is_null() || cur_ptr.is_null() || prev_ptr.is_null() {
        return 1;
    }
    let accel = unsafe { &mut *handle };
    let cells = accel.cap;
    accel.cur.copy_from_slice(unsafe { std::slice::from_raw_parts(cur_ptr, cells) });
    accel.prev.copy_from_slice(unsafe { std::slice::from_raw_parts(prev_ptr, cells) });
    for v in accel.next.iter_mut() {
        *v = 0.0;
    }
    // NOTE: do not reset avg_count here. `WaveTank.step` calls write_state at the
    // start of every outer step to sync the TS-held fields; resetting the
    // lock-in counter there prevented the demodulated average from ever
    // publishing during real-time stepping. Reset lives in wave_reset_avg/new.
    0
}

/// Read current/prev/avg fields back into caller buffers.
#[no_mangle]
pub extern "C" fn physia_wave_read_state(
    handle: *const WaveAccel,
    cur_ptr: *mut f32,
    prev_ptr: *mut f32,
    avg_ptr: *mut f32,
) -> u32 {
    if handle.is_null() || cur_ptr.is_null() || prev_ptr.is_null() || avg_ptr.is_null() {
        return 1;
    }
    let accel = unsafe { &*handle };
    let cells = accel.cap;
    unsafe {
        std::ptr::copy_nonoverlapping(accel.cur.as_ptr(), cur_ptr, cells);
        std::ptr::copy_nonoverlapping(accel.prev.as_ptr(), prev_ptr, cells);
        std::ptr::copy_nonoverlapping(accel.avg.as_ptr(), avg_ptr, cells);
    }
    0
}

/// Parameters layout (f64, length 13):
/// 0 dt, 1 coeff=c2dt2/cell^2, 2 damp, 3 spongeK, 4 mur, 5 cosPhase,
/// 6 sinPhase, 7 demodSteps, 8 incoherent (0/1), 9 alpha, 10 reflective (0/1),
/// 11 demodActive (0/1), 12 unused.
#[no_mangle]
pub extern "C" fn physia_wave_step(
    handle: *mut WaveAccel,
    grid: u32,
    params_ptr: *const f64,
    source_ptr: *const f32,
) -> u32 {
    if handle.is_null() || params_ptr.is_null() || source_ptr.is_null() {
        return 1;
    }
    let n = grid as usize;
    let accel = unsafe { &mut *handle };
    if n * n != accel.cap {
        return 2;
    }
    let params = unsafe { std::slice::from_raw_parts(params_ptr, 13) };
    let dt = params[0];
    let coeff = params[1];
    let damp = params[2];
    let sponge_k = params[3];
    let mur = params[4];
    let cph = params[5];
    let sph = params[6];
    let demod_steps = params[7];
    let incoherent = params[8] != 0.0;
    let alpha = params[9];
    let reflective = params[10] != 0.0;
    let demod_active = params[11] != 0.0;
    let src = unsafe { std::slice::from_raw_parts(source_ptr, n * n) };
    accel.source.copy_from_slice(src);
    let mut non_finite = 0u32;
    {
        let u = &accel.cur;
        let up = &accel.prev;
        let un = &mut accel.next;
        let mask = &accel.mask;
        let sponge = &accel.sponge;
        let source = &accel.source;
        for iz in 1..(n - 1) {
            let row = iz * n;
            for ix in 1..(n - 1) {
                let idx = row + ix;
                if mask[idx] != 0 {
                    un[idx] = 0.0;
                    continue;
                }
                let e = u[idx] as f64;
                let ep = up[idx] as f64;
                let lap = u[idx - 1] as f64 + u[idx + 1] as f64 + u[idx - n] as f64
                    + u[idx + n] as f64
                    - 4.0 * e;
                let mut next = 2.0 * e - ep + coeff * lap - damp * (e - ep);
                let sp = sponge[idx] as f64;
                if sp > 0.0 {
                    next -= sponge_k * sp * (e - ep);
                }
                next += source[idx] as f64 * dt * dt * 24.0;
                if !next.is_finite() {
                    non_finite = 1;
                    next = 0.0;
                }
                un[idx] = next as f32;
            }
        }
        // edges: reflective Neumann walls or first-order Mur absorbing boundary
        for ix in 0..n {
            if reflective {
                un[ix] = u[n + ix];
                un[(n - 1) * n + ix] = u[(n - 2) * n + ix];
            } else {
                un[ix] = ((u[n + ix] as f64) + mur * ((un[n + ix] as f64) - (up[ix] as f64))) as f32;
                un[(n - 1) * n + ix] = ((u[(n - 2) * n + ix] as f64)
                    + mur * ((un[(n - 2) * n + ix] as f64) - (up[(n - 1) * n + ix] as f64)))
                    as f32;
            }
        }
        for iz in 0..n {
            if reflective {
                un[iz * n] = u[iz * n + 1];
                un[iz * n + n - 1] = u[iz * n + n - 2];
            } else {
                un[iz * n] = ((u[iz * n + 1] as f64)
                    + mur * ((un[iz * n + 1] as f64) - (up[iz * n] as f64)))
                    as f32;
                un[iz * n + n - 1] = ((u[iz * n + n - 2] as f64)
                    + mur * ((un[iz * n + n - 2] as f64) - (up[iz * n + n - 1] as f64)))
                    as f32;
            }
        }
    }
    std::mem::swap(&mut accel.prev, &mut accel.cur);
    std::mem::swap(&mut accel.cur, &mut accel.next);
    // lock-in / leaky intensity average over the new current field
    if demod_active && !incoherent {
        let re = &mut accel.avg_re;
        let im = &mut accel.avg_im;
        let cur = &accel.cur;
        let cells = accel.cap;
        for i in 0..cells {
            let v = cur[i] as f64;
            re[i] = (re[i] as f64 + v * cph) as f32;
            im[i] = (im[i] as f64 + v * sph) as f32;
        }
        accel.avg_count += 1;
        if (accel.avg_count as f64) >= demod_steps {
            let norm = 1.0 / (accel.avg_count.max(1) as f64);
            let avg = &mut accel.avg;
            for i in 0..cells {
                let rv = re[i] as f64 * norm;
                let iv = im[i] as f64 * norm;
                avg[i] = (rv * rv + iv * iv) as f32;
                re[i] = 0.0;
                im[i] = 0.0;
            }
            accel.avg_count = 0;
        }
    } else {
        let avg = &mut accel.avg;
        let cur = &accel.cur;
        let cells = accel.cap;
        for i in 0..cells {
            let v = cur[i] as f64;
            let a = avg[i] as f64;
            avg[i] = (a + (v * v - a) * alpha) as f32;
        }
    }
    non_finite
}

#[no_mangle]
pub extern "C" fn physia_wave_reset_avg(handle: *mut WaveAccel) {
    if handle.is_null() {
        return;
    }
    let accel = unsafe { &mut *handle };
    for v in accel.avg.iter_mut() {
        *v = 0.0;
    }
    for v in accel.avg_re.iter_mut() {
        *v = 0.0;
    }
    for v in accel.avg_im.iter_mut() {
        *v = 0.0;
    }
    accel.avg_count = 0;
}
