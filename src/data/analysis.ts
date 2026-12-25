import { DATA_CONFIG, type FitModelId } from '../config/data';
import { getQuantity, type Dimension } from './quantities';
import type { RecordingSession, SeriesData } from './recorder';

export interface Stats {
  readonly n: number;
  readonly mean: number;
  readonly median: number;
  readonly min: number;
  readonly max: number;
  readonly stddev: number;
  readonly rms: number;
}

export function finiteSamples(
  series: Pick<SeriesData, 't' | 'v'>,
  range?: readonly [number, number],
): { readonly t: number[]; readonly v: number[] } {
  const t: number[] = [];
  const v: number[] = [];
  for (let i = 0; i < series.t.length; i += 1) {
    const ti = series.t[i]!;
    const vi = series.v[i]!;
    if (!Number.isFinite(ti) || !Number.isFinite(vi)) continue;
    if (range && (ti < range[0] || ti > range[1])) continue;
    t.push(ti);
    v.push(vi);
  }
  return { t, v };
}

export function computeStats(values: readonly number[]): Stats {
  const finite = values.filter((v) => Number.isFinite(v));
  const n = finite.length;
  if (n === 0) {
    return {
      n: 0,
      mean: Number.NaN,
      median: Number.NaN,
      min: Number.NaN,
      max: Number.NaN,
      stddev: Number.NaN,
      rms: Number.NaN,
    };
  }
  const sorted = [...finite].sort((a, b) => a - b);
  let sum = 0;
  let sum2 = 0;
  for (const v of finite) {
    sum += v;
    sum2 += v * v;
  }
  const mean = sum / n;
  const variance = n > 1 ? Math.max(0, (sum2 - n * mean * mean) / (n - 1)) : 0;
  const median = n % 2 === 1 ? sorted[(n - 1) / 2]! : 0.5 * (sorted[n / 2 - 1]! + sorted[n / 2]!);
  return {
    n,
    mean,
    median,
    min: sorted[0]!,
    max: sorted[n - 1]!,
    stddev: Math.sqrt(variance),
    rms: Math.sqrt(sum2 / n),
  };
}

export function seriesStats(
  series: Pick<SeriesData, 't' | 'v'>,
  range?: readonly [number, number],
): Stats {
  return computeStats(finiteSamples(series, range).v);
}

export interface FitResult {
  readonly ok: boolean;
  readonly model: FitModelId;
  readonly params: readonly number[];
  readonly paramStdErr: readonly number[];
  readonly r2: number;
  readonly rmse: number;
  readonly n: number;
  readonly range: readonly [number, number];
  readonly warnings: readonly string[];
  readonly predict: ((x: number) => number) | null;
}

type ModelFn = (params: readonly number[], x: number) => number;

const MODEL_FNS: Readonly<Record<FitModelId, ModelFn>> = {
  linear: (p, x) => p[0]! + p[1]! * x,
  quadratic: (p, x) => p[0]! + p[1]! * x + p[2]! * x * x,
  exponential: (p, x) => p[0]! * Math.exp(p[1]! * x),
  power: (p, x) => p[0]! * Math.pow(x, p[1]!),
  sine: (p, x) => p[0]! + p[1]! * Math.sin(p[2]! * x + p[3]!),
};

function failed(model: FitModelId, warning: string, n = 0): FitResult {
  return {
    ok: false,
    model,
    params: [],
    paramStdErr: [],
    r2: Number.NaN,
    rmse: Number.NaN,
    n,
    range: [0, 0],
    warnings: [warning],
    predict: null,
  };
}

function solveLinearSystem(
  a: readonly (readonly number[])[],
  b: readonly number[],
): number[] | null {
  const n = b.length;
  const m = a.map((row) => [...row]);
  const x = [...b];
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    let max = Math.abs(m[col]![col]!);
    for (let row = col + 1; row < n; row += 1) {
      const v = Math.abs(m[row]![col]!);
      if (v > max) {
        max = v;
        pivot = row;
      }
    }
    if (!(max > 1e-30) || !Number.isFinite(max)) return null;
    if (pivot !== col) {
      const tmp = m[col]!;
      m[col] = m[pivot]!;
      m[pivot] = tmp;
      const tb = x[col]!;
      x[col] = x[pivot]!;
      x[pivot] = tb;
    }
    const diag = m[col]![col]!;
    for (let row = col + 1; row < n; row += 1) {
      const factor = m[row]![col]! / diag;
      if (factor === 0) continue;
      for (let k = col; k < n; k += 1) {
        m[row]![k] = m[row]![k]! - factor * m[col]![k]!;
      }
      x[row] = x[row]! - factor * x[col]!;
    }
  }
  const out = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let s = x[row]!;
    for (let col = row + 1; col < n; col += 1) s -= m[row]![col]! * out[col]!;
    out[row] = s / m[row]![row]!;
    if (!Number.isFinite(out[row]!)) return null;
  }
  return out;
}

function invertMatrix(a: readonly (readonly number[])[]): number[][] | null {
  const n = a.length;
  const aug: number[][] = a.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    let max = Math.abs(aug[col]![col]!);
    for (let row = col + 1; row < n; row += 1) {
      const v = Math.abs(aug[row]![col]!);
      if (v > max) {
        max = v;
        pivot = row;
      }
    }
    if (!(max > 1e-18) || !Number.isFinite(max)) return null;
    if (pivot !== col) {
      const tmp = aug[col]!;
      aug[col] = aug[pivot]!;
      aug[pivot] = tmp;
    }
    const diag = aug[col]![col]!;
    for (let k = 0; k < 2 * n; k += 1) aug[col]![k] = aug[col]![k]! / diag;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row]![col]!;
      if (factor === 0) continue;
      for (let k = 0; k < 2 * n; k += 1) aug[row]![k] = aug[row]![k]! - factor * aug[col]![k]!;
    }
  }
  return aug.map((row) => row.slice(n));
}

function fitStats(
  model: FitModelId,
  params: number[],
  xs: readonly number[],
  ys: readonly number[],
): FitResult {
  const fn = MODEL_FNS[model];
  const n = xs.length;
  let meanY = 0;
  for (const y of ys) meanY += y;
  meanY /= Math.max(1, n);
  let sse = 0;
  let sst = 0;
  for (let i = 0; i < n; i += 1) {
    const pred = fn(params, xs[i]!);
    const r = ys[i]! - pred;
    sse += r * r;
    sst += (ys[i]! - meanY) ** 2;
  }
  const r2 = sst > 0 ? 1 - sse / sst : 1;
  const rmse = Math.sqrt(sse / Math.max(1, n));
  const p = params.length;
  const warnings: string[] = [];
  const paramStdErr: number[] = [];
  const jtj = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  if (n > p) {
    for (let i = 0; i < n; i += 1) {
      const x = xs[i]!;
      const jac = new Array<number>(p).fill(0);
      for (let k = 0; k < p; k += 1) {
        const eps = DATA_CONFIG.fits.lmStepEps * Math.max(1, Math.abs(params[k]!));
        const pPlus = [...params];
        const pMinus = [...params];
        pPlus[k] = params[k]! + eps;
        pMinus[k] = params[k]! - eps;
        jac[k] = (fn(pPlus, x) - fn(pMinus, x)) / (2 * eps);
      }
      for (let a = 0; a < p; a += 1) {
        for (let b = 0; b < p; b += 1) jtj[a]![b] = jtj[a]![b]! + jac[a]! * jac[b]!;
      }
    }
    const covScale = sse / Math.max(1, n - p);
    const scales = new Array<number>(p).fill(1);
    for (let k = 0; k < p; k += 1) {
      const d = jtj[k]![k]!;
      scales[k] = d > 1e-30 ? 1 / Math.sqrt(d) : 1;
    }
    const scaled = jtj.map((row, a) => row.map((v, b) => v * scales[a]! * scales[b]!));
    const inv = invertMatrix(scaled);
    if (!inv) {
      warnings.push('data.fit.warn.singular');
      for (let k = 0; k < p; k += 1) paramStdErr.push(Number.NaN);
    } else {
      for (let k = 0; k < p; k += 1) {
        const cov = Math.max(0, inv[k]![k]! * scales[k]! * scales[k]!);
        const se = Math.sqrt(covScale * cov);
        paramStdErr.push(Number.isFinite(se) ? se : Number.NaN);
      }
    }
  } else {
    for (let k = 0; k < p; k += 1) paramStdErr.push(Number.NaN);
    warnings.push('data.fit.warn.fewPoints');
  }
  return {
    ok: true,
    model,
    params,
    paramStdErr,
    r2,
    rmse,
    n,
    range: [Math.min(...xs), Math.max(...xs)],
    warnings,
    predict: (x: number) => fn(params, x),
  };
}

function lmFit(
  model: FitModelId,
  initial: readonly number[],
  xs: readonly number[],
  ys: readonly number[],
): FitResult {
  const fn = MODEL_FNS[model];
  const n = xs.length;
  const p = initial.length;
  if (n <= p) return failed(model, 'data.fit.warn.fewPoints', n);
  let params = [...initial];
  const sseOf = (par: readonly number[]): number => {
    let s = 0;
    for (let i = 0; i < n; i += 1) {
      const pred = fn(par, xs[i]!);
      if (!Number.isFinite(pred)) return Number.POSITIVE_INFINITY;
      const r = ys[i]! - pred;
      s += r * r;
    }
    return s;
  };
  let sse = sseOf(params);
  if (!Number.isFinite(sse)) return failed(model, 'data.fit.warn.diverged', n);
  let lambda = 1e-3;
  const maxIter = DATA_CONFIG.fits.lmMaxIterations;
  for (let iter = 0; iter < maxIter; iter += 1) {
    const jtj = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const jtr = new Array<number>(p).fill(0);
    for (let i = 0; i < n; i += 1) {
      const x = xs[i]!;
      const r = ys[i]! - fn(params, x);
      const jac = new Array<number>(p).fill(0);
      for (let k = 0; k < p; k += 1) {
        const eps = DATA_CONFIG.fits.lmStepEps * Math.max(1, Math.abs(params[k]!));
        const pPlus = [...params];
        const pMinus = [...params];
        pPlus[k] = params[k]! + eps;
        pMinus[k] = params[k]! - eps;
        jac[k] = (fn(pPlus, x) - fn(pMinus, x)) / (2 * eps);
      }
      for (let a = 0; a < p; a += 1) {
        jtr[a] = jtr[a]! + jac[a]! * r;
        for (let b = 0; b < p; b += 1) jtj[a]![b] = jtj[a]![b]! + jac[a]! * jac[b]!;
      }
    }
    let accepted = false;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const damped = jtj.map((row, i) =>
        row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-18 : v)),
      );
      const delta = solveLinearSystem(damped, jtr);
      if (!delta) {
        lambda *= 10;
        continue;
      }
      const candidate = params.map((v, i) => v + delta[i]!);
      const nextSse = sseOf(candidate);
      if (nextSse < sse) {
        const rel = (sse - nextSse) / Math.max(1e-30, sse);
        params = candidate;
        sse = nextSse;
        lambda = Math.max(1e-12, lambda * 0.3);
        accepted = true;
        if (rel < DATA_CONFIG.fits.lmRelativeTolerance) {
          return fitStats(model, params, xs, ys);
        }
        break;
      }
      lambda *= 10;
    }
    if (!accepted) break;
  }
  return fitStats(model, params, xs, ys);
}

export function fitLinear(xs: readonly number[], ys: readonly number[]): FitResult {
  const n = xs.length;
  if (n < DATA_CONFIG.fits.minPointsLinear) return failed('linear', 'data.fit.warn.fewPoints', n);
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    sx += xs[i]!;
    sy += ys[i]!;
    sxx += xs[i]! * xs[i]!;
    sxy += xs[i]! * ys[i]!;
  }
  const denom = n * sxx - sx * sx;
  if (Math.abs(denom) < 1e-30) return failed('linear', 'data.fit.warn.singular', n);
  const m = (n * sxy - sx * sy) / denom;
  const b = (sy - m * sx) / n;
  return fitStats('linear', [b, m], [...xs], [...ys]);
}

export function fitQuadratic(xs: readonly number[], ys: readonly number[]): FitResult {
  const n = xs.length;
  if (n < DATA_CONFIG.fits.minPointsQuadratic)
    return failed('quadratic', 'data.fit.warn.fewPoints', n);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const xc = xs.map((x) => x - meanX);
  const s0 = n;
  const s1 = xc.reduce((a, b) => a + b, 0);
  const s2 = xc.reduce((a, b) => a + b * b, 0);
  const s3 = xc.reduce((a, b) => a + b ** 3, 0);
  const s4 = xc.reduce((a, b) => a + b ** 4, 0);
  let t0 = 0;
  let t1 = 0;
  let t2 = 0;
  for (let i = 0; i < n; i += 1) {
    t0 += ys[i]!;
    t1 += xc[i]! * ys[i]!;
    t2 += xc[i]! * xc[i]! * ys[i]!;
  }
  const sol = solveLinearSystem(
    [
      [s0, s1, s2],
      [s1, s2, s3],
      [s2, s3, s4],
    ],
    [t0, t1, t2],
  );
  if (!sol) return failed('quadratic', 'data.fit.warn.singular', n);
  const c = sol[0]!;
  const b = sol[1]!;
  const a = sol[2]!;
  // convert a(x-xm)^2 + b(x-xm) + c → A x² + B x + C
  const A = a;
  const B = b - 2 * a * meanX;
  const C = c - b * meanX + a * meanX * meanX;
  return fitStats('quadratic', [C, B, A], [...xs], [...ys]);
}

export function fitExponential(xs: readonly number[], ys: readonly number[]): FitResult {
  const n = xs.length;
  if (n < DATA_CONFIG.fits.minPointsExponential)
    return failed('exponential', 'data.fit.warn.fewPoints', n);
  if (ys.some((y) => !(y > 0))) return failed('exponential', 'data.fit.warn.positiveRequired', n);
  const lx = xs;
  const ly = ys.map((y) => Math.log(y));
  const lin = fitLinear(lx, ly);
  if (!lin.ok) return failed('exponential', 'data.fit.warn.singular', n);
  const A = Math.exp(lin.params[0]!);
  const k = lin.params[1]!;
  return lmFit('exponential', [A, k], xs, ys);
}

export function fitPower(xs: readonly number[], ys: readonly number[]): FitResult {
  const n = xs.length;
  if (n < DATA_CONFIG.fits.minPointsPower) return failed('power', 'data.fit.warn.fewPoints', n);
  if (xs.some((x) => !(x > 0)) || ys.some((y) => !(y > 0))) {
    return failed('power', 'data.fit.warn.positiveRequired', n);
  }
  const lin = fitLinear(
    xs.map((x) => Math.log(Math.abs(x))),
    ys.map((y) => Math.log(y)),
  );
  if (!lin.ok) return failed('power', 'data.fit.warn.singular', n);
  return lmFit('power', [Math.exp(lin.params[0]!), lin.params[1]!], xs, ys);
}

export function fitSine(xs: readonly number[], ys: readonly number[]): FitResult {
  const n = xs.length;
  if (n < DATA_CONFIG.fits.minPointsSine) return failed('sine', 'data.fit.warn.fewPoints', n);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const span = xMax - xMin;
  if (!(span > 0)) return failed('sine', 'data.fit.warn.singular', n);
  let meanY = 0;
  for (const y of ys) meanY += y;
  meanY /= n;
  let bestFreq = 1 / span;
  let bestAmp = -1;
  let bestSin = 0;
  let bestCos = 0;
  const grid = 400;
  const minFreq = 1 / (2 * span);
  const maxFreq = Math.min(DATA_CONFIG.fits.sineMaxFrequencyHz, 50 / Math.max(span, 1e-6));
  for (let g = 0; g <= grid; g += 1) {
    const freq = minFreq + ((maxFreq - minFreq) * g) / grid;
    const omega = 2 * Math.PI * freq;
    let sc = 0;
    let ss = 0;
    for (let i = 0; i < n; i += 1) {
      const phase = omega * (xs[i]! - xMin);
      const dy = ys[i]! - meanY;
      sc += dy * Math.cos(phase);
      ss += dy * Math.sin(phase);
    }
    const amp = Math.hypot(sc, ss) * (2 / n);
    if (amp > bestAmp) {
      bestAmp = amp;
      bestFreq = freq;
      bestSin = ss;
      bestCos = sc;
    }
  }
  const omega0 = 2 * Math.PI * bestFreq;
  const phi0 = Math.atan2(bestCos, bestSin) - omega0 * xMin;
  const A0 = Math.max(1e-9, Math.hypot(bestSin, bestCos) * (2 / n));
  return lmFit('sine', [meanY, A0, omega0, phi0], xs, ys);
}

export function fitSeries(
  model: FitModelId,
  series: Pick<SeriesData, 't' | 'v'>,
  range?: readonly [number, number],
): FitResult {
  const s = finiteSamples(series, range);
  switch (model) {
    case 'linear':
      return fitLinear(s.t, s.v);
    case 'quadratic':
      return fitQuadratic(s.t, s.v);
    case 'exponential':
      return fitExponential(s.t, s.v);
    case 'power':
      return fitPower(s.t, s.v);
    case 'sine':
      return fitSine(s.t, s.v);
  }
}

export function fitEquationText(fit: FitResult, xLabel = 't'): string {
  if (!fit.ok || fit.params.length === 0) return '';
  const p = fit.params;
  const n = (v: number, digits = 4) => {
    if (!Number.isFinite(v)) return '—';
    if (Math.abs(v) < 1e-4 && v !== 0) return v.toExponential(3);
    return v.toFixed(digits);
  };
  switch (fit.model) {
    case 'linear':
      return `y(${xLabel}) = ${n(p[1]!)}·${xLabel} + ${n(p[0]!)}`;
    case 'quadratic':
      return `y(${xLabel}) = ${n(p[2]!)}·${xLabel}² + ${n(p[1]!)}·${xLabel} + ${n(p[0]!)}`;
    case 'exponential':
      return `y(${xLabel}) = ${n(p[0]!)}·exp(${n(p[1]!)}·${xLabel})`;
    case 'power':
      return `y(${xLabel}) = ${n(p[0]!)}·${xLabel}^${n(p[1]!)}`;
    case 'sine': {
      const freq = p[2]! / (2 * Math.PI);
      return `y(${xLabel}) = ${n(p[0]!)} + ${n(p[1]!)}·sin(2π·${n(freq)}·${xLabel} + ${n(p[3]!)})`;
    }
  }
}

export function fitVerdict(r2: number): 'veryGood' | 'roughly' | 'poorly' {
  if (!Number.isFinite(r2)) return 'poorly';
  if (r2 >= DATA_CONFIG.graph.r2VeryGood) return 'veryGood';
  if (r2 >= DATA_CONFIG.graph.r2Roughly) return 'roughly';
  return 'poorly';
}

export function derivativeCentral(
  t: readonly number[],
  v: readonly number[],
): { readonly t: number[]; readonly v: number[] } {
  const outT: number[] = [];
  const outV: number[] = [];
  const n = t.length;
  let start = -1;
  for (let i = 0; i <= n; i += 1) {
    const good = i < n && Number.isFinite(t[i]!) && Number.isFinite(v[i]!);
    if (good && start < 0) start = i;
    if (!good && start >= 0) {
      const end = i - 1;
      for (let k = start; k <= end; k += 1) {
        let d: number;
        if (k === start && k === end) d = Number.NaN;
        else if (k === start) d = (v[k + 1]! - v[k]!) / (t[k + 1]! - t[k]!);
        else if (k === end) d = (v[k]! - v[k - 1]!) / (t[k]! - t[k - 1]!);
        else d = (v[k + 1]! - v[k - 1]!) / (t[k + 1]! - t[k - 1]!);
        outT.push(t[k]!);
        outV.push(d);
      }
      start = -1;
    }
  }
  return { t: outT, v: outV };
}

export function integralTrapezoid(
  t: readonly number[],
  v: readonly number[],
): { readonly t: number[]; readonly v: number[] } {
  const out: number[] = [];
  const times: number[] = [];
  let acc = 0;
  for (let i = 0; i < t.length; i += 1) {
    if (i > 0) {
      const dt = t[i]! - t[i - 1]!;
      if (Number.isFinite(dt) && Number.isFinite(v[i]!) && Number.isFinite(v[i - 1]!)) {
        acc += 0.5 * (v[i]! + v[i - 1]!) * dt;
      } else {
        acc = Number.NaN;
      }
    }
    times.push(t[i]!);
    out.push(acc);
  }
  return { t: times, v: out };
}

export function smoothMovingAverage(v: readonly number[], window: number): number[] {
  const w = Math.max(1, Math.floor(window));
  const out = new Array<number>(v.length);
  for (let i = 0; i < v.length; i += 1) {
    if (!Number.isFinite(v[i]!)) {
      out[i] = Number.NaN;
      continue;
    }
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(v.length - 1, i + w); k += 1) {
      if (Number.isFinite(v[k]!)) {
        sum += v[k]!;
        count += 1;
      }
    }
    out[i] = count > 0 ? sum / count : Number.NaN;
  }
  return out;
}

export function savgolSmooth(v: readonly number[], window: number, polyOrder = 2): number[] {
  const wRaw = Math.max(3, Math.floor(window));
  const w = wRaw % 2 === 1 ? wRaw : wRaw + 1;
  const odd = Math.max(w, polyOrder + 2 + ((polyOrder + 2) % 2 === 0 ? 1 : 0));
  const half = (odd - 1) / 2;
  const degree = Math.max(0, Math.min(polyOrder, half));
  const out = new Array<number>(v.length).fill(Number.NaN);
  for (let i = 0; i < v.length; i += 1) {
    if (!Number.isFinite(v[i]!)) continue;
    const localHalf = Math.min(half, i, v.length - 1 - i);
    const xs: number[] = [];
    const ys: number[] = [];
    for (let k = -localHalf; k <= localHalf; k += 1) {
      const idx = i + k;
      if (idx >= 0 && idx < v.length && Number.isFinite(v[idx]!)) {
        xs.push(k);
        ys.push(v[idx]!);
      }
    }
    if (xs.length <= degree) {
      out[i] = v[i]!;
      continue;
    }
    const p = degree + 1;
    const ata = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const atb = new Array<number>(p).fill(0);
    for (let r = 0; r < xs.length; r += 1) {
      const x = xs[r]!;
      const powers = Array.from({ length: p }, (_, j) => x ** j);
      for (let a = 0; a < p; a += 1) {
        atb[a] = atb[a]! + powers[a]! * ys[r]!;
        for (let b = 0; b < p; b += 1) ata[a]![b] = ata[a]![b]! + powers[a]! * powers[b]!;
      }
    }
    const coeff = solveLinearSystem(ata, atb);
    out[i] = coeff ? coeff[0]! : v[i]!;
  }
  return out;
}

export function thresholdCrossings(
  t: readonly number[],
  v: readonly number[],
  threshold: number,
): { readonly t: number; readonly label: string }[] {
  const out: { t: number; label: string }[] = [];
  for (let i = 1; i < t.length; i += 1) {
    const a = v[i - 1]! - threshold;
    const b = v[i]! - threshold;
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if ((a < 0 && b >= 0) || (a > 0 && b <= 0)) {
      const frac = a === b ? 0 : -a / (b - a);
      const tc = t[i - 1]! + frac * (t[i]! - t[i - 1]!);
      out.push({
        t: tc,
        label: `threshold ${threshold} crossing (interpolated)`,
      });
    }
  }
  return out;
}

/** Min/max bucket decimation preserving spikes: ≤2 points per pixel column. */
export function decimateMinMax(
  t: ArrayLike<number>,
  v: ArrayLike<number>,
  widthPx: number,
  range?: readonly [number, number],
): { readonly t: number[]; readonly v: number[] } {
  const n = t.length;
  const cols = Math.max(1, Math.floor(widthPx));
  if (n === 0) return { t: [], v: [] };
  const xMin = range ? range[0] : t[0]!;
  const xMax = range ? range[1] : t[n - 1]!;
  const span = Math.max(1e-12, xMax - xMin);
  const outT: number[] = [];
  const outV: number[] = [];
  let bucket = -1;
  let minV = Number.NaN;
  let maxV = Number.NaN;
  let minI = -1;
  let maxI = -1;
  const flush = () => {
    if (bucket < 0) return;
    // ≤2 points per pixel column: the bucket's minimum and maximum preserve spikes.
    const indices = minI === maxI ? [minI] : minI < maxI ? [minI, maxI] : [maxI, minI];
    for (const idx of indices) {
      if (idx >= 0 && Number.isFinite(v[idx]!)) {
        outT.push(t[idx]!);
        outV.push(v[idx]!);
      }
    }
  };
  for (let i = 0; i < n; i += 1) {
    const ti = t[i]!;
    const vi = v[i]!;
    if (ti < xMin || ti > xMax || !Number.isFinite(vi)) continue;
    const b = Math.floor(((ti - xMin) / span) * Math.max(1, cols - 1));
    if (b !== bucket) {
      flush();
      bucket = b;
      minV = vi;
      maxV = vi;
      minI = i;
      maxI = i;
    } else {
      if (vi < minV) {
        minV = vi;

        minI = i;
      }
      if (vi > maxV) {
        maxV = vi;

        maxI = i;
      }
    }
  }
  flush();
  return { t: outT, v: outV };
}

export function niceTicks(
  min: number,
  max: number,
  maxTicks: number = DATA_CONFIG.graph.maxTicks,
): number[] {
  if (!(max > min) || !Number.isFinite(min) || !Number.isFinite(max)) return [min];
  const range = max - min;
  const rawStep = range / Math.max(2, maxTicks - 1);
  const exp = Math.floor(Math.log10(rawStep));
  const base = 10 ** exp;
  const frac = rawStep / base;
  const step = (frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10) * base;
  const start = Math.ceil(min / step - 1e-12) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + step * 1e-9 && ticks.length < maxTicks + 2; v += step) {
    ticks.push(Number(v.toPrecision(12)));
  }
  return ticks;
}

export function prefixForUnit(
  unit: string,
  magnitude: number,
): { readonly factor: number; readonly prefix: string } {
  if (magnitude === 0) return { factor: 1, prefix: '' };
  const abs = Math.max(Math.abs(magnitude), 1e-30);
  if (unit === 'm') {
    if (abs >= 1000) return { factor: 1e-3, prefix: 'k' };
    if (abs < 1e-3) return { factor: 1e3, prefix: 'm' };
    return { factor: 1, prefix: '' };
  }
  if (unit === 's') {
    if (abs >= 60) return { factor: 1 / 60, prefix: '' };
    if (abs < 1) return { factor: 1e3, prefix: 'm' };
    return { factor: 1, prefix: '' };
  }
  if (unit === 'Pa') {
    if (abs >= 1e6) return { factor: 1e-6, prefix: 'M' };
    if (abs >= 1e3) return { factor: 1e-3, prefix: 'k' };
    return { factor: 1, prefix: '' };
  }
  if (unit === 'V') {
    if (abs >= 1000) return { factor: 1e-3, prefix: 'k' };
    if (abs < 1) return { factor: 1e3, prefix: 'm' };
    return { factor: 1, prefix: '' };
  }
  if (unit === 'A') {
    if (abs < 1) return { factor: 1e3, prefix: 'm' };
    return { factor: 1, prefix: '' };
  }
  if (unit === 'J') {
    if (abs >= 1e3) return { factor: 1e-3, prefix: 'k' };
    if (abs < 1) return { factor: 1e3, prefix: 'm' };
    return { factor: 1, prefix: '' };
  }
  return { factor: 1, prefix: '' };
}

export function formatTickValue(value: number, unit: string): string {
  const { factor, prefix } = prefixForUnit(unit, value);
  const scaled = value * factor;
  const abs = Math.abs(scaled);
  const digits = abs >= 100 ? 1 : abs >= 10 ? 2 : abs >= 1 ? 2 : abs >= 0.01 ? 3 : 4;
  const fixed = scaled.toFixed(digits);
  const trimmed = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  const suffix =
    unit === 's' && prefix === '' && Math.abs(value) >= 60 ? ' min' : ` ${prefix}${unit}`;
  return `${trimmed}${suffix}`;
}

export function addDimensions(a: Dimension, b: Dimension): Dimension {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3], a[4] + b[4]];
}

export function multiplyDimensions(a: Dimension, b: Dimension, power = 1): Dimension {
  const signed = b.map((v) => v * power) as unknown as Dimension;
  return addDimensions(a, signed);
}

// ---------------------------------------------------------------------------
// CSV export / import
// ---------------------------------------------------------------------------

export function columnName(series: Pick<SeriesData, 'targetId' | 'quantity' | 'unit'>): string {
  const unitPart =
    series.unit === '1'
      ? ''
      : `_${series.unit
          .replace('/', '_per_')
          .replace('*', '_')
          .replace('2', '2')
          .replace(/[^A-Za-z0-9_]/g, '_')
          .replace(/_+/g, '_')}`;
  return `${series.targetId.replace(/[^A-Za-z0-9_]/g, '_')}_${series.quantity.replace(/\./g, '_')}${unitPart}`;
}

export function exportCsv(
  seriesList: readonly SeriesData[],
  session: RecordingSession | null,
  meta: {
    readonly sceneName: string;
    readonly sceneHash: string;
    readonly seed: number;
    readonly dt: number;
    readonly samplePeriodSec: number;
    readonly exportedIso: string;
    readonly appVersion?: string;
    readonly partial?: boolean;
  },
): string {
  const digits = DATA_CONFIG.csv.significantDigits;
  const fmt = (v: number): string => (Number.isFinite(v) ? v.toPrecision(digits) : '');
  const names = seriesList.map((s) => columnName(s));
  // de-duplicate column names
  const seen = new Map<string, number>();
  const uniqueNames = names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}_${count}`;
  });
  const header: string[] = [];
  header.push(`# Physia export v${DATA_CONFIG.csv.version}`);
  header.push(
    `# scene: ${meta.sceneName}  hash: ${meta.sceneHash.slice(0, 16)}  seed: ${meta.seed}  dt: ${meta.dt}`,
  );
  header.push(
    `# sample_period_s: ${meta.samplePeriodSec}  exported: ${meta.exportedIso}${meta.appVersion ? `  app: ${meta.appVersion}` : ''}`,
  );
  header.push(`# columns: t_s, ${uniqueNames.join(', ')}`);
  header.push(`# session: ${session?.id ?? 'none'}  series: ${seriesList.length}`);
  if (meta.partial) header.push('# partial: true  (recording was still running when exported)');
  header.push(`# note: ${DATA_CONFIG.docs.sampleRatesNote} ${DATA_CONFIG.docs.modelLimitsNote}`);
  header.push(['t_s', ...uniqueNames].join(','));
  const first = seriesList[0];
  const rowCount = first ? first.t.length : 0;
  const parts: string[] = [header.join('\n')];
  let batch: string[] = [];
  for (let i = 0; i < rowCount; i += 1) {
    const t = first!.t[i]!;
    if (!Number.isFinite(t)) continue;
    const row: string[] = [fmt(t)];
    for (const s of seriesList) {
      if (s.t.length === rowCount && Math.abs((s.t[i] ?? Number.NaN) - t) < 1e-9) {
        row.push(fmt(s.v[i]!));
      } else {
        row.push('');
      }
    }
    batch.push(row.join(','));
    if (batch.length >= DATA_CONFIG.csv.batchRows) {
      parts.push(batch.join('\n'));
      batch = [];
    }
  }
  if (batch.length > 0) parts.push(batch.join('\n'));
  return `${parts.join('\n')}\n`;
}

export interface CsvParseError {
  readonly line: number;
  readonly message: string;
}

export interface ParsedCsv {
  readonly ok: boolean;
  readonly delimiter: ',' | ';' | '\t';
  readonly columns: readonly string[];
  readonly t: readonly number[];
  readonly values: readonly (readonly number[])[];
  readonly errors: readonly CsvParseError[];
  readonly notes: readonly string[];
  readonly metadata: Readonly<Record<string, string>>;
}

const PERSIAN_DIGITS: Record<string, string> = {
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '٫': '.',
};

export function normalizeNumericText(text: string): string {
  let out = '';
  let changed = false;
  for (const ch of text) {
    const mapped = PERSIAN_DIGITS[ch];
    if (mapped) {
      out += mapped;
      changed = true;
    } else if (ch === '−') {
      out += '-';
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : text;
}

function detectDelimiter(line: string): ',' | ';' | '\t' {
  const counts: Record<',' | ';' | '\t', number> = {
    ',': (line.match(/,/g) ?? []).length,
    ';': (line.match(/;/g) ?? []).length,
    '\t': (line.match(/\t/g) ?? []).length,
  };
  if (counts['\t'] >= counts[','] && counts['\t'] >= counts[';'] && counts['\t'] > 0) return '\t';
  if (counts[';'] > counts[',']) return ';';
  return ',';
}

export function parseCsv(
  text: string,
  options?: { readonly delimiter?: ',' | ';' | '\t'; readonly hasHeader?: boolean },
): ParsedCsv {
  const notes: string[] = [];
  if (text.length > DATA_CONFIG.csv.maxImportBytes) {
    return {
      ok: false,
      delimiter: ',',
      columns: [],
      t: [],
      values: [],
      errors: [{ line: 0, message: 'file exceeds size limit' }],
      notes: ['data.csv.note.tooLarge'],
      metadata: {},
    };
  }
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const metadata: Record<string, string> = {};
  const dataLines: { line: number; text: string }[] = [];
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i]!;
    if (line.trim().length === 0) continue;
    if (line.trimStart().startsWith('#')) {
      const body = line.trimStart().slice(1).trim();
      const match = body.match(/^([A-Za-z_]+):\s*(.*)$/);
      if (match) metadata[match[1]!] = match[2]!.trim();
      continue;
    }
    dataLines.push({ line: i + 1, text: line });
  }
  if (dataLines.length === 0) {
    return {
      ok: false,
      delimiter: ',',
      columns: [],
      t: [],
      values: [],
      errors: [{ line: 0, message: 'no data rows' }],
      notes,
      metadata,
    };
  }
  const delimiter = options?.delimiter ?? detectDelimiter(dataLines[0]!.text);
  const splitRow = (line: string): string[] => line.split(delimiter).map((c) => c.trim());
  let header = splitRow(dataLines[0]!.text);
  const firstFieldNumeric = Number.isFinite(Number(normalizeNumericText(header[0] ?? '')));
  const hasHeader = options?.hasHeader ?? !firstFieldNumeric;
  const startIdx = hasHeader ? 1 : 0;
  if (!hasHeader) {
    header = header.map((_, i) => (i === 0 ? 't_s' : `y${i}`));
  }
  const errors: CsvParseError[] = [];
  const t: number[] = [];
  const values: number[][] = header.slice(1).map(() => []);
  let normalizedAny = false;
  let rowCount = 0;
  for (let i = startIdx; i < dataLines.length; i += 1) {
    const entry = dataLines[i]!;
    if (rowCount >= DATA_CONFIG.csv.maxImportRows) {
      errors.push({ line: entry.line, message: 'row cap exceeded' });
      break;
    }
    const cells = splitRow(entry.text);
    const normT = normalizeNumericText(cells[0] ?? '');
    if (normT !== (cells[0] ?? '')) normalizedAny = true;
    const tv = Number(normT);
    if (normT === '' || !Number.isFinite(tv)) {
      if (errors.length < DATA_CONFIG.csv.maxReportedRowErrors) {
        errors.push({ line: entry.line, message: `invalid time value '${cells[0] ?? ''}'` });
      }
      continue;
    }
    const rowVals: number[] = [];
    let rowBad = false;
    for (let c = 1; c < header.length; c += 1) {
      const rawCell = cells[c] ?? '';
      if (rawCell === '') {
        rowVals.push(Number.NaN);
        continue;
      }
      const norm = normalizeNumericText(rawCell);
      if (norm !== rawCell) normalizedAny = true;
      const v = Number(norm);
      if (!Number.isFinite(v)) {
        if (errors.length < DATA_CONFIG.csv.maxReportedRowErrors) {
          errors.push({
            line: entry.line,
            message: `invalid number in column ${c + 1}: '${rawCell}'`,
          });
        }
        rowBad = true;
        break;
      }
      rowVals.push(v);
    }
    if (rowBad) continue;
    t.push(tv);
    for (let c = 0; c < values.length; c += 1) values[c]!.push(rowVals[c] ?? Number.NaN);
    rowCount += 1;
  }
  if (normalizedAny) notes.push('data.csv.note.normalizedDigits');
  return {
    ok: errors.length === 0,
    delimiter,
    columns: header,
    t,
    values,
    errors,
    notes,
    metadata,
  };
}

const IMPORT_UNITS: Readonly<Record<string, { readonly si: string; readonly factor: number }>> = {
  m: { si: 'm', factor: 1 },
  mm: { si: 'm', factor: 1e-3 },
  km: { si: 'm', factor: 1e3 },
  s: { si: 's', factor: 1 },
  ms: { si: 's', factor: 1e-3 },
  min: { si: 's', factor: 60 },
  K: { si: 'K', factor: 1 },
  Pa: { si: 'Pa', factor: 1 },
  kPa: { si: 'Pa', factor: 1e3 },
  V: { si: 'V', factor: 1 },
  mV: { si: 'V', factor: 1e-3 },
  A: { si: 'A', factor: 1 },
  mA: { si: 'A', factor: 1e-3 },
  J: { si: 'J', factor: 1 },
  kJ: { si: 'J', factor: 1e3 },
  W: { si: 'W', factor: 1 },
  mW: { si: 'W', factor: 1e-3 },
  Hz: { si: 'Hz', factor: 1 },
  N: { si: 'N', factor: 1 },
  C: { si: 'C', factor: 1 },
  'rad/s': { si: 'rad/s', factor: 1 },
  'm/s': { si: 'm/s', factor: 1 },
  'm/s2': { si: 'm/s2', factor: 1 },
  'N*m': { si: 'N*m', factor: 1 },
  'kg*m/s': { si: 'kg*m/s', factor: 1 },
  m3: { si: 'm3', factor: 1 },
  '1': { si: '1', factor: 1 },
};

export function convertImportedUnit(
  value: number,
  declaredUnit: string,
  targetUnit: string,
): { readonly ok: boolean; readonly value: number } {
  if (declaredUnit === targetUnit) return { ok: true, value };
  const from = IMPORT_UNITS[declaredUnit];
  const to = IMPORT_UNITS[targetUnit];
  if (!from || !to || from.si !== to.si) return { ok: false, value: Number.NaN };
  return { ok: true, value: (value * from.factor) / to.factor };
}

export interface ImportMappingColumn {
  readonly columnIndex: number;
  readonly quantityId: string;
  readonly unit: string;
  readonly label?: string;
  readonly colorToken?: string;
}

export function buildImportedSeries(
  parsed: ParsedCsv,
  mappings: readonly ImportMappingColumn[],
): {
  readonly series: readonly SeriesData[];
  readonly errors: readonly CsvParseError[];
  readonly notes: readonly string[];
} {
  const series: SeriesData[] = [];
  const errors: CsvParseError[] = [];
  const notes = [...parsed.notes];
  const t = Float64Array.from(parsed.t);
  mappings.forEach((map, idx) => {
    const def = getQuantity(map.quantityId);
    if (!def) {
      errors.push({ line: 0, message: `unknown quantity '${map.quantityId}'` });
      return;
    }
    const values = parsed.values[map.columnIndex - 1] ?? [];
    const v = new Float64Array(t.length);
    for (let i = 0; i < t.length; i += 1) {
      const raw = values[i] ?? Number.NaN;
      if (!Number.isFinite(raw)) {
        v[i] = Number.NaN;
        continue;
      }
      const converted = convertImportedUnit(raw, map.unit, def.unit);
      if (!converted.ok) {
        errors.push({ line: i + 2, message: `unit '${map.unit}' incompatible with '${def.unit}'` });
        return;
      }
      v[i] = converted.value;
    }
    series.push({
      id: `imported-${idx}-${map.quantityId}`,
      probeId: `imported-${idx}-${map.quantityId}`,
      label: map.label?.trim() || def.labelKey,
      quantity: def.id,
      targetId: 'imported',
      unit: def.unit,
      dimension: def.dimension,
      t,
      v,
      uncertainty: null,
      gaps: [],
      samplePeriod: t.length > 1 ? Math.abs(t[1]! - t[0]!) : 0,
      effectivePeriod: t.length > 1 ? Math.abs(t[1]! - t[0]!) : 0,
      source: 'imported',
      colorToken:
        map.colorToken ?? DATA_CONFIG.graph.palette[idx % DATA_CONFIG.graph.palette.length]!,
    });
  });
  // recompute gaps from NaNs
  const withGaps = series.map((s) => {
    const gaps: [number, number][] = [];
    let start = -1;
    for (let i = 0; i < s.v.length; i += 1) {
      if (Number.isNaN(s.v[i]!)) {
        if (start < 0) start = i;
      } else if (start >= 0) {
        gaps.push([start, i - 1]);
        start = -1;
      }
    }
    if (start >= 0) gaps.push([start, s.v.length - 1]);
    return { ...s, gaps };
  });
  return { series: withGaps, errors, notes };
}
