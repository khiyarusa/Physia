/**
 * Stage 05 Gravity & Orbits configuration (docs 11, stage-05, deep/04 §1–2).
 * All tunables and conversion constants live here; SI internally.
 */
export const GRAVITY_CONFIG = {
  G: 6.6743e-11,
  defaultSofteningM: 0,
  denseSofteningM: 1e-3,
  methodThresholdN: 512,
  thetaDefault: 0.7,
  thetaMin: 0,
  thetaMax: 1.5,
  integratorDefault: 'leapfrog' as const,
  integrators: ['leapfrog', 'yoshida4'] as const,
  yoshida: {
    w1: 1 / (2 - Math.cbrt(2)),
    w0: -Math.cbrt(2) / (2 - Math.cbrt(2)),
  },
  adaptive: {
    eta: 0.02,
    dtMinFractionOfBase: 1e-4,
    maxSubstepsPerStep: 8,
  },
  limits: {
    minMassKg: 1e-6,
    maxMassKg: 1e40,
    maxBodies: 12000,
    maxBodiesByTier: { potato: 500, low: 2000, medium: 10000, high: 50000, ultra: 50000 },
    maxRadiusM: 1e14,
    maxSpeedMps: 1e9,
    minDistanceM: 1e-6,
    maxSofteningM: 1e12,
    collisionMarginFraction: 1e-6,
  },
  preview: {
    maxSteps: 2000,
    horizonPeriods: 1,
    maxPoints: 400,
    dragRecomputeBudgetMsByTier: { potato: 8, low: 8, medium: 4, high: 4, ultra: 4 },
  },
  trails: {
    maxPointsByTier: {
      potato: 20_000,
      low: 50_000,
      medium: 200_000,
      high: 500_000,
      ultra: 500_000,
    },
    defaultLengthSteps: 220,
    fade: 0.85,
    minPoints: 20,
  },
  diagnostics: {
    energyDriftAmberFraction: 0.01,
    barycentreDriftAmberM: 1e-6,
    streamHz: 10,
    historySamples: 240,
  },
  time: {
    ladder: [1, 10, 100, 1000, 1e4, 1e5, 1e6, 1e7] as readonly number[],
    minScale: 0.001,
    maxScale: 1e7,
    solarDaySec: 86_400,
    julianYearSec: 31_557_600,
  },
  collisions: {
    modes: ['merge', 'bounce', 'pass'] as const,
    defaultMode: 'merge' as const,
    bounceRestitution: 1,
  },
  frames: ['inertial', 'follow', 'rotating'] as const,
  displayScales: {
    kmPerM: 1e-3,
    auPerM: 1 / 149_597_870_700,
    dayPerSec: 1 / 86_400,
    yearPerSec: 1 / 31_557_600,
    earthMassPerKg: 1 / 5.972_2e24,
    solarMassPerKg: 1 / 1.988_47e30,
  },
  constants: {
    auM: 149_597_870_700,
    earthMassKg: 5.972_2e24,
    solarMassKg: 1.988_47e30,
    earthMu: 3.986e14,
    earthRadiusM: 6.371e6,
    leoRadiusM: 6_771_000,
    geoPeriodSec: 86_400,
    moonSemiMajorM: 384_400_000,
    moonPeriodSec: 27.3 * 86_400,
    moonMassKg: 7.342e22,
    moonRadiusM: 1_737_400,
    sunMu: 1.327_124e20,
    sunRadiusM: 6.957e8,
    moonTidalAccel: 1.1e-6,
  },
  visuals: {
    starLightBudget: 3,
    lensingMinTier: 'high' as const,
    gridResolution: 32,
    gridWellDepthScale: 0.6,
    coronaSizeFactor: 2.1,
    starfieldCountByTier: { potato: 200, low: 600, medium: 1200, high: 2000, ultra: 2000 },
    cometTailPoints: 24,
    blackholeRingScale: 2.6,
  },
  presets: {
    directory: 'src/content/gravity',
    files: [
      '01-apple-drop.physia.json',
      '02-earth-moon.physia.json',
      '03-inner-solar.physia.json',
      '04-full-solar.physia.json',
      '05-binary-stars.physia.json',
      '06-figure-eight.physia.json',
      '07-galaxy-collision.physia.json',
      '08-hohmann-leo-geo.physia.json',
      '09-lagrange-playground.physia.json',
      '10-escape-velocity.physia.json',
    ] as readonly string[],
  },
  guided: {
    steps: 5,
    titleKey: 'grav.guided.title',
  },
  benchmarks: {
    tenKBodyStepMsMax: 500,
    previewMsByTier: { potato: 8, low: 8, medium: 4, high: 4, ultra: 4 },
    drawCallsSolar: { potato: 60, low: 90, medium: 120, high: 200, ultra: 200 },
  },
} as const;

export type GravityIntegratorId = (typeof GRAVITY_CONFIG.integrators)[number];
export type GravityCollisionMode = (typeof GRAVITY_CONFIG.collisions.modes)[number];
export type GravityFrameId = (typeof GRAVITY_CONFIG.frames)[number];
export type GravityMethod = 'auto' | 'direct' | 'barnes-hut';
