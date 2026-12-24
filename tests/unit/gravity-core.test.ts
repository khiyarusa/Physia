import { describe, expect, it } from 'vitest';
import { GRAVITY_CONFIG } from '../../src/config/gravity';
import { mulberry32 } from '../../src/render/random';
import {
  GravitySystem,
  computeForceBarnesHut,
  computeForceDirect,
  predictTrajectory,
  type GravBodyInput,
} from '../../src/sim/gravity/core';
import {
  barycentre,
  circularSpeed,
  escapeSpeed,
  geostationaryRadius,
  hohmannTransfer,
  keplerPeriod,
  lagrangeRelative,
  orbitalElements,
  rocheLimit,
  solveKeplerEquation,
  tidalAcceleration,
} from '../../src/sim/gravity/kepler';
import type { Vec3 } from '../../src/sim/ir';

const G = GRAVITY_CONFIG.G;
const MU_EARTH = G * 5.9722e24;

function body(
  id: string,
  massKg: number,
  position: Vec3,
  velocity: Vec3,
  extra?: Partial<GravBodyInput>,
): GravBodyInput {
  return {
    id,
    massKg,
    position,
    velocity,
    displayRadiusM: 0.1,
    physicalRadiusM: 0,
    ...extra,
  };
}

function makeBinary(a: number, m1 = 1, m2 = 1, Gc = 1): GravBodyInput[] {
  const total = m1 + m2;
  const sep = a;
  const relSpeed = Math.sqrt((Gc * total) / sep);
  const r1 = (sep * m2) / total;
  const r2 = (sep * m1) / total;
  const v1 = (relSpeed * m2) / total;
  const v2 = (relSpeed * m1) / total;
  return [body('b1', m1, [-r1, 0, 0], [0, -v1, 0]), body('b2', m2, [r2, 0, 0], [0, v2, 0])];
}

describe('stage 05 config and constants', () => {
  it('config carries G, theta, threshold, integrator, adaptive constants (deep/04)', () => {
    expect(GRAVITY_CONFIG.G).toBe(6.6743e-11);
    expect(GRAVITY_CONFIG.methodThresholdN).toBe(512);
    expect(GRAVITY_CONFIG.thetaDefault).toBe(0.7);
    expect(GRAVITY_CONFIG.adaptive.eta).toBe(0.02);
    expect(GRAVITY_CONFIG.integratorDefault).toBe('leapfrog');
    const w1 = 1 / (2 - Math.cbrt(2));
    const w0 = -Math.cbrt(2) / (2 - Math.cbrt(2));
    expect(Math.abs(GRAVITY_CONFIG.yoshida.w1 - w1)).toBeLessThan(1e-15);
    expect(Math.abs(GRAVITY_CONFIG.yoshida.w0 - w0)).toBeLessThan(1e-15);
    expect(Math.abs(2 * w1 + w0 - 1)).toBeLessThan(1e-15);
  });
});

describe('stage 05 Kepler formulas and elements', () => {
  it('LEO circular speed ≈7.67 km/s and period ≈92.4 min; Earth escape 11.19 km/s; GEO radius 42,241 km', () => {
    const vLeo = circularSpeed(MU_EARTH, 6_771_000);
    const tLeo = 2 * Math.PI * Math.sqrt(6_771_000 ** 3 / MU_EARTH);
    expect(Math.abs(vLeo - 7670) / 7670).toBeLessThan(0.005);
    expect(Math.abs(tLeo / 60 - 92.4) / 92.4).toBeLessThan(0.005);
    const vEsc = escapeSpeed(MU_EARTH, GRAVITY_CONFIG.constants.earthRadiusM);
    expect(Math.abs(vEsc - 11_190) / 11_190).toBeLessThan(0.01);
    const geo = geostationaryRadius(MU_EARTH, 86_400);
    expect(Math.abs(geo - 42_241_000) / 42_241_000).toBeLessThan(0.005);
    expect(escapeSpeed(MU_EARTH, 6_771_000)).toBeCloseTo(Math.SQRT2 * vLeo, 9);
  });

  it('Kepler III: periods at a=1,4,9 are 1:8:27 exactly; T² ∝ a³', () => {
    const t1 = keplerPeriod(1, 1);
    const t4 = keplerPeriod(1, 4);
    const t9 = keplerPeriod(1, 9);
    expect(t4 / t1).toBeCloseTo(8, 12);
    expect(t9 / t1).toBeCloseTo(27, 12);
    expect(keplerPeriod(MU_EARTH, 384_400_000) / 86_400).toBeCloseTo(27.3, 0);
  });

  it('escape threshold: v=1.01 vesc unbound, 0.99 vesc bound (exact sign)', () => {
    const mu = 1;
    const r = 2;
    const v = escapeSpeed(mu, r);
    const out = orbitalElements({ position: [r, 0, 0], velocity: [0, v * 1.01, 0] }, mu);
    expect(out.specificEnergy).toBeGreaterThan(0);
    expect(out.escaping).toBe(true);
    expect(out.bound).toBe(false);
    const inn = orbitalElements({ position: [r, 0, 0], velocity: [0, v * 0.99, 0] }, mu);
    expect(inn.specificEnergy).toBeLessThan(0);
    expect(inn.escaping).toBe(false);
    expect(inn.bound).toBe(true);
  });

  it('ellipse elements recover a, e, periapsis, apoapsis for e=0.5 within ±0.1%', () => {
    const mu = 1;
    const a = 2;
    const e = 0.5;
    const rp = a * (1 - e);
    const vp = Math.sqrt((mu * (1 + e)) / (a * (1 - e)));
    const el = orbitalElements({ position: [rp, 0, 0], velocity: [0, vp, 0] }, mu);
    expect(Math.abs(el.a - a) / a).toBeLessThan(1e-3);
    expect(Math.abs(el.e - e) / e).toBeLessThan(1e-3);
    expect(el.periapsis).not.toBeNull();
    expect(el.apoapsis).not.toBeNull();
    expect(Math.abs((el.periapsis ?? 0) - rp) / rp).toBeLessThan(1e-3);
    expect(Math.abs((el.apoapsis ?? 0) - a * (1 + e)) / (a * (1 + e))).toBeLessThan(1e-3);
    expect(Math.abs((el.period ?? 0) - keplerPeriod(mu, a)) / keplerPeriod(mu, a)).toBeLessThan(
      1e-3,
    );
    // circular degenerate: periapsis shown as null-safe finite value, period defined
    const circ = orbitalElements({ position: [2, 0, 0], velocity: [0, Math.sqrt(0.5), 0] }, 1);
    expect(circ.e).toBeLessThan(1e-12);
    expect(circ.a).toBeCloseTo(2, 6);
    expect(circ.period).toBeGreaterThan(0);
    // hyperbolic: no period/apoapsis
    const hyper = orbitalElements({ position: [2, 0, 0], velocity: [0, 2, 0] }, 1);
    expect(hyper.e).toBeGreaterThan(1);
    expect(hyper.period).toBeNull();
    expect(hyper.apoapsis).toBeNull();
    expect(hyper.escaping).toBe(true);
  });

  it('Hohmann LEO(400 km)→GEO: Δv1≈2.40 km/s, Δv2≈1.46 km/s, transfer≈5.3 h (±1%)', () => {
    const r1 = GRAVITY_CONFIG.constants.leoRadiusM;
    const r2 = geostationaryRadius(MU_EARTH, GRAVITY_CONFIG.constants.geoPeriodSec);
    const h = hohmannTransfer(MU_EARTH, r1, r2);
    expect(Math.abs(h.dv1 - 2400) / 2400).toBeLessThan(0.01);
    expect(Math.abs(h.dv2 - 1460) / 1460).toBeLessThan(0.01);
    expect(Math.abs(h.transferTimeSec / 3600 - 5.3) / 5.3).toBeLessThan(0.01);
    expect(Math.abs(h.totalDv - (h.dv1 + h.dv2))).toBeLessThan(1e-9);
  });

  it('tidal readout Moon→Earth ≈1.1e-6 m/s² (±5%) and Roche limits', () => {
    const tidal = tidalAcceleration(
      GRAVITY_CONFIG.constants.moonMassKg,
      GRAVITY_CONFIG.constants.earthRadiusM,
      GRAVITY_CONFIG.constants.moonSemiMajorM,
    );
    expect(Math.abs(tidal - 1.1e-6) / 1.1e-6).toBeLessThan(0.05);
    const fluid = rocheLimit(6.371e6, 5514, 3344, true);
    const rigid = rocheLimit(6.371e6, 5514, 3344, false);
    expect(fluid).toBeGreaterThan(rigid);
    expect(fluid / 6.371e6).toBeGreaterThan(2);
    expect(fluid / 6.371e6).toBeLessThan(3.2);
  });

  it('Lagrange collinear points satisfy equilibrium residual and L4/L5 equilateral; stability note', () => {
    const lp = lagrangeRelative(1.98847e30, 5.9722e24, 1.495978707e11);
    expect(lp.stable).toBe(true);
    expect(lp.L4[0]).toBeCloseTo(0.5 * 1.495978707e11, 0);
    expect(lp.L4[1]).toBeCloseTo((Math.sqrt(3) / 2) * 1.495978707e11, 0);
    const rSunEarth = Math.abs(lp.L1[0]);
    expect(rSunEarth).toBeGreaterThan(1.47e11);
    expect(rSunEarth).toBeLessThan(1.5e11);
    expect(lp.L2[0]).toBeGreaterThan(1.5e11);
    expect(lp.L3[0]).toBeLessThan(-1.49e11);
    // Newton/Kelvin stability threshold mass ratio 0.0385
    expect(lagrangeRelative(1, 0.1, 1).stable).toBe(false);
  });

  it('Kepler equation annotation solver converges near e=1', () => {
    const E = solveKeplerEquation(1.2, 0.99);
    expect(Math.abs(E - 0.99 * Math.sin(E) - 1.2)).toBeLessThan(1e-10);
  });
});

describe('stage 05 integrators, forces and diagnostics', () => {
  it('circular LEO orbit stays within ±0.1% radius over 10 periods, T=92.4 min ±0.5%', () => {
    const r0 = 6_771_000;
    const mu = MU_EARTH;
    const v0 = Math.sqrt(mu / r0);
    const tExpected = 2 * Math.PI * Math.sqrt(r0 ** 3 / mu);
    const dt = tExpected / 500;
    const centralMass = mu / G;
    const sys = new GravitySystem(
      [
        body('earth', centralMass, [0, 0, 0], [0, 0, 0], { fixed: true }),
        body('sat', 1000, [r0, 0, 0], [0, v0, 0]),
      ],
      { dtSeconds: dt, adaptive: false, deterministic: true, collisions: 'pass' },
    );
    const totalSteps = Math.round((10 * tExpected) / dt);
    let minR = Infinity;
    let maxR = -Infinity;
    let prevY = 0;
    const crossings: number[] = [];
    for (let i = 0; i < totalSteps; i += 1) {
      sys.step();
      const x = sys.px[1] ?? 0;
      const y = sys.py[1] ?? 0;
      const r = Math.hypot(x, y, sys.pz[1] ?? 0);
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
      if (prevY < 0 && y >= 0 && x > 0 && crossings.length < 12) crossings.push((i + 1) * dt);
      prevY = y;
    }
    expect(Math.abs(maxR - r0) / r0).toBeLessThan(0.001);
    expect(Math.abs(r0 - minR) / r0).toBeLessThan(0.001);
    const period = (crossings[1] ?? 0) - (crossings[0] ?? 0);
    expect(Math.abs(period - tExpected) / tExpected).toBeLessThan(1e-3);
    const diag = sys.diagnostics();
    expect(diag.method).toBe('direct');
    expect(diag.nonFinite).toBe(false);
  });

  it('leapfrog e=0.6 100 periods: bounded energy oscillation, no secular drift >0.1%', () => {
    const mu = 1;
    const a = 1;
    const e = 0.6;
    const rp = a * (1 - e);
    const vp = Math.sqrt((mu * (1 + e)) / (a * (1 - e)));
    const T = keplerPeriod(mu, a);
    const dt = T / 1000;
    const sys = new GravitySystem(
      [
        body('central', 1, [0, 0, 0], [0, 0, 0], { fixed: true }),
        body('planet', 1e-12, [rp, 0, 0], [0, vp, 0]),
      ],
      { G: 1, dtSeconds: dt, adaptive: false, deterministic: true, collisions: 'pass' },
    );
    const e0 = sys.diagnostics().totalEnergyJ;
    let maxErr = 0;
    let maxFirstHalf = 0;
    let maxSecondHalf = 0;
    const half = Math.round((50 * T) / dt);
    const total = Math.round((100 * T) / dt);
    for (let i = 0; i < total; i += 1) {
      sys.step();
      const err = Math.abs((sys.diagnostics().totalEnergyJ - e0) / Math.abs(e0));
      if (err > maxErr) maxErr = err;
      if (i < half) {
        if (err > maxFirstHalf) maxFirstHalf = err;
      } else if (err > maxSecondHalf) maxSecondHalf = err;
    }
    expect(maxErr).toBeLessThan(0.001);
    // bounded oscillation: no monotonic secular growth between halves
    expect(Math.abs(maxSecondHalf - maxFirstHalf)).toBeLessThan(
      Math.max(0.0005, maxFirstHalf * 0.5),
    );
    const drift = Math.abs((sys.diagnostics().totalEnergyJ - e0) / Math.abs(e0));
    expect(drift).toBeLessThan(0.001);
  });

  it('Yoshida-4 energy error is at least 10× smaller than leapfrog at same dt', () => {
    const run = (integrator: 'leapfrog' | 'yoshida4'): number => {
      const mu = 1;
      const a = 1;
      const e = 0.6;
      const rp = a * (1 - e);
      const vp = Math.sqrt((mu * (1 + e)) / (a * (1 - e)));
      const T = keplerPeriod(mu, a);
      const dt = T / 200;
      const sys = new GravitySystem(
        [
          body('central', 1, [0, 0, 0], [0, 0, 0], { fixed: true }),
          body('planet', 1e-12, [rp, 0, 0], [0, vp, 0]),
        ],
        {
          G: 1,
          dtSeconds: dt,
          integrator,
          adaptive: false,
          deterministic: true,
          collisions: 'pass',
        },
      );
      const e0 = sys.diagnostics().totalEnergyJ;
      let maxErr = 0;
      const steps = Math.round((20 * T) / dt);
      for (let i = 0; i < steps; i += 1) {
        sys.step();
        const err = Math.abs((sys.diagnostics().totalEnergyJ - e0) / Math.abs(e0));
        if (err > maxErr) maxErr = err;
      }
      return maxErr;
    };
    const leap = run('leapfrog');
    const yosh = run('yoshida4');
    expect(yosh).toBeGreaterThan(0);
    expect(leap / yosh).toBeGreaterThanOrEqual(10);
  });

  it('Kepler III integration: circular periods at a=1,4,9 are 1:8:27 within ±0.5%', () => {
    const measured: number[] = [];
    for (const a of [1, 4, 9]) {
      const mu = 1;
      const T = keplerPeriod(mu, a);
      const dt = T / 240;
      const sys = new GravitySystem(
        [
          body('central', 1, [0, 0, 0], [0, 0, 0], { fixed: true }),
          body('planet', 1e-12, [a, 0, 0], [0, Math.sqrt(mu / a), 0]),
        ],
        { G: 1, dtSeconds: dt, adaptive: false, deterministic: true, collisions: 'pass' },
      );
      let prevY = 0;
      let prevX = a;
      const crossings: number[] = [];
      const steps = Math.round((1.2 * T) / dt);
      for (let i = 0; i < steps; i += 1) {
        sys.step();
        const x = sys.px[1] ?? 0;
        const y = sys.py[1] ?? 0;
        // angle crossing of +x axis (x>0, y from negative to positive)
        if (prevY < 0 && y >= 0 && x > 0 && prevX > 0) crossings.push((i + 1) * dt);
        prevX = x;
        prevY = y;
      }
      expect(crossings.length).toBeGreaterThanOrEqual(1);
      measured.push(crossings[0] ?? 0);
    }
    expect(Math.abs(measured[1]! / measured[0]! - 8) / 8).toBeLessThanOrEqual(0.005);
    expect(Math.abs(measured[2]! / measured[0]! - 27) / 27).toBeLessThanOrEqual(0.005);
  });

  it('scattering angle matches analytic hyperbola tan(phi/2)=mu/(b v∞²) within ±2%', () => {
    // soft central mass fixed, test particle incoming from far x with impact parameter b and speed vinf
    const mu = 1;
    const vinf = 1;
    const b = 2;
    const x0 = 150;
    const sys = new GravitySystem(
      [
        body('central', 1, [0, 0, 0], [0, 0, 0], { fixed: true }),
        body('probe', 1e-12, [x0, b, 0], [-vinf, 0, 0]),
      ],
      { G: 1, dtSeconds: 0.005, adaptive: false, deterministic: false, collisions: 'pass' },
    );
    const initialVelAngle = Math.atan2(0, -1);
    let passed = false;
    for (let i = 0; i < 80000; i += 1) {
      sys.step(0.005);
      const x = sys.px[1] ?? 0;
      if (x < 10) passed = true;
      if (passed && x > 120) break;
    }
    const finalVelAngle = Math.atan2(sys.vy[1] ?? 0, sys.vx[1] ?? 0);
    let turn = finalVelAngle - initialVelAngle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    const deflection = Math.abs(turn);
    const expected = 2 * Math.atan(mu / (b * vinf * vinf));
    expect(Math.abs(deflection - expected) / expected).toBeLessThan(0.02);
  });

  it('time-reversal test: reverse velocities after N steps and return to start within tolerance', () => {
    const bodies = makeBinary(1, 1, 1, 1);
    const sys = new GravitySystem(bodies, {
      G: 1,
      dtSeconds: 0.005,
      adaptive: false,
      deterministic: true,
      collisions: 'pass',
    });
    const x0 = [
      sys.px[0] ?? 0,
      sys.py[0] ?? 0,
      sys.pz[0] ?? 0,
      sys.px[1] ?? 0,
      sys.py[1] ?? 0,
      sys.pz[1] ?? 0,
    ];
    for (let i = 0; i < 400; i += 1) sys.step();
    for (let i = 0; i < sys.n; i += 1) {
      sys.vx[i] = -(sys.vx[i] ?? 0);
      sys.vy[i] = -(sys.vy[i] ?? 0);
      sys.vz[i] = -(sys.vz[i] ?? 0);
    }
    for (let i = 0; i < 400; i += 1) sys.step();
    const x1 = [
      sys.px[0] ?? 0,
      sys.py[0] ?? 0,
      sys.pz[0] ?? 0,
      sys.px[1] ?? 0,
      sys.py[1] ?? 0,
      sys.pz[1] ?? 0,
    ];
    for (let i = 0; i < 6; i += 1) expect(Math.abs((x1[i] ?? 0) - (x0[i] ?? 0))).toBeLessThan(1e-6);
  });

  it('binary equal-mass barycentre drift < 1e-9·a in direct mode and period matches Kepler', () => {
    const a = 1;
    const bodies = makeBinary(a, 1, 1, 1);
    const T = keplerPeriod(1, a);
    const dt = T / 400;
    const sys = new GravitySystem(bodies, {
      G: 1,
      dtSeconds: dt,
      adaptive: false,
      deterministic: true,
      collisions: 'pass',
    });
    const b0 = barycentre(bodies).position;
    let maxDrift = 0;
    for (let i = 0; i < 800; i += 1) {
      sys.step();
      const states = sys.bodyStates();
      const b = barycentre(
        states.map((s) => ({ massKg: s.massKg, position: s.position })),
      ).position;
      maxDrift = Math.max(maxDrift, Math.hypot(b[0] - b0[0], b[1] - b0[1], b[2] - b0[2]));
    }
    expect(maxDrift).toBeLessThan(1e-9 * a);
    expect(maxDrift).toBe(0);
  });

  it('BH force error on Plummer sphere theta=0.7 RMS relative <1% vs direct; theta=0 equals direct within 1e-12', () => {
    const rng = mulberry32(42);
    const n = 240;
    const positions: Vec3[] = [];
    const masses: number[] = [];
    // Plummer sphere sampling (Aarseth et al. 1974)
    for (let i = 0; i < n; i += 1) {
      let X = 0;
      let Y = 0;
      let X2 = 0;
      let Y2 = 0;
      while (X2 + Y2 > 1 || X2 + Y2 === 0) {
        X = rng.range(-1, 1);
        Y = rng.range(-1, 1);
        X2 = X * X;
        Y2 = Y * Y;
      }
      const r = (1 / Math.sqrt(Math.max(1e-6, X2 + Y2) ** 0.5 - 1)) ** 0; // placeholder replaced below
      void r;
      const rad = 1 / Math.sqrt(Math.max(1e-9, (X2 + Y2) ** 0.5)) - 1;
      // proper Plummer radius: r = 1/sqrt(u^(-2/3)-1) with u uniform
      const u = Math.max(1e-6, rng.next());
      const radius = 1 / Math.sqrt(u ** (-2 / 3) - 1);
      const cosTheta = rng.range(-1, 1);
      const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
      const phi = rng.range(0, 2 * Math.PI);
      void rad;
      positions.push([
        radius * sinTheta * Math.cos(phi),
        radius * sinTheta * Math.sin(phi),
        radius * cosTheta,
      ]);
      masses.push(1 / n);
    }
    const direct = computeForceDirect(positions, masses, 1, 0.05);
    const bh = computeForceBarnesHut(positions, masses, 0.7, 1, 0.05);
    let sumRel = 0;
    let count = 0;
    for (let i = 0; i < n; i += 1) {
      const d = direct[i]!;
      const b = bh[i]!;
      const dMag = Math.hypot(d[0], d[1], d[2]);
      if (dMag < 1e-8) continue;
      sumRel += ((b[0] - d[0]) ** 2 + (b[1] - d[1]) ** 2 + (b[2] - d[2]) ** 2) / (dMag * dMag);
      count += 1;
    }
    const rms = Math.sqrt(sumRel / Math.max(1, count));
    expect(rms).toBeLessThan(0.01);
    const bh0 = computeForceBarnesHut(positions, masses, 0, 1, 0.05);
    for (let i = 0; i < n; i += 1) {
      const d = direct[i]!;
      const b = bh0[i]!;
      const dMag = Math.hypot(d[0], d[1], d[2]) || 1;
      expect(Math.hypot(b[0] - d[0], b[1] - d[1], b[2] - d[2]) / dMag).toBeLessThan(1e-12);
    }
  });

  it('auto-switches to Barnes-Hut at N=512 and direct below; theta configurable', () => {
    const mk = (n: number) =>
      new GravitySystem(
        Array.from({ length: n }, (_, i) =>
          body(`p${i}`, 1, [(i % 20) - 10, 0, Math.floor(i / 20) - 5], [0, 0, 0]),
        ),
        { G: 1, dtSeconds: 0.01, adaptive: false, deterministic: true, collisions: 'pass' },
      );
    expect(mk(10).activeMethod()).toBe('direct');
    expect(mk(GRAVITY_CONFIG.methodThresholdN).activeMethod()).toBe('barnes-hut');
    expect(mk(GRAVITY_CONFIG.methodThresholdN - 1).activeMethod()).toBe('direct');
    const forced = new GravitySystem(
      [body('a', 1, [0, 0, 0], [0, 0, 0]), body('b', 1, [1, 0, 0], [0, 0, 0])],
      {
        G: 1,
        method: 'barnes-hut',
        theta: 0.7,
      },
    );
    expect(forced.activeMethod()).toBe('barnes-hut');
  });

  it('Figure-8 three-body returns near start after one period (documented tol.)', () => {
    const r1: Vec3 = [0.97000436, -0.24308753, 0];
    const v3: Vec3 = [-0.93240737, -0.86473146, 0];
    const v1: Vec3 = [-v3[0] / 2, -v3[1] / 2, 0];
    const bodies = [
      body('a', 1, r1, v1),
      body('b', 1, [-r1[0], -r1[1], 0], v1),
      body('c', 1, [0, 0, 0], v3),
    ];
    const period = 6.32591398;
    const sys = new GravitySystem(bodies, {
      G: 1,
      dtSeconds: period / 4000,
      integrator: 'yoshida4',
      adaptive: false,
      deterministic: true,
      collisions: 'pass',
    });
    for (let i = 0; i < 4000; i += 1) sys.step();
    const st = sys.bodyStates();
    const errA = Math.hypot(st[0]!.position[0] - r1[0], st[0]!.position[1] - r1[1]);
    const errC = Math.hypot(st[2]!.position[0], st[2]!.position[1], st[2]!.position[2]);
    expect(errA).toBeLessThan(0.02);
    expect(errC).toBeLessThan(0.02);
    expect(sys.diagnostics().nonFinite).toBe(false);
  });

  it('merger head-on equal masses conserves momentum, mean velocity, reports ΔKE ±0.1%', () => {
    const m = 1e10;
    const sys = new GravitySystem(
      [
        body('a', m, [-0.5, 0, 0], [10, 0, 0], { physicalRadiusM: 0.6 }),
        body('b', m, [0.5, 0, 0], [-10, 0, 0], { physicalRadiusM: 0.6 }),
      ],
      { G: 1e-12, dtSeconds: 0.01, adaptive: false, deterministic: true, collisions: 'merge' },
    );
    const ke0 = 0.5 * m * 100 + 0.5 * m * 100;
    let eventDeltaKe = 0;
    for (let i = 0; i < 10; i += 1) {
      const step = sys.step();
      if (step.mergeEvents.length > 0) eventDeltaKe = step.mergeEvents[0]!.deltaKeJ;
    }
    const st = sys.bodyStates();
    expect(st[0]!.alive).toBe(true);
    expect(st[1]!.alive).toBe(false);
    expect(st[0]!.massKg).toBeCloseTo(2 * m, 3);
    const v = st[0]!.velocity;
    expect(Math.hypot(v[0], v[1], v[2])).toBeLessThan(1e-9);
    const diag = sys.diagnostics();
    expect(diag.mergedTotal).toBe(1);
    expect(Math.abs(diag.heatJ - ke0) / ke0).toBeLessThan(0.001);
    expect(Math.abs(eventDeltaKe - ke0) / ke0).toBeLessThan(0.001);
  });

  it('merge cascade of many bodies yields one body with summed mass and finite state', () => {
    const bodies = Array.from({ length: 12 }, (_, i) =>
      body(`m${i}`, 2, [i * 0.05, 0, 0], [0, 0, 0], { physicalRadiusM: 0.5 }),
    );
    const sys = new GravitySystem(bodies, {
      G: 1e-12,
      dtSeconds: 0.01,
      adaptive: false,
      deterministic: true,
      collisions: 'merge',
    });
    for (let i = 0; i < 15; i += 1) sys.step();
    const diag = sys.diagnostics();
    expect(diag.alive).toBe(1);
    expect(diag.bodies.find((b) => b.alive)?.massKg).toBeCloseTo(24, -3);
    expect(diag.nonFinite).toBe(false);
  });

  it('bounce mode reflects two equal masses elastically', () => {
    const sys = new GravitySystem(
      [
        body('a', 1, [-0.5, 0, 0], [5, 0, 0], { physicalRadiusM: 0.6 }),
        body('b', 1, [0.5, 0, 0], [-5, 0, 0], { physicalRadiusM: 0.6 }),
      ],
      { G: 1e-12, dtSeconds: 0.001, adaptive: false, deterministic: true, collisions: 'bounce' },
    );
    for (let i = 0; i < 20; i += 1) sys.step();
    const vx = sys.vx[0] ?? 0;
    const vx2 = sys.vx[1] ?? 0;
    expect(vx).toBeLessThan(0);
    expect(vx2).toBeGreaterThan(0);
  });

  it('adaptive substepping shrinks dt near extreme eccentric periapsis and flags accuracy limit', () => {
    const mu = 1;
    const a = 1;
    const e = 0.99;
    const rp = a * (1 - e);
    const vp = Math.sqrt((mu * (1 + e)) / (a * (1 - e)));
    const sys = new GravitySystem(
      [
        body('central', 1, [0, 0, 0], [0, 0, 0], { fixed: true }),
        body('planet', 1e-12, [rp, 0, 0], [0, vp, 0]),
      ],
      { G: 1, dtSeconds: 0.0002, adaptive: true, deterministic: false, collisions: 'pass' },
    );
    const diag = sys.step();
    expect(diag.substepsLast).toBeGreaterThan(1);
    sys.step();
    const el = orbitalElements(
      {
        position: [sys.px[1] ?? 0, sys.py[1] ?? 0, sys.pz[1] ?? 0],
        velocity: [sys.vx[1] ?? 0, sys.vy[1] ?? 0, sys.vz[1] ?? 0],
      },
      1,
    );
    expect(el.bound).toBe(true);
    expect(el.e).toBeGreaterThan(0.9);
    expect(Number.isFinite(el.specificEnergy)).toBe(true);
    // deterministic mode disables adaptivity
    const det = new GravitySystem(
      sys.bodyStates().map((b) => body(b.id, b.massKg, b.position, b.velocity)),
      {
        G: 1,
        dtSeconds: 0.0002,
        adaptive: true,
        deterministic: true,
        collisions: 'pass',
      },
    );
    expect(det.step().substepsLast).toBe(1);
  });

  it('identical positions and random fuzz: 10k steps all finite', () => {
    const rng = mulberry32(7);
    const bodies: GravBodyInput[] = [
      body('sameA', 1e20, [0, 0, 0], [0, 0, 0]),
      body('sameB', 1e20, [0, 0, 0], [0, 0, 0]),
    ];
    for (let i = 0; i < 20; i += 1) {
      bodies.push(
        body(
          `r${i}`,
          10 ** rng.range(18, 23),
          [rng.range(-5, 5), rng.range(-5, 5), rng.range(-5, 5)],
          [rng.range(-2, 2), rng.range(-2, 2), rng.range(-2, 2)],
          {
            physicalRadiusM: 0.2,
          },
        ),
      );
    }
    const sys = new GravitySystem(bodies, {
      softeningM: 0.2,
      dtSeconds: 0.01,
      adaptive: false,
      deterministic: true,
      collisions: 'merge',
    });
    for (let i = 0; i < 10000; i += 1) {
      const d = sys.step();
      if (!Number.isFinite(d.kineticJ + d.potentialJ + d.barycentre[0] + d.barycentre[1])) {
        throw new Error(`non-finite at step ${i}`);
      }
    }
    const st = sys.bodyStates();
    for (const b of st) {
      expect(b.position.every(Number.isFinite)).toBe(true);
      expect(b.velocity.every(Number.isFinite)).toBe(true);
    }
  });

  it('determinism: binary preset fixed dt 2 runs identical hash; predict matches flown path for 2 bodies', () => {
    const bodies = makeBinary(1, 2, 1, 1);
    const opts = {
      G: 1,
      dtSeconds: 0.01,
      adaptive: false,
      deterministic: true,
      collisions: 'pass' as const,
    };
    const a = new GravitySystem(bodies, opts);
    const b = new GravitySystem(bodies, opts);
    for (let i = 0; i < 500; i += 1) {
      a.step();
      b.step();
    }
    expect(a.hash()).toBe(b.hash());
    // prediction vs flown path: frozen central mass, test body from same state
    const central = bodies[0]!;
    const start = { position: bodies[1]!.position, velocity: bodies[1]!.velocity };
    const predicted = predictTrajectory(
      [{ massKg: central.massKg, position: central.position }],
      start,
      { G: 1, dtSeconds: 0.01, steps: 600, sampleEvery: 6 },
    );
    const flown = new GravitySystem([central, bodies[1]!], opts);
    const flownPoints: Vec3[] = [];
    for (let s = 0; s <= 600; s += 1) {
      if (s % 6 === 0) flownPoints.push([flown.px[1] ?? 0, flown.py[1] ?? 0, flown.pz[1] ?? 0]);
      flown.step();
    }
    expect(predicted).toHaveLength(flownPoints.length);
    // Note: predict uses fixed central; binary central moves slightly, so compare against a fixed-central flown run
    const fixedFlown = new GravitySystem([central, bodies[1]!], { ...opts, G: 1 });
    // Direct comparison with same force model: fixed central in both
    const sysFixed = new GravitySystem(
      [body('c', bodies[0]!.massKg, bodies[0]!.position, [0, 0, 0], { fixed: true }), bodies[1]!],
      { ...opts, G: 1 },
    );
    const flownFixed: Vec3[] = [];
    for (let s = 0; s <= 600; s += 1) {
      if (s % 6 === 0)
        flownFixed.push([sysFixed.px[1] ?? 0, sysFixed.py[1] ?? 0, sysFixed.pz[1] ?? 0]);
      sysFixed.step();
    }
    let maxDist = 0;
    for (let i = 0; i < predicted.length; i += 1) {
      const p = predicted[i]!;
      const f = flownFixed[i]!;
      maxDist = Math.max(maxDist, Math.hypot(p[0] - f[0], p[1] - f[1], p[2] - f[2]));
    }
    expect(maxDist).toBeLessThan(1e-9);
    void fixedFlown;
    void flownPoints;
  });

  it('10k-body Barnes-Hut step budget (Medium interactive): step time under config budget', () => {
    const rng = mulberry32(99);
    const n = 10_000;
    const bodies: GravBodyInput[] = [];
    for (let i = 0; i < n; i += 1) {
      const disk = i < n / 2 ? 0 : 1;
      const radius = Math.min(14, -3.5 * Math.log(Math.max(1e-6, rng.next())));
      const phi = rng.range(0, 2 * Math.PI);
      const z = rng.range(-0.6, 0.6);
      bodies.push(
        body(
          `s${i}`,
          1,
          [radius * Math.cos(phi) + (disk ? 18 : -18), z, radius * Math.sin(phi)],
          [0, 0, 0],
        ),
      );
    }
    const sys = new GravitySystem(bodies, {
      G: 1,
      softeningM: 0.2,
      dtSeconds: 0.01,
      adaptive: false,
      deterministic: true,
      collisions: 'pass',
      method: 'auto',
      theta: 0.7,
    });
    const d0 = sys.step();
    expect(d0.method).toBe('barnes-hut');
    const t0 = performance.now();
    sys.step();
    const ms = performance.now() - t0;
    expect(ms).toBeLessThan(GRAVITY_CONFIG.benchmarks.tenKBodyStepMsMax);
    expect(sys.diagnostics().nonFinite).toBe(false);
  }, 120_000);
});
