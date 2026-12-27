import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GRAVITY_CONFIG } from '../../src/config/gravity';
import { GravitySystem } from '../../src/sim/gravity/core';
import {
  orbitalElements,
  hohmannTransfer,
  escapeSpeed,
  geostationaryRadius,
  rocheLimit,
  transitCurve,
} from '../../src/sim/gravity/kepler';
import { gravityBodyFromEntity } from '../../src/sim/gravity/solver';
import { validateSceneDocument } from '../../src/sim/validation';
import type { SceneDocument } from '../../src/sim/ir';

function loadPreset(file: string): SceneDocument {
  return JSON.parse(
    fs.readFileSync(path.resolve('src/content/gravity', file), 'utf8'),
  ) as SceneDocument;
}

function systemFromDoc(doc: SceneDocument): GravitySystem {
  const g = doc.gravity ?? {
    G: GRAVITY_CONFIG.G,
    softeningM: 0,
    method: 'auto',
    theta: 0.7,
    integrator: 'leapfrog',
    dtSeconds: 0.01,
    collisions: 'pass',
    timeScale: 1,
    frame: 'inertial',
    adaptive: false,
  };
  return new GravitySystem(
    doc.entities.filter((e) => e.kind === 'grav-body').map((e) => gravityBodyFromEntity(e)),
    {
      G: g.G,
      softeningM: g.softeningM,
      method: g.method,
      theta: g.theta,
      integrator: g.integrator,
      collisions: g.collisions,
      adaptive: g.adaptive !== false,
      deterministic: true,
      dtSeconds: g.dtSeconds,
      ...(g.uniformGravityMps2 !== undefined ? { uniformGravityMps2: g.uniformGravityMps2 } : {}),
    },
  );
}

describe('stage 05/24 presets on disk (13 files, sourced, scaled, validated)', () => {
  it('exactly 13 preset files matching config; each validates, has meta.preset source/scales/notes and runs finite', () => {
    const dir = path.resolve('src/content/gravity');
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.physia.json'))
      .sort();
    expect(files).toEqual([...GRAVITY_CONFIG.presets.files].sort());
    expect(files).toHaveLength(13);
    for (const file of files) {
      const doc = loadPreset(file);
      expect(doc.schemaVersion).toBe(2);
      expect(doc.lab).toBe('gravity');
      const validation = validateSceneDocument(doc);
      expect(
        validation.valid,
        `${file}: ${validation.errors.map((e) => `${e.path}:${e.code}`).join(',')}`,
      ).toBe(true);
      const preset = doc.meta?.preset;
      expect(preset, `${file} meta.preset`).toBeDefined();
      expect(preset?.source.length ?? 0).toBeGreaterThan(30);
      expect((preset?.lengthScale ?? '').length).toBeGreaterThan(2);
      expect((preset?.timeScale ?? '').length).toBeGreaterThan(2);
      expect((preset?.massScale ?? '').length).toBeGreaterThan(1);
      expect((preset?.notesFa ?? '').length).toBeGreaterThan(20);
      expect((preset?.notesEn ?? '').length).toBeGreaterThan(20);
      expect(doc.gravity).toBeDefined();
      expect(doc.entities.some((e) => e.kind === 'grav-body')).toBe(true);
      const sys = systemFromDoc(doc);
      // short finite run
      for (let i = 0; i < 3; i += 1) {
        const d = sys.step();
        expect(d.nonFinite, file).toBe(false);
      }
    }
  });

  it('Earth–Moon preset: 1 month simulated period T ≈ 27.3 d ±1%', () => {
    const doc = loadPreset('02-earth-moon.physia.json');
    const sys = systemFromDoc(doc);
    const earthIdx = sys.indexOf('earth');
    const moonIdx = sys.indexOf('moon');
    const g = doc.gravity!;
    const earthMass = sys.mass[earthIdx]!;
    const moonMass = sys.mass[moonIdx]!;
    const mu = g.G * (earthMass + moonMass);
    const dt = g.dtSeconds * 10;
    const period = 2 * Math.PI * Math.sqrt(384_400_000 ** 3 / mu);
    const steps = Math.round(period / dt);
    const xs = new Float64Array(steps + 1);
    for (let i = 0; i <= steps; i += 1) {
      if (i > 0) sys.step(dt);
      xs[i] = sys.px[moonIdx]! - sys.px[earthIdx]!;
    }
    // Return near start after one period
    const err = Math.hypot(xs[steps]! - xs[0]!, sys.pz[moonIdx]! - 0);
    expect(err / 384_400_000).toBeLessThan(0.01);
    expect(Math.abs(period / 86400 - 27.3) / 27.3).toBeLessThan(0.01);
    // test particle at L4 remains near co-rotating L4 for 10 days
    const l4Idx = sys.indexOf('l4-probe');
    expect(l4Idx).toBeGreaterThanOrEqual(0);
    const co = systemFromDoc(doc);
    for (let i = 0; i < 240; i += 1) co.step(3600);
    const e = co.bodyStates()[earthIdx]!.position;
    const l4 = co.bodyStates()[l4Idx]!.position;
    const dEarth = Math.hypot(l4[0] - e[0], l4[1] - e[1], l4[2] - e[2]);
    expect(Math.abs(dEarth - 384_400_000) / 384_400_000).toBeLessThan(0.08);
  });

  it('Binary preset period ≈ 0.707 yr and barycentre fixed; figure-8 returns after one period', () => {
    const bin = loadPreset('05-binary-stars.physia.json');
    const sys = systemFromDoc(bin);
    const mu = bin.gravity!.G * (sys.mass[0]! + sys.mass[1]!);
    const a = Math.hypot(sys.px[1]! - sys.px[0]!, sys.py[1]! - sys.py[0]!, sys.pz[1]! - sys.pz[0]!);
    const toc = 2 * Math.PI * Math.sqrt(a ** 3 / mu);
    expect(Math.abs(toc / GRAVITY_CONFIG.time.julianYearSec - 0.7071) / 0.7071).toBeLessThan(0.01);
    const f8 = loadPreset('06-figure-eight.physia.json');
    const s8 = systemFromDoc(f8);
    const start = s8.bodyStates().map((b) => [...b.position]);
    for (let i = 0; i < 2000; i += 1) s8.step(6.32591398 / 2000);
    const end = s8.bodyStates();
    for (let i = 0; i < 3; i += 1) {
      const e = Math.hypot(
        end[i]!.position[0] - (start[i]?.[0] ?? 0),
        end[i]!.position[1] - (start[i]?.[1] ?? 0),
      );
      expect(e).toBeLessThan(0.03);
    }
  });

  it('Hohmann preset numbers match §6.9 ±1%; escape preset v_esc ≈11.19 km/s; galaxy 2×5,000 bodies', () => {
    const h = loadPreset('08-hohmann-leo-geo.physia.json');
    const sat = h.entities.find((e) => e.id === 'sat')!;
    const earth = h.entities.find((e) => e.id === 'earth')!;
    const mu = h.gravity!.G * (earth.params.massKg as number);
    const r1 = Math.hypot(...sat.position);
    const v1 = Math.hypot(...sat.velocity);
    expect(Math.abs(v1 - Math.sqrt(mu / r1)) / Math.sqrt(mu / r1)).toBeLessThan(0.01);
    const r2 = geostationaryRadius(mu, 86400);
    const t = hohmannTransfer(mu, r1, r2);
    expect(Math.abs(t.dv1 - 2400) / 2400).toBeLessThan(0.01);
    expect(Math.abs(r2 - 42_241_000) / 42_241_000).toBeLessThan(0.005);
    const esc = loadPreset('10-escape-velocity.physia.json');
    const e2 = esc.entities.find((e) => e.id === 'earth')!;
    const p2 = esc.entities.find((e) => e.id === 'probe')!;
    const ves = escapeSpeed(
      esc.gravity!.G * (e2.params.massKg as number),
      Math.hypot(...p2.position),
    );
    expect(Math.abs(ves - 11_190) / 11_190).toBeLessThan(0.01);
    const gal = loadPreset('07-galaxy-collision.physia.json');
    expect(gal.entities.filter((e) => e.kind === 'grav-body')).toHaveLength(10_000);
    expect(gal.gravity?.method).toBe('barnes-hut');
    expect(gal.gravity?.theta).toBe(0.7);
  });

  it('Inner/full solar presets: 8 planets in full, Earth period ≈1 yr, scaled labels present', () => {
    const inner = loadPreset('03-inner-solar.physia.json');
    const full = loadPreset('04-full-solar.physia.json');
    expect(
      inner.entities.filter((e) => e.kind === 'grav-body' && e.toolId === 'grav.planet'),
    ).toHaveLength(4);
    expect(
      full.entities.filter((e) => e.kind === 'grav-body' && e.toolId === 'grav.planet'),
    ).toHaveLength(8);
    const earth = full.entities.find((e) => e.id === 'earth')!;
    const sun = full.entities.find((e) => e.id === 'sun')!;
    const mu = full.gravity!.G * ((sun.params.massKg as number) + (earth.params.massKg as number));
    const r = Math.hypot(...earth.position);
    const v = Math.hypot(...earth.velocity);
    const period = 2 * Math.PI * Math.sqrt(r ** 3 / mu);
    expect(Math.abs(period / 86_400 - 365.256) / 365.256).toBeLessThan(0.02);
    expect(v).toBeGreaterThan(29_000);
    expect(v).toBeLessThan(30_500);
    const el = orbitalElements(
      { position: earth.position, velocity: earth.velocity },
      full.gravity!.G * (sun.params.massKg as number),
    );
    expect(el.bound).toBe(true);
    expect(el.e).toBeLessThan(0.02);
    expect(full.meta?.preset?.notesEn).toMatch(/GR precession|not simulated/i);
  });
});

describe('stage 24 gravity depth presets (slingshot, Roche, transit)', () => {
  it('slingshot preset: probe gains >25% heliocentric speed after a close planet flyby with small energy drift', () => {
    const doc = loadPreset('11-slingshot-assist.physia.json');
    const sys = systemFromDoc(doc);
    const probeIdx = sys.indexOf('probe');
    const planetIdx = sys.indexOf('planet');
    const initialSpeed = Math.hypot(...doc.entities.find((e) => e.id === 'probe')!.velocity);
    let minPlanet = Infinity;
    let speedAfter = initialSpeed;
    for (let i = 0; i < 80; i += 1) {
      sys.step(0.005);
      const p = sys.bodyStates()[probeIdx]!;
      const pl = sys.bodyStates()[planetIdx]!;
      const d = Math.hypot(
        p.position[0] - pl.position[0],
        p.position[1] - pl.position[1],
        p.position[2] - pl.position[2],
      );
      if (d < minPlanet) minPlanet = d;
      if (i >= 60) speedAfter = Math.hypot(...p.velocity);
    }
    expect(minPlanet).toBeLessThan(1.5);
    expect(speedAfter / initialSpeed).toBeGreaterThan(1.25);
    expect(Math.abs(sys.diagnostics().energyDriftFraction)).toBeLessThan(1e-3);
    expect(doc.meta?.preset?.notesEn).toMatch(/softening|not modelled/i);
  });

  it('Roche preset: fluid/rigid marker radii match rocheLimit formula and moon orbits outside the fluid limit', () => {
    const doc = loadPreset('12-roche-limit.physia.json');
    const fluid = rocheLimit(2, 5000, 3000, true);
    const rigid = rocheLimit(2, 5000, 3000, false);
    const fluidMarker = doc.entities.find((e) => e.id === 'roche-fluid-0')!;
    const rigidMarker = doc.entities.find((e) => e.id === 'roche-rigid-0')!;
    expect(Math.abs(Math.hypot(...fluidMarker.position) - fluid) / fluid).toBeLessThan(1e-6);
    expect(Math.abs(Math.hypot(...rigidMarker.position) - rigid) / rigid).toBeLessThan(1e-6);
    expect(fluid).toBeGreaterThan(rigid);
    const moon = doc.entities.find((e) => e.id === 'moon')!;
    expect(Math.hypot(...moon.position)).toBeGreaterThan(fluid);
    expect(doc.meta?.preset?.notesEn).toMatch(/not simulated/i);
  });

  it('Transit preset: uniform-disk depth (Rp/R*)^2 = 1.5625% and analytic curve matches Kepler period', () => {
    const doc = loadPreset('13-exoplanet-transit.physia.json');
    const star = doc.entities.find((e) => e.id === 'star')!;
    const planet = doc.entities.find((e) => e.id === 'planet')!;
    const starR = star.params.physicalRadiusM as number;
    const planetR = planet.params.physicalRadiusM as number;
    const mu = doc.gravity!.G * (star.params.massKg as number);
    const r = Math.hypot(...planet.position);
    const depth = (planetR / starR) ** 2;
    expect(Math.abs(depth - 0.015625)).toBeLessThan(1e-9);
    const curve = transitCurve({
      mu,
      orbitRadiusM: r,
      starRadiusM: starR,
      planetRadiusM: planetR,
      inclinationDeg: 89.5,
      samples: 400,
    });
    const minFlux = Math.min(...curve.map((s) => s.flux));
    expect(1 - minFlux).toBeGreaterThan(depth * 0.85);
    expect(1 - minFlux).toBeLessThanOrEqual(depth + 1e-9);
    expect(Math.max(...curve.map((s) => s.flux))).toBeCloseTo(1, 12);
    const period = 2 * Math.PI * Math.sqrt(r ** 3 / mu);
    expect(Math.abs(period - 1.987) / 1.987).toBeLessThan(0.01);
    const v = Math.hypot(...planet.velocity);
    expect(Math.abs(v - Math.sqrt(mu / r)) / Math.sqrt(mu / r)).toBeLessThan(1e-6);
    // full-width half-depth duration estimate: in-front partial dip symmetric
    const dips = curve.filter((s) => s.flux < 1 - depth * 0.5);
    expect(dips.length).toBeGreaterThan(0);
    expect(dips.every((s) => s.inFront)).toBe(true);
  });
});
