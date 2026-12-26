import { describe, expect, it } from 'vitest';
import { DATA_CONFIG } from '../../src/config/data';
import {
  columnName,
  computeStats,
  convertImportedUnit,
  decimateMinMax,
  derivativeCentral,
  exportCsv,
  fitExponential,
  fitLinear,
  fitPower,
  fitQuadratic,
  fitSeries,
  fitSine,
  formatTickValue,
  integralTrapezoid,
  niceTicks,
  parseCsv,
  buildImportedSeries,
  savgolSmooth,
  smoothMovingAverage,
  thresholdCrossings,
} from '../../src/data/analysis';
import {
  QUANTITIES,
  QUANTITY_COUNT,
  extractQuantity,
  getQuantity,
  type ProbeContext,
} from '../../src/data/quantities';
import { Recorder } from '../../src/data/recorder';
import { buildReportHtml } from '../../src/data/report';
import { createDefaultSceneDocument } from '../../src/sim/ir';
import type { SceneDocument } from '../../src/sim/ir';

function emptyCtx(doc: SceneDocument, overrides?: Partial<ProbeContext>): ProbeContext {
  return {
    doc,
    time: 0,
    dt: 1 / 120,
    stepIndex: 0,
    state: new Float64Array(0),
    prevState: new Float64Array(0),
    mechanics: null,
    gravity: null,
    fluid: null,
    wave: null,
    electricity: null,
    thermo: null,
    rq: null,
    ...overrides,
  };
}

function seedSeries(t: number[], v: number[]) {
  return {
    id: 's',
    probeId: 's',
    label: 'series',
    quantity: 'body.y',
    targetId: 'ball',
    unit: 'm',
    dimension: [1, 0, 0, 0, 0] as const,
    t: Float64Array.from(t),
    v: Float64Array.from(v),
    uncertainty: null,
    gaps: [],
    samplePeriod: 1 / 60,
    effectivePeriod: 1 / 60,
    source: 'recorded' as const,
    colorToken: '#38bdf8',
  };
}

describe('stage 12 quantity registry & dimension algebra', () => {
  it('registers at least the §5.1 quantity families with units, targets, ranges and formulas', () => {
    expect(QUANTITY_COUNT).toBeGreaterThanOrEqual(30);
    const ids = new Set(QUANTITIES.map((q) => q.id));
    for (const required of [
      'body.x',
      'body.y',
      'body.z',
      'body.speed',
      'body.vx',
      'body.vy',
      'body.vz',
      'body.accel',
      'body.ke',
      'body.pe',
      'body.total_energy',
      'body.px',
      'body.py',
      'body.pz',
      'body.omega',
      'body.force_mag',
      'body.gravity_torque',
      'thermo.temperature',
      'thermo.pressure',
      'circuit.charge',
      'circuit.current',
      'circuit.voltage',
      'field.e_mag',
      'field.b_mag',
      'field.g_mag',
      'wave.amplitude',
      'wave.frequency',
      'orbit.radius',
      'orbit.period',
      'fluid.speed',
    ]) {
      expect(ids.has(required), required).toBe(true);
    }
    for (const q of QUANTITIES) {
      expect(q.unit.length).toBeGreaterThan(0);
      expect(q.formulaKey.length).toBeGreaterThan(3);
      expect(q.dimension).toHaveLength(5);
      expect(q.targets.length).toBeGreaterThan(0);
      expect(q.rangeHint[1]).toBeGreaterThanOrEqual(q.rangeHint[0]);
    }
    expect(getQuantity('body.speed')?.unit).toBe('m/s');
    expect(getQuantity('missing.quantity')).toBeNull();
  });

  it('extractors read body state, null for missing targets, and diagnostics for other labs', () => {
    const doc = createDefaultSceneDocument({ name: 'q', seed: 1, lab: 'mechanics' });
    doc.entities = [
      {
        id: 'ball',
        kind: 'projectile',
        name: 'Ball',
        position: [0, 2, 0],
        velocity: [1, -3, 0],
        params: { mass: 2 },
        appearance: { shape: 'sphere', size: [0.2, 0.2, 0.2], color: '#fff', materialId: 'matte' },
      },
    ];
    const state = new Float64Array(13);
    state[0] = 0;
    state[1] = 2;
    state[2] = 0;
    state[7] = 1;
    state[8] = -3;
    state[9] = 0;
    const prev = new Float64Array(13);
    prev[7] = 1;
    prev[8] = -2;
    const ctx = emptyCtx(doc, { state, prevState: prev, dt: 0.1, time: 1 });
    expect(extractQuantity(ctx, 'body.y', 'ball')).toBeCloseTo(2, 9);
    expect(extractQuantity(ctx, 'body.speed', 'ball')).toBeCloseTo(Math.sqrt(10), 9);
    expect(extractQuantity(ctx, 'body.accel', 'ball')).toBeCloseTo(10, 9);
    expect(extractQuantity(ctx, 'body.ke', 'ball')).toBeCloseTo(10, 9);
    expect(extractQuantity(ctx, 'body.px', 'ball')).toBeCloseTo(2, 9);
    expect(extractQuantity(ctx, 'body.force_mag', 'ball')).toBeCloseTo(20, 9);
    expect(extractQuantity(ctx, 'body.y', 'ghost')).toBeNull();
    expect(extractQuantity(ctx, 'unknown.q', 'ball')).toBeNull();

    const circuitDoc = createDefaultSceneDocument({ name: 'c', seed: 1, lab: 'electricity' });
    circuitDoc.electricity = {
      mode: 'circuit',
      circuit: {
        components: [
          {
            id: 'cap',
            kind: 'capacitor',
            params: { capacitance: 1e-4 },
            position: [0, 0, 0],
            rotationY: 0,
          },
        ],
        wires: [],
      },
    };
    const circuitCtx = emptyCtx(circuitDoc, {
      electricity: {
        mode: 'circuit',
        stepIndex: 1,
        timeSec: 0.2,
        nonFinite: false,
        stepMs: 0.1,
        circuit: {
          stepIndex: 1,
          timeSec: 0.2,
          readings: {
            cap: {
              id: 'cap',
              kind: 'capacitor',
              voltageV: 5,
              currentA: 0.002,
              powerW: 0.01,
              storedEnergyJ: 0.00125,
            },
          },
          netVoltages: {},
          terminalVoltages: {},
          floating: [],
          diagnostics: [],
          referenceLabel: 'gnd',
          sourcePowerW: 0,
          dissipatedPowerW: 0,
          storedEnergyJ: 0.00125,
          kclResidualA: 0,
          kvlResidualV: 0,
          iterations: 1,
          unknownCount: 2,
          blownFuses: [],
          nonFinite: false,
          solveMs: 0.1,
          error: null,
        },
        fields: null,
        magnet: null,
        induction: null,
        machine: null,
      },
    });
    expect(extractQuantity(circuitCtx, 'circuit.voltage', 'cap')).toBeCloseTo(5, 9);
    expect(extractQuantity(circuitCtx, 'circuit.current', 'cap')).toBeCloseTo(0.002, 9);
    expect(extractQuantity(circuitCtx, 'circuit.charge', 'cap')).toBeCloseTo(5e-4, 10);

    const gravDoc = createDefaultSceneDocument({ name: 'g', seed: 1, lab: 'gravity' });
    const gctx = emptyCtx(gravDoc, {
      gravity: {
        stepIndex: 1,
        timeSec: 10,
        method: 'direct',
        n: 2,
        alive: 2,
        kineticJ: 0,
        potentialJ: 0,
        totalEnergyJ: 0,
        energyDriftFraction: 0,
        angularMomentum: [0, 0, 1],
        barycentre: [0, 0, 0],
        barycentreDriftM: 0,
        substepsLast: 1,
        accuracyLimited: false,
        mergedLast: 0,
        mergedTotal: 0,
        heatJ: 0,
        mergeEvents: [],
        bodies: [
          {
            id: 'star',
            position: [0, 0, 0],
            velocity: [0, 0, 0],
            massKg: 2e30,
            alive: true,
            fixed: true,
            displayRadiusM: 1,
            physicalRadiusM: 1,
            color: '#fff',
            trail: false,
            kind: 'star',
          },
          {
            id: 'planet',
            position: [1e11, 0, 0],
            velocity: [0, 3e4, 0],
            massKg: 1e24,
            alive: true,
            fixed: false,
            displayRadiusM: 1e6,
            physicalRadiusM: 1e6,
            color: '#fff',
            trail: true,
            kind: 'planet',
          },
        ],
        nonFinite: false,
        stepMs: 0.1,
      },
    });
    expect(extractQuantity(gctx, 'orbit.radius', 'planet')).toBeCloseTo(1e11, 0);
    expect(extractQuantity(gctx, 'orbit.period', 'planet')).toBeGreaterThan(1e6);
    expect(extractQuantity(gctx, 'field.g_mag', 'planet')).toBeGreaterThan(0.001);
  });
});

describe('stage 12 analysis & fits', () => {
  it('statistics skip gaps and report n/mean/median/min/max/stddev/rms', () => {
    const s = computeStats([1, 2, 3, Number.NaN, 4]);
    expect(s.n).toBe(4);
    expect(s.mean).toBeCloseTo(2.5, 12);
    expect(s.median).toBeCloseTo(2.5, 12);
    expect(s.min).toBe(1);
    expect(s.max).toBe(4);
    // sample standard deviation (n − 1), stated in deep/07 §5.1
    expect(s.stddev).toBeCloseTo(Math.sqrt(5 / 3), 12);
    expect(computeStats([]).n).toBe(0);
    expect(Number.isNaN(computeStats([]).mean)).toBe(true);
  });

  it('linear/quadratic/exponential/power/sine fits recover known parameters noise-free', () => {
    const n = 81;
    const xs = Array.from({ length: n }, (_, i) => i / 10);
    const lin = fitLinear(
      xs,
      xs.map((x) => 2.5 * x + 1.2),
    );
    expect(lin.ok).toBe(true);
    expect(lin.params[0]).toBeCloseTo(1.2, 9);
    expect(lin.params[1]).toBeCloseTo(2.5, 9);
    expect(lin.r2).toBeCloseTo(1, 10);
    expect(lin.paramStdErr[1]).toBeLessThan(1e-6);

    const quad = fitQuadratic(
      xs,
      xs.map((x) => 4.905 * x * x + 0.02 * x + 1.5),
    );
    expect(quad.ok).toBe(true);
    expect(quad.params[0]).toBeCloseTo(1.5, 6);
    expect(quad.params[1]).toBeCloseTo(0.02, 6);
    expect(quad.params[2]).toBeCloseTo(4.905, 6);
    expect(quad.r2).toBeCloseTo(1, 10);

    const exp = fitExponential(
      xs,
      xs.map((x) => 3 * Math.exp(-0.5 * x)),
    );
    expect(exp.ok).toBe(true);
    expect(exp.params[0]).toBeCloseTo(3, 5);
    expect(exp.params[1]).toBeCloseTo(-0.5, 5);
    expect(exp.r2).toBeGreaterThan(0.999999);

    const px = Array.from({ length: 60 }, (_, i) => 0.2 + i / 20);
    const pow = fitPower(
      px,
      px.map((x) => 2.5 * Math.pow(x, 1.5)),
    );
    expect(pow.ok).toBe(true);
    expect(pow.params[0]).toBeCloseTo(2.5, 4);
    expect(pow.params[1]).toBeCloseTo(1.5, 4);

    const ts = Array.from({ length: 400 }, (_, i) => i / 100);
    const sine = fitSine(
      ts,
      ts.map((x) => 2 + 3 * Math.sin(2 * Math.PI * 1.7 * x + 0.4)),
    );
    expect(sine.ok).toBe(true);
    expect(sine.params[0]).toBeCloseTo(2, 2);
    expect(Math.abs(sine.params[1]!)).toBeCloseTo(3, 2);
    expect(sine.params[2]! / (2 * Math.PI)).toBeCloseTo(1.7, 2);
    expect(Math.abs(sine.params[3]!)).toBeCloseTo(0.4, 2);
    expect(sine.r2).toBeGreaterThan(0.9999);
  });

  it('handles noisy linear fit uncertainties, constant series, few points and non-positive log fits', () => {
    let seed = 42;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed / 4294967296 - 0.5;
    };
    const xs = Array.from({ length: 100 }, (_, i) => i);
    const noise = 0.1;
    const ys = xs.map((x) => 2 * x + 5 + rand() * noise * 2);
    const fit = fitLinear(xs, ys);
    expect(fit.ok).toBe(true);
    expect(Math.abs(fit.params[0]! - 5)).toBeLessThan(4 * Math.max(0.01, fit.paramStdErr[0]!));
    expect(Math.abs(fit.params[1]! - 2)).toBeLessThan(4 * Math.max(0.001, fit.paramStdErr[1]!));
    expect(fit.r2).toBeGreaterThan(0.99);
    expect(fitLinear([1], [2]).ok).toBe(false);
    expect(fitQuadratic([1, 2], [1, 2]).ok).toBe(false);
    expect(fitLinear([1, 1, 1], [2, 3, 4]).ok).toBe(false);
    expect(fitExponential([1, 2, 3], [0, 1, 2]).ok).toBe(false);
    expect(fitPower([0, 1, 2], [1, 2, 3]).ok).toBe(false);
    expect(
      fitSine(
        Array.from({ length: 5 }, (_, i) => i),
        [1, 2, 3, 4, 5],
      ).ok,
    ).toBe(false);
    expect(fitSeries('linear', seedSeries([0, 1, 2], [1, 3, 5])).params[1]).toBeCloseTo(2, 9);
  });

  it('derivative, integral, smoothing and threshold interpolation match analytic values', () => {
    const t = Array.from({ length: 101 }, (_, i) => i / 100);
    const y = t.map((x) => Math.sin(2 * Math.PI * x));
    const d = derivativeCentral(t, y);
    const mid = 50;
    expect(d.v[mid]).toBeCloseTo(2 * Math.PI * Math.cos(2 * Math.PI * t[mid]!), 2);
    expect(d.v[0]).toBeCloseTo((Math.sin(0.02 * Math.PI) - 0) / 0.01, 2);
    const x2 = t.map((x) => x * x);
    const integ = integralTrapezoid(t, x2);
    expect(integ.v[50]).toBeCloseTo(t[50]! ** 3 / 3, 3);
    expect(integ.v[100]).toBeCloseTo(1 / 3, 4);
    const sa = smoothMovingAverage([1, 2, 3, 4, 5], 1);
    expect(sa[2]).toBeCloseTo(3, 9);
    const sg = savgolSmooth([5, 5, 5, 5, 5], 5, 2);
    expect(sg.every((v) => Math.abs(v - 5) < 1e-9)).toBe(true);
    const crossings = thresholdCrossings([0, 1, 2, 3], [-1, 1, 1, -1], 0);
    expect(crossings.length).toBeGreaterThanOrEqual(2);
    expect(crossings[0]!.t).toBeCloseTo(0.5, 9);
    const src = [1, 2, 3];
    smoothMovingAverage(src, 1);
    expect(src).toEqual([1, 2, 3]);
  });

  it('min/max decimation preserves spikes and caps points per pixel; nice ticks and labels stay clean', () => {
    const n = 5000;
    const t = Array.from({ length: n }, (_, i) => i / 100);
    const v = t.map(() => 0);
    v[1234] = 100;
    v[2345] = -50;
    const dec = decimateMinMax(t, v, 100);
    expect(dec.v).toContain(100);
    expect(dec.v).toContain(-50);
    expect(dec.t.length).toBeLessThanOrEqual(400);
    const ticks = niceTicks(0.3, 0.99, 8);
    expect(ticks.length).toBeLessThanOrEqual(10);
    expect(ticks.every((x) => Number.isFinite(x))).toBe(true);
    expect(formatTickValue(0.30000000004, 'm')).not.toContain('30000000');
    expect(formatTickValue(1500, 'm')).toContain('km');
    expect(formatTickValue(0.002, 's')).toContain('ms');
  });

  it('CSV export → parse → unit-mapped import round-trips and reports bad rows with line numbers', () => {
    const t = [0, 0.1, 0.2, 0.3];
    const series = seedSeries(t, [1.5, 1.4, 1.23, 1.0]);
    const session = {
      id: 'sess1',
      startedAtSimTime: 0,
      sceneHash: 'abcdef1234567890',
      seed: 42,
      dt: 1 / 120,
      samplePeriod: 1 / 60,
      effectivePeriod: 1 / 120,
      seriesIds: [series.id],
      markers: [],
      droppedSamples: 0,
      status: 'stopped' as const,
      stoppedReason: 'user',
      capReached: false,
      ringOverwrite: false,
    };
    const csv = exportCsv([series], session, {
      sceneName: 'Free fall',
      sceneHash: 'abcdef1234567890',
      seed: 42,
      dt: 1 / 120,
      samplePeriodSec: 1 / 60,
      exportedIso: '2026-12-23T19:00:00.000Z',
    });
    expect(csv.startsWith('# Physia export v1\n')).toBe(true);
    expect(csv).toContain('# scene: Free fall  hash: abcdef1234567890  seed: 42  dt: ');
    expect(csv).toContain('# columns: t_s, ball_body_y_m');
    expect(csv).toContain(DATA_CONFIG.docs.modelLimitsNote);
    const parsed = parseCsv(csv);
    expect(parsed.ok).toBe(true);
    expect(parsed.t).toHaveLength(4);
    expect(parsed.values[0]![2]).toBeCloseTo(1.23, 9);
    const imported = buildImportedSeries(parsed, [
      { columnIndex: 1, quantityId: 'body.y', unit: 'm' },
    ]);
    expect(imported.errors).toEqual([]);
    expect(imported.series).toHaveLength(1);
    expect(imported.series[0]!.v[2]).toBeCloseTo(1.23, 9);
    expect(columnName(series)).toBe('ball_body_y_m');

    const semicolon = parseCsv('t;y\n0;1,5\n1;2,5\n');
    expect(semicolon.delimiter).toBe(';');
    const persian = parseCsv('# comment\nt_s;y_m\n۰٫۰;۱٫۵\n۰٫۱;۲٫۵\n');
    expect(persian.ok).toBe(true);
    expect(persian.notes).toContain('data.csv.note.normalizedDigits');
    expect(persian.values[0]![0]).toBeCloseTo(1.5, 9);
    const bad = parseCsv('t_s,y_m\n0,1\nabc,2\n2,nope\n3,3\n');
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBe(2);
    expect(bad.errors[0]!.line).toBe(3);
    expect(bad.t).toEqual([0, 3]);
    expect(convertImportedUnit(1000, 'mm', 'm')).toEqual({ ok: true, value: 1 });
    expect(convertImportedUnit(1, 'V', 'm').ok).toBe(false);
  });

  it('report HTML is print-oriented, localized RTL/LTR, escapes text, includes creator corner and truncation note', () => {
    const seriesList = Array.from({ length: 18 }, (_, i) => ({
      ...seedSeries([0, 1, 2], [0, 1, 2]),
      id: `s${i}`,
      probeId: `s${i}`,
      targetId: `ball${i}`,
    }));
    const fit = fitLinear([0, 1, 2], [1, 3, 5]);
    const html = buildReportHtml({
      title: 'Free <fall>',
      author: 'Student',
      dateIso: '2026-12-25',
      locale: 'fa',
      sceneName: 'Drop',
      sceneHash: 'abcdef1234567890',
      series: seriesList,
      fits: [{ seriesId: 's0', fit }],
      methodNote: 'Sample every step',
      conclusion: 'g = 9.81',
      appVersion: '1.0.0',
    });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('lang="fa"');
    expect(html).toContain('Free &lt;fall&gt;');
    expect(html).not.toContain('Free <fall>');
    expect(html).toContain('Amin');
    expect(html).toContain('@mozrd');
    expect(html).toContain('@angosht0');
    expect(html).toContain('R²');
    expect(html).toContain('CSV');
    expect(html).not.toContain('ball17');
    const en = buildReportHtml({
      title: 'Report',
      author: 'A',
      dateIso: '2026-12-25',
      locale: 'en',
      sceneName: 'Drop',
      sceneHash: 'abc',
      series: [seedSeries([0, 1], [1, 2])],
      fits: [],
      methodNote: 'm',
      conclusion: 'c',
      appVersion: '1.0.0',
    });
    expect(en).toContain('dir="ltr"');
    expect(en).toContain('<svg');
    expect(en).toContain('No fit was run.');
  });
});

describe('stage 12 recorder engine', () => {
  function makeCtx(): ProbeContext {
    const doc = createDefaultSceneDocument({ name: 'rec', seed: 7, lab: 'mechanics' });
    doc.entities = [
      {
        id: 'ball',
        kind: 'projectile',
        name: 'Ball',
        position: [0, 0, 0],
        velocity: [0, 0, 0],
        params: { mass: 1 },
        appearance: { shape: 'sphere', size: [0.2, 0.2, 0.2], color: '#fff', materialId: 'matte' },
      },
    ];
    return emptyCtx(doc, { state: new Float64Array(13), prevState: new Float64Array(13) });
  }

  it('samples on simulation time, clamps period to solver dt, records markers and gaps, and caps honestly', () => {
    const rec = new Recorder();
    const ctx = makeCtx();
    rec.configure(
      [
        { id: 'p1', targetId: 'ball', quantity: 'body.y', colorToken: '#38bdf8' },
        { id: 'p2', targetId: 'ball', quantity: 'body.speed', colorToken: '#f472b6' },
      ],
      { samplePeriodSec: 1 / 120, capSamples: 5 },
    );
    rec.start({ simTime: 0, dt: 1 / 120, sceneHash: 'hash', seed: 7 });
    let time = 0;
    for (let i = 0; i < 10; i += 1) {
      time = i / 120;
      ctx.state[1] = i;
      (ctx as { time: number }).time = time;
      rec.sample(ctx);
    }
    const session = rec.session();
    expect(session.status).toBe('stopped');
    expect(session.capReached).toBe(true);
    expect(session.stoppedReason).toBe('sample-cap');
    expect(rec.sampleCount()).toBe(5);
    const s1 = rec.series('p1')!;
    expect(s1.t.length).toBe(5);
    expect(s1.v[4]).toBeCloseTo(4, 9);
    expect(s1.source).toBe('recorded');
    expect(rec.memoryBytes()).toBeGreaterThan(0);

    // period < dt clamps to dt
    const rec2 = new Recorder();
    rec2.configure([{ id: 'p', targetId: 'ball', quantity: 'body.y', colorToken: '#fff' }], {
      samplePeriodSec: 1 / 240,
    });
    rec2.start({ simTime: 0, dt: 1 / 60, sceneHash: 'h', seed: 1 });
    const c2 = makeCtx();
    (c2 as { dt: number }).dt = 1 / 60;
    for (let i = 0; i < 4; i += 1) {
      (c2 as { time: number }).time = i / 60;
      c2.state[1] = i;
      rec2.sample(c2);
    }
    expect(rec2.session().effectivePeriod).toBeCloseTo(1 / 60, 9);
    expect(rec2.sampleCount()).toBe(4);

    // gaps when target deleted / quantity unavailable
    const rec3 = new Recorder();
    rec3.configure([{ id: 'p', targetId: 'ghost', quantity: 'body.y', colorToken: '#fff' }], {
      samplePeriodSec: 1 / 60,
    });
    rec3.start({ simTime: 0, dt: 1 / 120, sceneHash: 'h', seed: 1 });
    const c3 = makeCtx();
    for (let i = 0; i < 3; i += 1) {
      (c3 as { time: number }).time = i / 60;
      rec3.sample(c3);
    }
    const s3 = rec3.series('p')!;
    expect(s3.gaps.length).toBeGreaterThanOrEqual(1);
    expect(s3.gaps[0]).toEqual([0, 2]);
    expect(Number.isNaN(s3.v[0]!)).toBe(true);

    // pause/resume/stop markers and no sampling while paused
    const rec4 = new Recorder();
    rec4.configure([{ id: 'p', targetId: 'ball', quantity: 'body.y', colorToken: '#fff' }], {
      samplePeriodSec: 1 / 60,
    });
    rec4.start({ simTime: 0, dt: 1 / 120, sceneHash: 'h', seed: 1 });
    const c4 = makeCtx();
    (c4 as { time: number }).time = 0.01;
    rec4.sample(c4);
    rec4.pause(0.02);
    (c4 as { time: number }).time = 0.03;
    expect(rec4.sample(c4)).toBe(false);
    rec4.resume(0.04);
    (c4 as { time: number }).time = 0.05;
    rec4.sample(c4);
    rec4.mark(0.05, 'flag', 'look here');
    rec4.stop(0.06);
    const s4 = rec4.session();
    expect(s4.markers.map((m) => m.kind)).toEqual(['pause', 'resume', 'flag', 'stop']);
    expect(rec4.sampleCount()).toBe(2);
  });

  it('is deterministic for identical sampling input and reports dropped samples', () => {
    const run = () => {
      const rec = new Recorder();
      rec.configure([{ id: 'p', targetId: 'ball', quantity: 'body.y', colorToken: '#fff' }], {
        samplePeriodSec: 1 / 60,
      });
      rec.start({ simTime: 0, dt: 1 / 120, sceneHash: 'h', seed: 1 });
      const ctx = makeCtx();
      for (let i = 0; i < 100; i += 1) {
        (ctx as { time: number }).time = i / 120;
        ctx.state[1] = Math.sin(i / 10);
        rec.sample(ctx);
      }
      rec.recordDropped(3);
      return rec;
    };
    const a = run();
    const b = run();
    expect(a.hash()).toBe(b.hash());
    expect(a.session().droppedSamples).toBe(3);
  });
});
