//! WCSPH fluids hot loop (density, pressure, pair forces, XSPH) ported to
//! Rust/WASM for stage 24. Mirrors the TS `SphSystem` operations in the same
//! IEEE-754 f64 order with f32 storage parity so TS and WASM agree step-for-step.

const SPH_PARAM_COUNT: usize = 20;

pub struct SphAccel {
    cap: usize,
    max_bodies: usize,
    cell_head: Vec<i32>,
    cell_next: Vec<i32>,
    corr_mxx: Vec<f32>,
    corr_mxy: Vec<f32>,
    corr_myx: Vec<f32>,
    corr_myy: Vec<f32>,
    corr_ok: Vec<u8>,
}

#[no_mangle]
pub extern "C" fn physia_sph_new(cap: u32, max_bodies: u32) -> *mut SphAccel {
    let cap_usize = cap as usize;
    let bodies_usize = max_bodies as usize;
    if cap_usize == 0 || cap_usize > 4_000_000 || bodies_usize > 100_000 {
        return std::ptr::null_mut();
    }
    Box::into_raw(Box::new(SphAccel {
        cap: cap_usize,
        max_bodies: bodies_usize,
        cell_head: Vec::new(),
        cell_next: vec![0; cap_usize],
        corr_mxx: vec![0.0; cap_usize],
        corr_mxy: vec![0.0; cap_usize],
        corr_myx: vec![0.0; cap_usize],
        corr_myy: vec![0.0; cap_usize],
        corr_ok: vec![0; cap_usize],
    }))
}

#[no_mangle]
pub extern "C" fn physia_sph_free(handle: *mut SphAccel) {
    if !handle.is_null() {
        unsafe {
            drop(Box::from_raw(handle));
        }
    }
}

fn ipow(base: f64, exp: u32) -> f64 {
    let mut result = 1.0_f64;
    let mut e = 0u32;
    while e < exp {
        result *= base;
        e += 1;
    }
    result
}

/// Parameters layout (f64):
/// 0 h, 1 support, 2 kernelAlpha, 3 restDensity, 4 particleMass, 5 c0,
/// 6 gamma, 7 alpha, 8 viscosityModel (0 artificial, 1 morris), 9 viscosity,
/// 10 xsph, 11 surfaceTension, 12 gravity, 13 gridW, 14 gridH, 15 cellSize,
/// 16 originX, 17 originY, 18 minDensityRatio, 19 bodyCount.
#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn physia_sph_forces(
    handle: *mut SphAccel,
    n: u32,
    params_ptr: *const f64,
    type_ptr: *const u8,
    px_ptr: *const f32,
    py_ptr: *const f32,
    vx_ptr: *const f32,
    vy_ptr: *const f32,
    rho_ptr: *mut f32,
    pressure_ptr: *mut f32,
    ax_ptr: *mut f32,
    ay_ptr: *mut f32,
    dvx_ptr: *mut f32,
    dvy_ptr: *mut f32,
    body_of_ptr: *const i32,
    body_x_ptr: *const f64,
    body_y_ptr: *const f64,
    body_fx_ptr: *mut f64,
    body_fy_ptr: *mut f64,
    body_tq_ptr: *mut f64,
) -> u32 {
    if handle.is_null()
        || params_ptr.is_null()
        || type_ptr.is_null()
        || px_ptr.is_null()
        || py_ptr.is_null()
        || vx_ptr.is_null()
        || vy_ptr.is_null()
        || rho_ptr.is_null()
        || pressure_ptr.is_null()
        || ax_ptr.is_null()
        || ay_ptr.is_null()
        || dvx_ptr.is_null()
        || dvy_ptr.is_null()
        || body_of_ptr.is_null()
    {
        return 4;
    }
    let accel = unsafe { &mut *handle };
    let count = n as usize;
    if count > accel.cap {
        return 5;
    }
    let params = unsafe { std::slice::from_raw_parts(params_ptr, SPH_PARAM_COUNT) };
    let h = params[0];
    let support = params[1];
    let kernel_alpha = params[2];
    let rest_density = params[3];
    let particle_mass = params[4];
    let c0 = params[5];
    let gamma = params[6];
    let alpha = params[7];
    let viscosity_model = params[8];
    let viscosity = params[9];
    let xsph = params[10];
    let surface_tension = params[11];
    let gravity = params[12];
    let grid_w = params[13] as i64;
    let grid_h = params[14] as i64;
    let cell_size = params[15];
    let origin_x = params[16];
    let origin_y = params[17];
    let min_density_ratio = params[18];
    let body_count = params[19] as usize;
    if grid_w <= 0 || grid_h <= 0 || count == 0 {
        return 0;
    }
    let grid_len = (grid_w * grid_h) as usize;
    if accel.cell_head.len() < grid_len {
        accel.cell_head = vec![0; grid_len];
    }
    if body_count > 0
        && body_count <= accel.max_bodies
        && (body_x_ptr.is_null()
            || body_y_ptr.is_null()
            || body_fx_ptr.is_null()
            || body_fy_ptr.is_null()
            || body_tq_ptr.is_null())
    {
        return 6;
    }
    let types = unsafe { std::slice::from_raw_parts(type_ptr, count) };
    let px = unsafe { std::slice::from_raw_parts(px_ptr, count) };
    let py = unsafe { std::slice::from_raw_parts(py_ptr, count) };
    let vx = unsafe { std::slice::from_raw_parts(vx_ptr, count) };
    let vy = unsafe { std::slice::from_raw_parts(vy_ptr, count) };
    let rho = unsafe { std::slice::from_raw_parts_mut(rho_ptr, count) };
    let pressure = unsafe { std::slice::from_raw_parts_mut(pressure_ptr, count) };
    let ax = unsafe { std::slice::from_raw_parts_mut(ax_ptr, count) };
    let ay = unsafe { std::slice::from_raw_parts_mut(ay_ptr, count) };
    let dvx = unsafe { std::slice::from_raw_parts_mut(dvx_ptr, count) };
    let dvy = unsafe { std::slice::from_raw_parts_mut(dvy_ptr, count) };
    let body_of = unsafe { std::slice::from_raw_parts(body_of_ptr, count) };
    let body_x: &[f64] = if body_count > 0 {
        unsafe { std::slice::from_raw_parts(body_x_ptr, body_count) }
    } else {
        &[]
    };
    let body_y: &[f64] = if body_count > 0 {
        unsafe { std::slice::from_raw_parts(body_y_ptr, body_count) }
    } else {
        &[]
    };
    let body_fx: &mut [f64] = if body_count > 0 {
        unsafe { std::slice::from_raw_parts_mut(body_fx_ptr, body_count) }
    } else {
        &mut []
    };
    let body_fy: &mut [f64] = if body_count > 0 {
        unsafe { std::slice::from_raw_parts_mut(body_fy_ptr, body_count) }
    } else {
        &mut []
    };
    let body_tq: &mut [f64] = if body_count > 0 {
        unsafe { std::slice::from_raw_parts_mut(body_tq_ptr, body_count) }
    } else {
        &mut []
    };

    let cell_head = &mut accel.cell_head[..grid_len];
    let cell_next = &mut accel.cell_next[..count];
    let corr_mxx = &mut accel.corr_mxx[..count];
    let corr_mxy = &mut accel.corr_mxy[..count];
    let corr_myx = &mut accel.corr_myx[..count];
    let corr_myy = &mut accel.corr_myy[..count];
    let corr_ok = &mut accel.corr_ok[..count];

    // ── Spatial hash grid (identical insertion order to TS buildGrid) ────────
    for cell in cell_head.iter_mut() {
        *cell = -1;
    }
    {
        let inv = 1.0 / cell_size;
        for i in 0..count {
            let fcx = ((px[i] as f64 - origin_x) * inv).floor();
            let fcy = ((py[i] as f64 - origin_y) * inv).floor();
            let cx = if fcx < 0.0 {
                0
            } else if fcx > (grid_w - 1) as f64 {
                grid_w - 1
            } else {
                fcx as i64
            };
            let cy = if fcy < 0.0 {
                0
            } else if fcy > (grid_h - 1) as f64 {
                grid_h - 1
            } else {
                fcy as i64
            };
            let cell = (cy * grid_w + cx) as usize;
            cell_next[i] = cell_head[cell];
            cell_head[cell] = i as i32;
        }
    }

    let r2max = support * support;
    let inv_cell = 1.0 / cell_size;
    let mut non_finite = 0u32;

    macro_rules! neighbors {
        ($x:expr, $y:expr, |$j:ident, $dx:ident, $dy:ident, $r2:ident| $body:block) => {{
            let cx = (($x - origin_x) * inv_cell).floor() as i64;
            let cy = (($y - origin_y) * inv_cell).floor() as i64;
            let mut oy = -1i64;
            while oy <= 1 {
                let gy = cy + oy;
                if gy >= 0 && gy < grid_h {
                    let mut ox = -1i64;
                    while ox <= 1 {
                        let gx = cx + ox;
                        if gx >= 0 && gx < grid_w {
                            let mut j = cell_head[(gy * grid_w + gx) as usize];
                            while j != -1 {
                                let ju = j as usize;
                                let $dx = px[ju] as f64 - $x;
                                let $dy = py[ju] as f64 - $y;
                                let $r2 = $dx * $dx + $dy * $dy;
                                if $r2 < r2max {
                                    let $j = ju;
                                    $body
                                }
                                j = cell_next[ju];
                            }
                        }
                        ox += 1;
                    }
                }
                oy += 1;
            }
        }};
    }

    // ── Density & pressure (Tait EOS) ────────────────────────────────────────
    let eos_b = (rest_density * c0 * c0) / gamma;
    let gamma_u32 = gamma as u32;
    for i in 0..count {
        if types[i] != 0 {
            rho[i] = rest_density as f32;
            pressure[i] = 0.0;
            continue;
        }
        let xi = px[i] as f64;
        let yi = py[i] as f64;
        let mut dens = 0.0_f64;
        neighbors!(xi, yi, |_j, _dx, _dy, r2| {
            let r = r2.sqrt();
            let q = r / h;
            if q < 2.0 {
                let t = 1.0 - q / 2.0;
                let w = kernel_alpha * t * t * t * t * (2.0 * q + 1.0);
                dens += particle_mass * w;
            }
        });
        if !(dens > 0.0) || !dens.is_finite() {
            dens = rest_density * min_density_ratio;
            non_finite |= 1;
        }
        rho[i] = dens as f32;
        let ratio = dens / rest_density;
        let mut p = eos_b * (ipow(ratio, gamma_u32) - 1.0);
        if !p.is_finite() {
            p = 0.0;
            non_finite |= 2;
        }
        pressure[i] = if p > 0.0 { p as f32 } else { 0.0 };
    }

    // Boundary / body ghost pressure extrapolation.
    for i in 0..count {
        if types[i] == 0 {
            continue;
        }
        let xi = px[i] as f64;
        let yi = py[i] as f64;
        let mut sum_w = 0.0_f64;
        let mut sum_pw = 0.0_f64;
        let mut sum_rhow = 0.0_f64;
        neighbors!(xi, yi, |j, _dx, _dy, r2| {
            if types[j] == 0 {
                let r = r2.sqrt();
                let q = r / h;
                if q < 2.0 {
                    let t = 1.0 - q / 2.0;
                    let w = kernel_alpha * t * t * t * t * (2.0 * q + 1.0);
                    sum_w += w;
                    sum_pw += w * pressure[j] as f64;
                    sum_rhow += w * rho[j] as f64;
                }
            }
        });
        if sum_w > 0.0 {
            pressure[i] = (sum_pw / sum_w) as f32;
            rho[i] = (sum_rhow / sum_w) as f32;
        } else {
            pressure[i] = 0.0;
            rho[i] = rest_density as f32;
        }
    }

    // ── Forces ───────────────────────────────────────────────────────────────
    for i in 0..count {
        ax[i] = 0.0;
        ay[i] = if types[i] == 0 { -gravity as f32 } else { 0.0 };
        dvx[i] = 0.0;
        dvy[i] = 0.0;
    }
    for b in 0..body_count {
        body_fx[b] = 0.0;
        body_fy[b] = 0.0;
        body_tq[b] = 0.0;
    }
    let grad_coeff_base = (-5.0 * kernel_alpha) / (h * h);
    let h2 = h * h;
    for k in 0..count {
        corr_ok[k] = 0;
    }

    for i in 0..count {
        if types[i] != 0 {
            continue;
        }
        let xi = px[i] as f64;
        let yi = py[i] as f64;
        let mut mxx = 0.0_f64;
        let mut mxy = 0.0_f64;
        let mut myx = 0.0_f64;
        let mut myy = 0.0_f64;
        neighbors!(xi, yi, |j, dxj, dyj, r2| {
            if r2 >= 1e-12 {
                let r = r2.sqrt();
                let q = r / h;
                if q < 2.0 {
                    let t = 1.0 - q / 2.0;
                    let gcoeff = grad_coeff_base * t * t * t;
                    let gx = -gcoeff * dxj;
                    let gy = -gcoeff * dyj;
                    let rhoj = rho[j] as f64;
                    let floor_rho = rest_density * 0.2;
                    let vol = particle_mass / if rhoj > floor_rho { rhoj } else { floor_rho };
                    mxx += vol * dxj * gx;
                    mxy += vol * dxj * gy;
                    myx += vol * dyj * gx;
                    myy += vol * dyj * gy;
                }
            }
        });
        let det = mxx * myy - mxy * myx;
        if det > 0.35 && mxy.abs() < 0.2 && myx.abs() < 0.2 {
            corr_mxx[i] = (myy / det) as f32;
            corr_mxy[i] = (-myx / det) as f32;
            corr_myx[i] = (-mxy / det) as f32;
            corr_myy[i] = (mxx / det) as f32;
            corr_ok[i] = 1;
        } else {
            corr_mxx[i] = 1.0;
            corr_mxy[i] = 0.0;
            corr_myx[i] = 0.0;
            corr_myy[i] = 1.0;
            corr_ok[i] = 0;
        }
    }

    for i in 0..count {
        let type_i = types[i];
        if type_i == 1 {
            continue;
        }
        let xi = px[i] as f64;
        let yi = py[i] as f64;
        let vxi = vx[i] as f64;
        let vyi = vy[i] as f64;
        let rhoi = rho[i] as f64;
        let pi = pressure[i] as f64;
        let pinv = 1.0 / (rhoi * rhoi);
        let mut axi = 0.0_f64;
        let mut ayi = 0.0_f64;
        let corr_i_ok = corr_ok[i] == 1;
        let cmxx = corr_mxx[i] as f64;
        let cmxy = corr_mxy[i] as f64;
        let cmyx = corr_myx[i] as f64;
        let cmyy = corr_myy[i] as f64;
        neighbors!(xi, yi, |j, dxj, dyj, r2| {
            if r2 >= 1e-12 {
                let r = r2.sqrt();
                let q = r / h;
                if q < 2.0 {
                    let t = 1.0 - q / 2.0;
                    let t3 = t * t * t;
                    let coeff = grad_coeff_base * t3;
                    let mut gx = -coeff * dxj;
                    let mut gy = -coeff * dyj;
                    if corr_i_ok {
                        let gx_old = gx;
                        let gy_old = gy;
                        let cx = cmxx * gx_old + cmxy * gy_old;
                        let cy = cmyx * gx_old + cmyy * gy_old;
                        gx = 0.5 * (cx + gx_old);
                        gy = 0.5 * (cy + gy_old);
                    }
                    let rhoj = rho[j] as f64;
                    let pj = pressure[j] as f64;
                    let p_term = -(pi * pinv + pj / (rhoj * rhoj));
                    let mut fxi = particle_mass * p_term * gx;
                    let mut fyi = particle_mass * p_term * gy;
                    let rvx = vxi - vx[j] as f64;
                    let rvy = vyi - vy[j] as f64;
                    let approach_rate = rvx * dxj + rvy * dyj;
                    let type_j = types[j];
                    if approach_rate > 0.0 && viscosity_model == 0.0 {
                        let rhobar = 0.5 * (rhoi + rhoj);
                        let mu = (-h * approach_rate) / (r2 + 0.01 * h2);
                        let pi_visc = (-alpha * c0 * mu) / rhobar;
                        fxi += -particle_mass * pi_visc * gx;
                        fyi += -particle_mass * pi_visc * gy;
                    }
                    if viscosity_model == 1.0 {
                        let mu_visc = viscosity;
                        let rho_prod = rhoi * rhoj;
                        let lap = -approach_rate / (r2 + 0.01 * h2);
                        let coeff_v = particle_mass * ((2.0 * mu_visc) / rho_prod) * lap;
                        fxi += coeff_v * gx;
                        fyi += coeff_v * gy;
                    }
                    if surface_tension > 0.0 && type_i == 0 && type_j == 0 {
                        let coh = ((surface_tension * 2.0) / (h * h)) * (1.0 - r / support);
                        fxi += coh * dxj;
                        fyi += coh * dyj;
                    }
                    axi += fxi;
                    ayi += fyi;
                    if type_j == 2 {
                        let bv = body_of[j];
                        if bv > 0 {
                            let b = (bv - 1) as usize;
                            let force_fx = -fxi * particle_mass;
                            let force_fy = -fyi * particle_mass;
                            body_fx[b] += force_fx;
                            body_fy[b] += force_fy;
                            let rx = px[j] as f64 - body_x[b];
                            let ry = py[j] as f64 - body_y[b];
                            body_tq[b] += rx * force_fy - ry * force_fx;
                        }
                    }
                }
            }
        });
        if type_i == 0 {
            ax[i] = (ax[i] as f64 + axi) as f32;
            ay[i] = (ay[i] as f64 + ayi) as f32;
        }
    }

    // XSPH velocity smoothing accumulation.
    if xsph > 0.0 {
        for i in 0..count {
            if types[i] != 0 {
                continue;
            }
            let mut sx = 0.0_f64;
            let mut sy = 0.0_f64;
            let xi = px[i] as f64;
            let yi = py[i] as f64;
            neighbors!(xi, yi, |j, _dxj, _dyj, r2| {
                if j != i {
                    let r = r2.sqrt();
                    let q = r / h;
                    if q < 2.0 {
                        let t = 1.0 - q / 2.0;
                        let w = kernel_alpha * t * t * t * t * (2.0 * q + 1.0);
                        let rho_avg = 0.5 * (rho[i] as f64 + rho[j] as f64);
                        if rho_avg > 0.0 {
                            let mass_ratio = particle_mass / rho_avg;
                            sx += (vx[j] as f64 - vx[i] as f64) * mass_ratio * w;
                            sy += (vy[j] as f64 - vy[i] as f64) * mass_ratio * w;
                        }
                    }
                }
            });
            dvx[i] = sx as f32;
            dvy[i] = sy as f32;
        }
    }

    non_finite
}
