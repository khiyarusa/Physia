import { THERMO_CONFIG, type CycleKind } from '../../config/thermo';

const { R } = THERMO_CONFIG.constants;
const C = THERMO_CONFIG.cycles;

export interface CycleParams {
  readonly kind: CycleKind;
  readonly thK: number;
  readonly tcK: number;
  readonly t1K: number;
  readonly p1Pa: number;
  readonly compressionRatio: number;
  readonly cutoffRatio: number;
  readonly gamma: number;
  readonly moles: number;
  readonly heatInputJ: number;
  readonly regenerator: number;
}

export interface CycleLeg {
  readonly id: string;
  readonly label: string;
  readonly kind: 'isothermal' | 'adiabatic' | 'isochoric' | 'isobaric' | 'refrigerated';
  readonly wByJ: number;
  readonly qJ: number;
  readonly dUJ: number;
  readonly dSJ: number;
  readonly tStartK: number;
  readonly tEndK: number;
  readonly vStartM3: number;
  readonly vEndM3: number;
  readonly pStartPa: number;
  readonly pEndPa: number;
}

export interface CycleSample {
  readonly phase: number;
  readonly legIndex: number;
  readonly vM3: number;
  readonly pPa: number;
  readonly tK: number;
}

export interface CycleResult {
  readonly params: CycleParams;
  readonly legs: readonly CycleLeg[];
  readonly samples: readonly CycleSample[];
  readonly pointCount: number;
  readonly workByNetJ: number;
  readonly heatInJ: number;
  readonly heatOutJ: number;
  readonly efficiency: number;
  readonly copRefrigerator: number;
  readonly copHeatPump: number;
  readonly carnotEfficiency: number;
  readonly carnotCop: number;
  readonly pvAreaJ: number;
  readonly pvAreaError: number;
  readonly dUGasJ: number;
  readonly dSGasJ: number;
  readonly dSUniverseJ: number;
  readonly secondLawOk: boolean;
  readonly carnotBoundOk: boolean;
  readonly numericOk: boolean;
  readonly nonFinite: boolean;
}

export function cvMolar(gamma: number): number {
  return R / Math.max(0.0001, gamma - 1);
}
export function cpMolar(gamma: number): number {
  return cvMolar(gamma) + R;
}

export function defaultCycleParams(kind: CycleKind): CycleParams {
  return {
    kind,
    thK: C.defaultThK,
    tcK: C.defaultTcK,
    t1K: C.defaultT1K,
    p1Pa: C.defaultP1Pa,
    compressionRatio: C.defaultRatio,
    cutoffRatio: C.defaultCutoffRatio,
    gamma: C.defaultGamma,
    moles: C.defaultMoles,
    heatInputJ: C.defaultHeatInputJ,
    regenerator: C.defaultRegenerator,
  };
}

export function normalizeCycleParams(partial: Partial<CycleParams> = {}): CycleParams {
  const kind = partial.kind ?? 'carnot';
  const base = defaultCycleParams(kind);
  const thK = clampNum(partial.thK ?? (kind === 'refrigerator' ? C.fridgeThK : base.thK), 20, 3000);
  const tcK = clampNum(
    partial.tcK ?? (kind === 'refrigerator' ? C.fridgeTcK : base.tcK),
    10,
    thK - 1,
  );
  return {
    kind,
    thK,
    tcK,
    t1K: clampNum(partial.t1K ?? base.t1K, 20, 3000),
    p1Pa: clampNum(partial.p1Pa ?? base.p1Pa, 1e3, 5e7),
    compressionRatio: clampNum(partial.compressionRatio ?? base.compressionRatio, 1.2, 20),
    cutoffRatio: clampNum(partial.cutoffRatio ?? base.cutoffRatio, 1.05, 6),
    gamma: clampNum(partial.gamma ?? base.gamma, 1.05, 1.8),
    moles: clampNum(partial.moles ?? base.moles, 0.05, 20),
    heatInputJ: clampNum(partial.heatInputJ ?? base.heatInputJ, 10, 1e6),
    regenerator: clampNum(partial.regenerator ?? base.regenerator, 0, 1),
  };
}

function clampNum(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.max(lo, Math.min(hi, v));
}

function makeLeg(
  id: string,
  label: string,
  kind: CycleLeg['kind'],
  pStartPa: number,
  vStartM3: number,
  tStartK: number,
  pEndPa: number,
  vEndM3: number,
  tEndK: number,
  n: number,
  gamma: number,
): CycleLeg {
  const cv = cvMolar(gamma);
  const cp = cpMolar(gamma);
  const dU = n * cv * (tEndK - tStartK);
  let wBy = 0;
  let q = 0;
  let dS = 0;
  if (kind === 'isothermal') {
    wBy = n * R * tStartK * Math.log(vEndM3 / vStartM3);
    q = wBy;
    dS = n * R * Math.log(vEndM3 / vStartM3);
  } else if (kind === 'adiabatic') {
    wBy = -dU;
    q = 0;
    dS = 0;
  } else if (kind === 'isochoric') {
    wBy = 0;
    q = dU;
    dS = n * cv * Math.log(tEndK / tStartK);
  } else if (kind === 'isobaric') {
    wBy = pStartPa * (vEndM3 - vStartM3);
    q = n * cp * (tEndK - tStartK);
    dS = n * cp * Math.log(tEndK / tStartK);
  } else {
    wBy = -dU;
    q = 0;
    dS = 0;
  }
  return {
    id,
    label,
    kind,
    wByJ: wBy,
    qJ: q,
    dUJ: dU,
    dSJ: dS,
    tStartK,
    tEndK,
    vStartM3,
    vEndM3,
    pStartPa,
    pEndPa,
  };
}

function legCurve(
  leg: CycleLeg,
  legIndex: number,
  basePhase: number,
  phaseSpan: number,
  samples: CycleSample[],
  perLeg = C.samplesPerLeg,
): void {
  const n = perLeg;
  for (let i = 0; i <= n; i += 1) {
    const f = i / n;
    let v: number;
    let p: number;
    let t: number;
    if (leg.kind === 'isothermal') {
      v = leg.vStartM3 + (leg.vEndM3 - leg.vStartM3) * f;
      p = (leg.pStartPa * leg.vStartM3) / v;
      t = leg.tStartK;
    } else if (leg.kind === 'adiabatic') {
      t = leg.tStartK + (leg.tEndK - leg.tStartK) * f;
      v = leg.vStartM3 + (leg.vEndM3 - leg.vStartM3) * f;
      const ratioV = Math.max(1e-12, leg.vEndM3 / leg.vStartM3);
      const gammaLeg =
        Math.abs(ratioV - 1) > 1e-9
          ? Math.log(leg.pEndPa / leg.pStartPa) / Math.log(1 / ratioV)
          : 1.4;
      p = leg.pStartPa * Math.pow(leg.vStartM3 / v, gammaLeg);
    } else if (leg.kind === 'isochoric') {
      v = leg.vStartM3;
      t = leg.tStartK + (leg.tEndK - leg.tStartK) * f;
      p = leg.pStartPa + (leg.pEndPa - leg.pStartPa) * f;
    } else if (leg.kind === 'isobaric') {
      p = leg.pStartPa;
      v = leg.vStartM3 + (leg.vEndM3 - leg.vStartM3) * f;
      t = leg.tStartK + (leg.tEndK - leg.tStartK) * f;
    } else {
      v = leg.vStartM3 + (leg.vEndM3 - leg.vStartM3) * f;
      t = leg.tStartK;
      p = leg.pStartPa;
    }
    samples.push({ phase: basePhase + phaseSpan * f, legIndex, vM3: v, pPa: p, tK: t });
  }
}

function pvArea(samples: readonly CycleSample[]): number {
  let area = 0;
  for (let i = 0; i + 1 < samples.length; i += 1) {
    const a = samples[i]!;
    const b = samples[i + 1]!;
    area += (a.pPa + b.pPa) * 0.5 * (b.vM3 - a.vM3);
  }
  return area;
}

function buildCarnot(p: CycleParams, reversed: boolean): CycleLeg[] {
  const n = p.moles;
  const gamma = p.gamma;
  const th = p.thK;
  const tc = p.tcK;
  const v1 = (n * R * th) / p.p1Pa;
  const v2 = v1 * Math.max(1.05, p.compressionRatio / 2);
  const v3 = v2 * Math.pow(th / tc, 1 / (gamma - 1));
  const v4 = (v3 * v1) / v2;
  const legs = [
    makeLeg(
      '1-2',
      'isothermal-hot',
      'isothermal',
      p.p1Pa,
      v1,
      th,
      (n * R * th) / v2,
      v2,
      th,
      n,
      gamma,
    ),
    makeLeg(
      '2-3',
      'adiabatic-expand',
      'adiabatic',
      (n * R * th) / v2,
      v2,
      th,
      (n * R * tc) / v3,
      v3,
      tc,
      n,
      gamma,
    ),
    makeLeg(
      '3-4',
      'isothermal-cold',
      'isothermal',
      (n * R * tc) / v3,
      v3,
      tc,
      (n * R * tc) / v4,
      v4,
      tc,
      n,
      gamma,
    ),
    makeLeg(
      '4-1',
      'adiabatic-compress',
      'adiabatic',
      (n * R * tc) / v4,
      v4,
      tc,
      p.p1Pa,
      v1,
      th,
      n,
      gamma,
    ),
  ];
  return reversed
    ? legs.map((l) => ({
        ...l,
        id: `${l.id}r`,
        wByJ: -l.wByJ,
        qJ: -l.qJ,
        dUJ: -l.dUJ,
        dSJ: -l.dSJ,
        tStartK: l.tEndK,
        tEndK: l.tStartK,
        vStartM3: l.vEndM3,
        vEndM3: l.vStartM3,
        pStartPa: l.pEndPa,
        pEndPa: l.pStartPa,
        kind: l.kind === 'isothermal' ? 'isothermal' : 'adiabatic',
      }))
    : legs;
}

function buildOtto(p: CycleParams): CycleLeg[] {
  const n = p.moles;
  const gamma = p.gamma;
  const r = p.compressionRatio;
  const t1 = p.t1K;
  const v1 = (n * R * t1) / p.p1Pa;
  const v2 = v1 / r;
  const t2 = t1 * Math.pow(r, gamma - 1);
  const p2 = (n * R * t2) / v2;
  const cv = cvMolar(gamma);
  const t3 = t2 + p.heatInputJ / (n * cv);
  const p3 = (n * R * t3) / v2;
  const t4 = t3 * Math.pow(1 / r, gamma - 1);
  const p4 = (n * R * t4) / v1;
  return [
    makeLeg('1-2', 'adiabatic-compress', 'adiabatic', p.p1Pa, v1, t1, p2, v2, t2, n, gamma),
    makeLeg('2-3', 'isochoric-heat', 'isochoric', p2, v2, t2, p3, v2, t3, n, gamma),
    makeLeg('3-4', 'adiabatic-expand', 'adiabatic', p3, v2, t3, p4, v1, t4, n, gamma),
    makeLeg('4-1', 'isochoric-cool', 'isochoric', p4, v1, t4, p.p1Pa, v1, t1, n, gamma),
  ];
}

function buildDiesel(p: CycleParams): CycleLeg[] {
  const n = p.moles;
  const gamma = p.gamma;
  const r = p.compressionRatio;
  const rho = p.cutoffRatio;
  const t1 = p.t1K;
  const v1 = (n * R * t1) / p.p1Pa;
  const v2 = v1 / r;
  const t2 = t1 * Math.pow(r, gamma - 1);
  const p2 = (n * R * t2) / v2;
  const v3 = v2 * rho;
  const t3 = t2 * rho;
  const p3 = p2;
  const t4 = t3 * Math.pow(v3 / v1, gamma - 1);
  const p4 = (n * R * t4) / v1;
  return [
    makeLeg('1-2', 'adiabatic-compress', 'adiabatic', p.p1Pa, v1, t1, p2, v2, t2, n, gamma),
    makeLeg('2-3', 'isobaric-heat', 'isobaric', p2, v2, t2, p3, v3, t3, n, gamma),
    makeLeg('3-4', 'adiabatic-expand', 'adiabatic', p3, v3, t3, p4, v1, t4, n, gamma),
    makeLeg('4-1', 'isochoric-cool', 'isochoric', p4, v1, t4, p.p1Pa, v1, t1, n, gamma),
  ];
}

function buildStirling(p: CycleParams): CycleLeg[] {
  const n = p.moles;
  const gamma = p.gamma;
  const th = p.thK;
  const tc = p.tcK;
  const v1 = (n * R * th) / p.p1Pa;
  const v2 = v1 * Math.max(1.05, p.compressionRatio / 2);
  const cv = cvMolar(gamma);
  const qRegen = n * cv * (th - tc);
  const p1Cold = (n * R * tc) / v1;
  const p2Cold = (n * R * tc) / v2;
  const p2Hot = (n * R * th) / v2;
  const legs: CycleLeg[] = [
    makeLeg('1-2', 'isothermal-hot', 'isothermal', p.p1Pa, v1, th, p2Hot, v2, th, n, gamma),
    makeLeg('2-3', 'isochoric-cool', 'isochoric', p2Hot, v2, th, p2Cold, v2, tc, n, gamma),
    makeLeg('3-4', 'isothermal-cold', 'isothermal', p2Cold, v2, tc, p1Cold, v1, tc, n, gamma),
    makeLeg('4-1', 'isochoric-heat', 'isochoric', p1Cold, v1, tc, p.p1Pa, v1, th, n, gamma),
  ];
  void qRegen;
  return legs;
}

export function solveCycle(partial: Partial<CycleParams>): CycleResult {
  const p = normalizeCycleParams(partial);
  const legs =
    p.kind === 'carnot'
      ? buildCarnot(p, false)
      : p.kind === 'refrigerator'
        ? buildCarnot({ ...p, thK: p.thK, tcK: p.tcK }, true)
        : p.kind === 'otto'
          ? buildOtto(p)
          : p.kind === 'diesel'
            ? buildDiesel(p)
            : buildStirling(p);
  const samples: CycleSample[] = [];
  const span = 1 / legs.length;
  legs.forEach((leg, i) => legCurve(leg, i, i * span, span, samples));
  if (legs.length > 0) {
    const last = samples[samples.length - 1]!;
    const first = samples[0]!;
    if (Math.abs(last.vM3 - first.vM3) > 1e-12 || Math.abs(last.pPa - first.pPa) > 1) {
      samples.push({ ...first, phase: 1, legIndex: legs.length - 1 });
    } else {
      samples[samples.length - 1] = { ...last, phase: 1 };
    }
  }
  const workByNet = legs.reduce((s, l) => s + l.wByJ, 0);
  let qPositive = legs.filter((l) => l.qJ > 0).reduce((s, l) => s + l.qJ, 0);
  let qNegativeAbs = legs.filter((l) => l.qJ < 0).reduce((s, l) => s + -l.qJ, 0);
  if (p.kind === 'stirling') {
    const qRegen = p.moles * cvMolar(p.gamma) * (p.thK - p.tcK);
    const isoHot = legs[0]!.qJ;
    const isoCold = Math.abs(legs[2]!.qJ);
    qPositive = isoHot + (1 - p.regenerator) * qRegen;
    qNegativeAbs = isoCold + (1 - p.regenerator) * qRegen;
  }
  const dUGas = legs.reduce((s, l) => s + l.dUJ, 0);
  const dSGas = legs.reduce((s, l) => s + l.dSJ, 0);
  const carnotEfficiency = 1 - p.tcK / p.thK;
  const carnotCop = p.tcK / Math.max(1e-6, p.thK - p.tcK);
  const isFridge = p.kind === 'refrigerator';
  const qHotIn = isFridge ? qNegativeAbs : qPositive;
  const qColdOut = isFridge ? qPositive : qNegativeAbs;
  const efficiency = isFridge ? 0 : qHotIn > 0 ? workByNet / qHotIn : 0;
  const copRefrigerator = isFridge ? qColdOut / Math.max(1e-9, qHotIn - qColdOut) : 0;
  const copHeatPump = isFridge ? copRefrigerator + 1 : 0;
  const area = pvArea(samples);
  const areaError = Math.abs(area - workByNet) / Math.max(1, Math.abs(workByNet));
  const dSUniverse = isFridge
    ? qHotIn / p.thK - qColdOut / p.tcK
    : qColdOut / p.tcK - qHotIn / p.thK;
  const secondLawOk = dSUniverse >= -1e-6 * Math.max(1, qHotIn / p.thK);
  const carnotBoundOk = isFridge
    ? copRefrigerator <= carnotCop + 1e-6
    : efficiency <= carnotEfficiency + 1e-6;
  const nonFinite = ![
    workByNet,
    efficiency,
    area,
    dUGas,
    dSGas,
    ...legs.flatMap((l) => [l.wByJ, l.qJ, l.dUJ]),
  ].every(Number.isFinite);
  return {
    params: p,
    legs,
    samples,
    pointCount: legs.length,
    workByNetJ: workByNet,
    heatInJ: qHotIn,
    heatOutJ: qColdOut,
    efficiency,
    copRefrigerator,
    copHeatPump,
    carnotEfficiency,
    carnotCop,
    pvAreaJ: area,
    pvAreaError: areaError,
    dUGasJ: dUGas,
    dSGasJ: dSGas,
    dSUniverseJ: dSUniverse,
    secondLawOk,
    carnotBoundOk,
    numericOk: areaError < 0.001 && Math.abs(dUGas) < 1e-6 * Math.max(1, Math.abs(qHotIn)),
    nonFinite,
  };
}

export function processAnalytic(
  kind: 'isothermal' | 'isochoric' | 'isobaric' | 'adiabatic',
  n: number,
  t1: number,
  p1: number,
  endValue: number,
  gamma = 1.4,
): {
  readonly t2: number;
  readonly p2: number;
  readonly v1: number;
  readonly v2: number;
  readonly wBy: number;
  readonly q: number;
  readonly dU: number;
  readonly dS: number;
} {
  const v1 = (n * R * t1) / p1;
  let t2 = t1;
  let v2 = v1;
  if (kind === 'isothermal') {
    const ratio = endValue;
    v2 = v1 * ratio;
    t2 = t1;
  } else if (kind === 'isobaric') {
    const ratio = endValue;
    v2 = v1 * ratio;
    t2 = t1 * ratio;
  } else if (kind === 'isochoric') {
    t2 = endValue;
    v2 = v1;
  } else {
    const ratio = endValue;
    v2 = v1 * ratio;
    t2 = t1 * Math.pow(v1 / v2, gamma - 1);
  }
  const p2 = (n * R * t2) / v2;
  const cv = cvMolar(gamma);
  const cp = cpMolar(gamma);
  const dU = n * cv * (t2 - t1);
  let wBy = 0;
  let q = 0;
  let dS = 0;
  if (kind === 'isothermal') {
    wBy = n * R * t1 * Math.log(v2 / v1);
    q = wBy;
    dS = n * R * Math.log(v2 / v1);
  } else if (kind === 'isobaric') {
    wBy = p1 * (v2 - v1);
    q = n * cp * (t2 - t1);
    dS = n * cp * Math.log(t2 / t1);
  } else if (kind === 'isochoric') {
    wBy = 0;
    q = dU;
    dS = n * cv * Math.log(t2 / t1);
  } else {
    wBy = -dU;
    q = 0;
    dS = 0;
  }
  return { t2, p2, v1, v2, wBy, q, dU: kind === 'isochoric' ? dU : dU, dS };
}
