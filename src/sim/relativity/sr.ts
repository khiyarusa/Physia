import { RQ_CONFIG } from '../../config/relativity-quantum';

const { c } = RQ_CONFIG.constants;

export function betaFromSpeed(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-RQ_CONFIG.relativity.maxBeta, Math.min(RQ_CONFIG.relativity.maxBeta, v / c));
}
export function gammaFromBeta(beta: number): number {
  const b = Math.max(-RQ_CONFIG.relativity.maxBeta, Math.min(RQ_CONFIG.relativity.maxBeta, beta));
  return 1 / Math.sqrt(Math.max(1e-12, 1 - b * b));
}
export function speedFromGamma(gamma: number): number {
  const g = Math.max(1, Math.min(RQ_CONFIG.relativity.maxGamma, gamma));
  return c * Math.sqrt(1 - 1 / (g * g));
}
export function betaFromGamma(gamma: number): number {
  return speedFromGamma(gamma) / c;
}
export function timeDilation(
  properTimeSec: number,
  beta: number,
): { readonly gamma: number; readonly labTimeSec: number } {
  const gamma = gammaFromBeta(beta);
  return { gamma, labTimeSec: properTimeSec * gamma };
}
export function lengthContraction(
  properLengthM: number,
  beta: number,
): { readonly gamma: number; readonly labLengthM: number; readonly transverseLengthM: number } {
  const gamma = gammaFromBeta(beta);
  return { gamma, labLengthM: properLengthM / gamma, transverseLengthM: properLengthM };
}
export function velocityAdd(u: number, v: number): number {
  if (Math.abs(u) >= c - 1e-9 || Math.abs(u) >= c) return Math.sign(u || v || 1) * c;
  const w = (u + v) / (1 + (u * v) / (c * c));
  return Math.max(-c, Math.min(c, w));
}
export function dopplerFactor(beta: number, approaching: boolean): number {
  const b = Math.max(-RQ_CONFIG.relativity.maxBeta, Math.min(RQ_CONFIG.relativity.maxBeta, beta));
  const factor = Math.sqrt((1 + Math.abs(b)) / (1 - Math.abs(b)));
  return approaching ? factor : 1 / factor;
}
export function dopplerFrequency(freqHz: number, beta: number, approaching: boolean): number {
  return freqHz * dopplerFactor(beta, approaching);
}
export function invariantInterval(dtSec: number, dxM: number): number {
  return c * c * dtSec * dtSec - dxM * dxM;
}
export function lorentzTransform(
  ctMeters: number,
  xM: number,
  beta: number,
): { readonly ctPrime: number; readonly xPrime: number } {
  const gamma = gammaFromBeta(beta);
  const t = ctMeters / c;
  const tPrime = gamma * (t - (beta * xM) / c);
  return { ctPrime: c * tPrime, xPrime: gamma * (xM - beta * c * t) };
}
export function inverseLorentz(
  ctPrimeMeters: number,
  xPrime: number,
  beta: number,
): { readonly ct: number; readonly x: number } {
  const gamma = gammaFromBeta(beta);
  const tPrime = ctPrimeMeters / c;
  const t = gamma * (tPrime + (beta * xPrime) / c);
  return { ct: c * t, x: gamma * (xPrime + beta * c * tPrime) };
}
export function momentumEnergy(
  massKg: number,
  beta: number,
): {
  readonly gamma: number;
  readonly momentumKgMps: number;
  readonly totalEnergyJ: number;
  readonly kineticEnergyJ: number;
  readonly restEnergyJ: number;
} {
  const gamma = gammaFromBeta(beta);
  const rest = massKg * c * c;
  const total = gamma * rest;
  return {
    gamma,
    momentumKgMps: gamma * massKg * beta * c,
    totalEnergyJ: total,
    kineticEnergyJ: total - rest,
    restEnergyJ: rest,
  };
}
export function energyFromMomentum(massKg: number, momentumKgMps: number): number {
  const mc = massKg * c * c;
  const pc = momentumKgMps * c;
  return Math.sqrt(pc * pc + mc * mc);
}
export function massEnergyJules(massKg: number): {
  readonly energyJ: number;
  readonly tntKg: number;
} {
  const energyJ = massKg * c * c;
  return { energyJ, tntKg: energyJ / RQ_CONFIG.constants.tommyTntJ };
}
export function lightClockPeriodSec(distanceM: number, beta: number, longitudinal = false): number {
  const gamma = gammaFromBeta(beta);
  const restPeriod = (2 * distanceM) / c;
  if (!longitudinal) return gamma * restPeriod;
  return gamma * restPeriod;
}
export function aberrationCosTheta(cosTheta: number, beta: number): number {
  const b = Math.max(-RQ_CONFIG.relativity.maxBeta, Math.min(RQ_CONFIG.relativity.maxBeta, beta));
  return Math.max(-1, Math.min(1, (cosTheta - b) / (1 - b * cosTheta)));
}

export function transverseDopplerFactor(beta: number): number {
  return 1 / gammaFromBeta(beta);
}
export function kineticEnergyLowSpeedCheck(
  massKg: number,
  beta: number,
): {
  readonly relativisticJ: number;
  readonly newtonianJ: number;
  readonly ratio: number;
} {
  const relativisticJ = momentumEnergy(massKg, beta).kineticEnergyJ;
  const newtonianJ = 0.5 * massKg * (beta * c) ** 2;
  return { relativisticJ, newtonianJ, ratio: relativisticJ / newtonianJ };
}
export function velocityAddScaled(uBeta: number, vBeta: number): number {
  const w = velocityAdd(uBeta * c, vBeta * c);
  return w / c;
}
export function dopplerWavelengthNm(restNm: number, beta: number, approaching: boolean): number {
  return restNm / dopplerFactor(beta, approaching);
}

/** Smooth-turnaround profile g(x) on x in [0,1] (unit-less sign * speed fraction). */
export function smoothTurnProfile(x: number, turnFraction: number): number {
  const d = Math.max(1e-9, Math.min(0.25, turnFraction));
  if (x <= 0.5 - d) return 1;
  if (x >= 0.5 + d) return -1;
  const u = (x - (0.5 - d)) / (2 * d);
  return Math.cos(Math.PI * u);
}

/**
 * Finite-acceleration twin journey: symmetric smooth turnaround of lab-time
 * half-width turnFraction around the midpoint. Cruise speed is scaled so the
 * total path is 2*starLy; trapezoidal integration of dtau = dt*sqrt(1-beta^2).
 */
export function smoothTwinJourney(
  starLy: number = RQ_CONFIG.relativity.twinStarLy,
  beta: number = RQ_CONFIG.relativity.twinBeta,
  turnFraction: number = RQ_CONFIG.relativity.smoothTurnFraction,
  steps: number = RQ_CONFIG.relativity.smoothSteps,
): {
  readonly labYears: number;
  readonly travelerYears: number;
  readonly steps: number;
  readonly turnFraction: number;
} {
  const b = Math.max(0, Math.min(RQ_CONFIG.relativity.maxBeta, beta));
  const d = Math.max(1e-9, Math.min(0.25, turnFraction));
  const n = Math.max(10, Math.round(steps));
  let legIntegral = 0;
  let speedIntegral = 0;
  // integrate over first half [0, 0.5] (symmetric)
  for (let i = 0; i < n; i += 1) {
    const x0 = (0.5 * i) / n;
    const x1 = (0.5 * (i + 1)) / n;
    const xm = (x0 + x1) / 2;
    const g = smoothTurnProfile(xm, d);
    const h = x1 - x0;
    legIntegral += g * h;
    speedIntegral += Math.sqrt(Math.max(0, 1 - b * b * g * g)) * h;
  }
  // each leg distance = starLy = b*c * A * T_half where T_half = T/2
  // total displacement fraction legIntegral measured over x in [0,0.5] of total T:
  // distance = b * c * T * legIntegral => T = starLy / (b*c*legIntegral)
  const labYears = b > 0 ? starLy / (b * c * legIntegral) / c : Number.POSITIVE_INFINITY;
  // Convert: starLy is in light-years, c in ly/year = 1 => T(years) = starLy/(b*legIntegral)
  const labYearsLy = b > 0 ? starLy / (b * legIntegral) : 0;
  const travelerYears = 2 * labYearsLy * speedIntegral;
  void labYears;
  return { labYears: labYearsLy, travelerYears, steps: n, turnFraction: d };
}

/**
 * Proper time accumulated by the traveler up to lab-time fraction f in [0,1]
 * for the smooth-turnaround journey (midpoint integration of dτ = dt·sqrt(1-β²g²)).
 */
export function smoothTwinProperAtFraction(
  starLy: number = RQ_CONFIG.relativity.twinStarLy,
  beta: number = RQ_CONFIG.relativity.twinBeta,
  turnFraction: number = RQ_CONFIG.relativity.smoothTurnFraction,
  fraction: number = 0,
  steps: number = RQ_CONFIG.relativity.smoothSteps,
): number {
  const journey = smoothTwinJourney(starLy, beta, turnFraction, steps);
  const f = Math.max(0, Math.min(1, fraction));
  const b = Math.max(0, Math.min(RQ_CONFIG.relativity.maxBeta, beta));
  const d = Math.max(1e-9, Math.min(0.25, turnFraction));
  const n = Math.max(10, Math.round(steps));
  let integral = 0;
  for (let i = 0; i < n; i += 1) {
    const x0 = (f * i) / n;
    const x1 = (f * (i + 1)) / n;
    const xm = (x0 + x1) / 2;
    const g = smoothTurnProfile(xm, d);
    integral += Math.sqrt(Math.max(0, 1 - b * b * g * g)) * (x1 - x0);
  }
  return journey.labYears * integral;
}

export interface TwinJourney {
  readonly starLy: number;
  readonly beta: number;
  readonly gamma: number;
  readonly labYears: number;
  readonly travelerYears: number;
  readonly outboundLabYears: number;
  readonly outboundTravelerYears: number;
  readonly turnaroundEarthSimultaneousOutboundY: number;
  readonly turnaroundEarthSimultaneousInboundY: number;
  readonly simultaneousJumpYears: number;
  readonly travelerPositionLy: (labYear: number) => number;
  readonly properTimeAt: (labYear: number) => number;
}

export function twinJourney(
  starLy: number = RQ_CONFIG.relativity.twinStarLy,
  beta: number = RQ_CONFIG.relativity.twinBeta,
): TwinJourney {
  const gamma = gammaFromBeta(beta);
  const outboundLab = starLy / beta;
  const labYears = 2 * outboundLab;
  const travelerYears = labYears / gamma;
  const outboundTraveler = outboundLab / gamma;
  // At turnaround, traveler simultaneity line intersects Earth at t = L/(γβc)?? Standard: t=±L/(v γ)? derive: x'=0 Earth worldline x=0 -> ct' = ct/γ? traveler frame at turnaround sees Earth time L/(βc γ²)? Wait simultaneity line slope β: t = β x/c; at x=0 gives t=0 outbound? For traveler moving +v: line through (L, L/v) slope v/c² -> intersects x=0 at t = L/v - L v / c² = L/(v γ²) = outboundLab/γ².
  const outboundSimY = outboundLab / (gamma * gamma);
  const inboundSimY = labYears - outboundSimY;
  const jump = inboundSimY - outboundSimY;
  const position = (year: number): number => {
    if (year <= 0) return 0;
    if (year <= outboundLab) return beta * year;
    if (year <= labYears) return starLy - beta * (year - outboundLab);
    return 0;
  };
  const proper = (year: number): number => {
    const clamped = Math.max(0, Math.min(labYears, year));
    return clamped / gamma;
  };
  return {
    starLy,
    beta,
    gamma,
    labYears,
    travelerYears,
    outboundLabYears: outboundLab,
    outboundTravelerYears: outboundTraveler,
    turnaroundEarthSimultaneousOutboundY: outboundSimY,
    turnaroundEarthSimultaneousInboundY: inboundSimY,
    simultaneousJumpYears: jump,
    travelerPositionLy: position,
    properTimeAt: proper,
  };
}
