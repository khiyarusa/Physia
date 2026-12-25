import { WAVES_CONFIG } from '../../config/waves';
import { findFringePeaks, type FringeReading } from './fringe';
import { prismDeviationAnalytic, refractiveIndex, thinLensImage } from './optics';
import type { SceneDocument } from '../ir';
import type { WaveDiagnostics } from './solver';

export function fringeBandForDoc(
  doc: SceneDocument,
  diag: WaveDiagnostics | null,
  probeX: number,
): readonly [number, number] {
  const cfg = doc.wave?.tank;
  const sizeM = diag?.tank?.sizeM ?? cfg?.sizeM ?? 4;
  const srcs = cfg?.sources ?? [];
  const a = srcs[0];
  const b = srcs[1];
  const yc = a && b ? (a.yM + b.yM) / 2 : sizeM / 2;
  let half = Math.min(0.8, sizeM * 0.25);
  if (a && b && a.frequencyHz > 0) {
    const c = diag?.tank?.waveSpeedMps ?? cfg?.waveSpeedMps ?? 0.4;
    const lambda = c / a.frequencyHz;
    const L = Math.max(0.1, probeX - a.xM);
    const d = Math.max(1e-6, Math.abs(a.yM - b.yM));
    half = Math.min(sizeM / 2 - 0.1, Math.max(0.2, 1.25 * ((lambda * L) / d)));
  }
  return [yc - half, yc + half] as const;
}
export function tankFringe(
  diag: WaveDiagnostics | null,
  xM: number,
  y0M: number,
  y1M: number,
): FringeReading | null {
  const tank = diag?.tank;
  if (!tank) return null;
  const n = tank.gridSize;
  const samples = 201;
  const profile: number[] = [];
  for (let i = 0; i < samples; i += 1) {
    const frac = i / (samples - 1);
    const y = y0M + (y1M - y0M) * frac;
    const gx = Math.max(0, Math.min(n - 1.001, xM / tank.cellM));
    const gy = Math.max(0, Math.min(n - 1.001, y / tank.cellM));
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const ix1 = Math.min(n - 1, ix + 1);
    const iy1 = Math.min(n - 1, iy + 1);
    const a = tank.avgIntensity[iy * n + ix] ?? 0;
    const b = tank.avgIntensity[iy * n + ix1] ?? 0;
    const c = tank.avgIntensity[iy1 * n + ix] ?? 0;
    const d = tank.avgIntensity[iy1 * n + ix1] ?? 0;
    profile.push((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy);
  }
  const w = 6;
  const smooth = profile.map((_, i) => {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(profile.length - 1, i + w); k += 1) {
      sum += profile[k] ?? 0;
      count += 1;
    }
    return sum / count;
  });
  const r = findFringePeaks(smooth, y0M, y1M, {
    minSpacingM: 2 * tank.cellM,
    minFraction: 0.45,
  });
  return r.peakCount >= 2 && r.spacingM > 0 ? r : null;
}

export interface LensReading {
  readonly lensId: string;
  readonly lensX: number;
  readonly focalM: number;
  readonly objectX: number;
  readonly objectY: number;
  readonly dObjectM: number;
  readonly formulaDImageM: number;
  readonly formulaM: number;
  readonly infinite: boolean;
  readonly virtual: boolean;
  readonly measuredDImageM: number | null;
  readonly measuredM: number | null;
  readonly errorDi: number | null;
  readonly errorM: number | null;
}

export function lensReading(diag: WaveDiagnostics | null): LensReading | null {
  const optics = diag?.optics;
  if (!optics) return null;
  const lens = optics.components.find((c) => c.kind === 'lens');
  const obj = optics.components.find((c) => c.kind === 'source' || c.kind === 'laser');
  if (!lens || !obj) return null;
  const focalM = lens.focalM ?? WAVES_CONFIG.optics.defaultFocalM;
  const dObjectM = lens.xM - obj.xM;
  const formula = thinLensImage(focalM, dObjectM);
  // outgoing rays start at lens x; intersect extreme slope pair to measure focus
  const outSegs = optics.segments.filter(
    (s) => Math.abs(s.x1 - lens.xM) < 1e-4 && Math.abs(s.x2 - s.x1) > 1e-5,
  );
  let measuredDImageM: number | null = null;
  let measuredM: number | null = null;
  if (outSegs.length >= 2) {
    const sorted = [...outSegs].sort((a, b) => a.y1 - b.y1);
    const a = sorted[0]!;
    const b = sorted[sorted.length - 1]!;
    const ma = (a.y2 - a.y1) / (a.x2 - a.x1);
    const mb = (b.y2 - b.y1) / (b.x2 - b.x1);
    if (Math.abs(ma - mb) > 1e-7) {
      const x = (b.y1 - a.y1 + ma * a.x1 - mb * b.x1) / (ma - mb);
      const y = a.y1 + ma * (x - a.x1);
      measuredDImageM = x - lens.xM;
      measuredM = obj.yM !== 0 ? y / obj.yM : null;
    }
  }
  return {
    lensId: lens.id,
    lensX: lens.xM,
    focalM,
    objectX: obj.xM,
    objectY: obj.yM,
    dObjectM,
    formulaDImageM: formula.dImageM,
    formulaM: formula.magnification,
    infinite: formula.infinite,
    virtual: formula.virtual,
    measuredDImageM,
    measuredM,
    errorDi:
      measuredDImageM !== null && Number.isFinite(formula.dImageM) && formula.dImageM !== 0
        ? (measuredDImageM - formula.dImageM) / Math.abs(formula.dImageM)
        : null,
    errorM:
      measuredM !== null && Number.isFinite(formula.magnification) && formula.magnification !== 0
        ? (measuredM - formula.magnification) / Math.abs(formula.magnification)
        : null,
  };
}

export interface PrismReading {
  readonly readings: readonly { readonly nm: number; readonly deviationDeg: number }[];
  readonly redDeg: number;
  readonly blueDeg: number;
  readonly spreadDeg: number;
  readonly cauchyRed: number;
  readonly cauchyBlue: number;
  readonly cauchySpreadDeg: number;
  readonly orderOk: boolean;
}

export function prismReading(diag: WaveDiagnostics | null): PrismReading | null {
  const optics = diag?.optics;
  if (!optics) return null;
  const wavelengths = WAVES_CONFIG.optics.prism.wavelengthsNm;
  const readings: { nm: number; deviationDeg: number }[] = [];
  for (const nm of wavelengths) {
    const segs = optics.segments.filter((s) => s.wavelengthNm === nm);
    const last = segs[segs.length - 1];
    if (!last) continue;
    const angle = Math.atan2(last.y2 - last.y1, last.x2 - last.x1);
    readings.push({ nm, deviationDeg: (angle * 180) / Math.PI });
  }
  const red = readings.find((r) => r.nm === 700);
  const blue = readings.find((r) => r.nm === 400);
  if (!red || !blue) return null;
  const cauchyRed = prismDeviationAnalytic(refractiveIndex('crown', 700), 45, 22.5);
  const cauchyBlue = prismDeviationAnalytic(refractiveIndex('crown', 400), 45, 22.5);
  return {
    readings,
    redDeg: Math.abs(red.deviationDeg),
    blueDeg: Math.abs(blue.deviationDeg),
    spreadDeg: Math.abs(Math.abs(blue.deviationDeg) - Math.abs(red.deviationDeg)),
    cauchyRed: Math.abs(cauchyRed.deviationDeg),
    cauchyBlue: Math.abs(cauchyBlue.deviationDeg),
    cauchySpreadDeg: Math.abs(Math.abs(cauchyBlue.deviationDeg) - Math.abs(cauchyRed.deviationDeg)),
    orderOk: Math.abs(red.deviationDeg) < Math.abs(blue.deviationDeg),
  };
}
