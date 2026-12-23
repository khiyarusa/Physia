import { describe, expect, it } from 'vitest';
import { projectileSummary } from '../../../src/physics/projectile';

const g = 9.81;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

function relativeError(actual: number, expected: number): number {
  return Math.abs(actual - expected) / Math.abs(expected);
}

describe('V01 — MEC-03 projectile range, apex, flight time', () => {
  // deep/12 §12 V01: v0=20 m/s, θ=45°, level; R=40.77 m, H=10.19 m, T=2.884 s ±1.5%
  const summary = projectileSummary({ v0: 20, angleRad: toRadians(45), g });

  it('matches range R=40.77 m within ±1.5%', () => {
    expect(relativeError(summary.rangeM, 40.77)).toBeLessThanOrEqual(0.015);
  });

  it('matches apex H=10.19 m within ±1.5%', () => {
    expect(relativeError(summary.apexM, 10.19)).toBeLessThanOrEqual(0.015);
  });

  it('matches flight time T=2.884 s within ±1.5%', () => {
    expect(relativeError(summary.flightTimeS, 2.884)).toBeLessThanOrEqual(0.015);
  });
});

describe('V02 — MEC-03 complementary angles give equal range', () => {
  it('θ=30° and θ=60° both give 35.31 m and differ by <0.5%', () => {
    const a = projectileSummary({ v0: 20, angleRad: toRadians(30), g });
    const b = projectileSummary({ v0: 20, angleRad: toRadians(60), g });
    expect(relativeError(a.rangeM, 35.31)).toBeLessThanOrEqual(0.015);
    expect(relativeError(b.rangeM, 35.31)).toBeLessThanOrEqual(0.015);
    const pairDiff = Math.abs(a.rangeM - b.rangeM) / a.rangeM;
    expect(pairDiff).toBeLessThan(0.005);
  });
});

describe('projectile extreme input guards', () => {
  it('refuses non-positive gravity instead of dividing by zero', () => {
    expect(() => projectileSummary({ v0: 20, angleRad: 1, g: 0 })).toThrow(RangeError);
  });

  it('refuses NaN input', () => {
    expect(() => projectileSummary({ v0: Number.NaN, angleRad: 1, g })).toThrow(RangeError);
  });
});
