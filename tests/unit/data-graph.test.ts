import { describe, expect, it } from 'vitest';
import {
  autoView,
  cursorValues,
  graphSummary,
  invertAxis,
  logTicks,
  nearestSample,
  scaleAxis,
  selectionStatsRange,
} from '../../src/data/graph-view';
import type { SeriesData } from '../../src/data/recorder';

function series(t: number[], v: number[], id = 's'): SeriesData {
  return {
    id,
    probeId: id,
    label: 's',
    quantity: 'body.y',
    targetId: 'ball',
    unit: 'm',
    dimension: [1, 0, 0, 0, 0],
    t: Float64Array.from(t),
    v: Float64Array.from(v),
    uncertainty: null,
    gaps: [],
    samplePeriod: 1 / 60,
    effectivePeriod: 1 / 60,
    source: 'recorded',
    colorToken: '#38bdf8',
  };
}

describe('stage 12 graph-view pure helpers', () => {
  it('autoView clips non-positive values on log axes and reports counts honestly', () => {
    const s = series([0, 1, 2, 3, 4], [0, -2, 5, 10, 20]);
    const linear = autoView([s]);
    expect(linear.clippedX).toBe(0);
    expect(linear.clippedY).toBe(0);
    expect(linear.yMin).toBeLessThan(-2);
    expect(linear.yMax).toBeGreaterThan(20);
    const log = autoView([s], { logY: true });
    expect(log.clippedY).toBe(2);
    expect(log.yMin).toBeGreaterThan(0);
    const logX = autoView([s], { logX: true });
    expect(logX.clippedX).toBe(1);
  });

  it('log ticks cover powers of ten and stay bounded', () => {
    const ticks = logTicks(0.5, 500, 8);
    expect(ticks).toContain(1);
    expect(ticks).toContain(10);
    expect(ticks).toContain(100);
    expect(ticks.length).toBeLessThanOrEqual(10);
    expect(logTicks(-1, 10)).toEqual([]);
  });

  it('scaleAxis/invertAxis round-trip in linear and log modes and reject non-positive logs', () => {
    for (const x of [-2, 0, 3.5, 10]) {
      const f = scaleAxis(x, -5, 10, false)!;
      expect(invertAxis(f, -5, 10, false)).toBeCloseTo(x, 12);
    }
    for (const x of [0.01, 0.5, 2, 100]) {
      const f = scaleAxis(x, 0.001, 1000, true)!;
      expect(invertAxis(f, 0.001, 1000, true)).toBeCloseTo(x, 9);
    }
    expect(scaleAxis(0, 0.1, 10, true)).toBeNull();
  });

  it('nearestSample, cursorValues and graphSummary reflect real sample data with interpolation flag', () => {
    const s = series([0, 0.1, 0.2, 0.3], [1, 2, 3, 4]);
    expect(nearestSample(s, 0.14)?.v).toBe(2);
    expect(nearestSample(s, 0.16)?.v).toBe(3);
    const values = cursorValues([s], 0.14);
    expect(values[0]!.value).toBe(2);
    expect(values[0]!.interpolated).toBe(true);
    const summary = graphSummary(s);
    expect(summary.n).toBe(4);
    expect(summary.start).toBe(1);
    expect(summary.end).toBe(4);
    expect(summary.min).toBe(1);
    expect(summary.max).toBe(4);
    expect(summary.rising).toBe(true);
    expect(selectionStatsRange(3, 1)).toEqual([1, 3]);
    expect(graphSummary(series([0, 1], [Number.NaN, Number.NaN])).n).toBe(0);
  });
});
