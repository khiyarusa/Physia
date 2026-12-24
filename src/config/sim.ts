/**
 * Stage 02 simulation core numeric configuration (deep/02 normative).
 */
export const SIM_CONFIG = {
  defaults: {
    dtHz: 120,
    gravity: [0, -9.81, 0] as readonly [number, number, number],
    airDensity: 1.225,
    integrator: 'semi-implicit-euler' as const,
    seed: 1,
    timeScale: 1,
  },
  integrators: ['semi-implicit-euler', 'rk4'] as const,
  dtOptions: [60, 120, 240] as const,
  timeScales: [0.1, 0.25, 0.5, 1, 2, 4] as const,
  limits: { minTimeScale: 0.1, maxTimeScale: 4 },
  frame: {
    maxDtMs: 250,
    maxStepsBaseAt120Hz: 8,
    baseHz: 120,
    droppedSlowRatio: 0.1,
    droppedWindowMs: 5000,
  },
  ranges: {
    mass: [0.01, 10_000],
    density: [10, 20_000],
    speed: 1000,
    springK: [0.1, 100_000],
    damping: [0, 10_000],
    dragK: [0, 10_000],
    gravityMax: 100,
    airDensity: [0, 100],
    temperature: [0, 10_000],
    friction: [0, 2],
    restitution: [0, 1],
    angularVelocity: 200,
  },
  snapshots: {
    intervalSimSec: 0.1,
    budgetBytes: 16 * 1024 * 1024,
    maxSnapshots: 1200,
    maxScrubSteps: 12,
    defaultRngState: 1,
  },
  probes: {
    capacity: 36_000,
    budgetBytes: 8 * 1024 * 1024,
    quantities: ['x', 'y', 'z', 'speed', 'acceleration', 'ke', 'pe', 'energy'] as const,
    csvMaxBytes: 5 * 1024 * 1024,
  },
  commands: {
    maxStack: 200,
    coalesceMs: 300,
  },
  worker: {
    pingMs: 1000,
    maxMisses: 3,
    sleepGraceMs: 5000,
    stateStride: 13,
    perfMessage: 'sim.slowed',
  },
  importGuards: {
    maxBytes: 10 * 1024 * 1024,
    maxEntities: 5000,
    backups: 3,
  },
  hash: {
    quantizeScale: 1e9,
    fnvOffset: 0xcbf29ce484222325n,
    fnvPrime: 0x100000001b3n,
  },
  canonical: {
    significantDigits: 12,
    indentSpaces: 2,
  },
  performance: {
    analytic500StepMsMax: 1.5,
    stateTransferMsMax: 0.3,
    snapshotCaptureMsMax: 0.5,
    scrubMsMax: 4,
    benchEntities: 500,
    benchSteps: 1000,
  },
  idePositions: {
    projectileRangeTolerance: 0.0001,
    projectilePositionToleranceM: 1e-6,
    springPeriodTolerance: 0.001,
    springEnergyDriftTolerance: 0.005,
    determinismSteps: 10_000,
  },
  inputLog: {
    maxEntries: 10_000,
  },
  id: {
    prefixLength: 10,
    suffixLength: 16,
    alphabet: '0123456789ABCDEFGHJKMNPQRSTVWXYZ',
  },
  ui: {
    defaultScreenshotSimTime: 2.5,
    autosaveIntervalMs: 30_000,
    uiTickMs: 100,
    rewindSeconds: 1,
    vectorSeconds: 0.1,
    vectorScaleLabel: 10,
    graphWidth: 270,
    graphHeight: 170,
    graphPadding: 30,
    graphMaxSamples: 400,
    graphSeriesColors: ['#F97316', '#22C55E'] as readonly [string, string],
    projectileDemo: {
      velocity: [7, 7, 0] as readonly [number, number, number],
      mass: 1,
      dragK: 0,
      position: [0, 0.5, 0] as readonly [number, number, number],
    },
    springDemo: {
      mass: 0.5,
      springK: 50,
      damping: 0.4,
      restX: 0,
      position: [1, 0.5, 0] as readonly [number, number, number],
      velocity: [0, 0, 0] as readonly [number, number, number],
    },
    camera: {
      projectile: {
        target: [3, 1.5, 0] as readonly [number, number, number],
        distance: 12,
        azimuth: 0.62,
        polar: 1.04,
      },
      spring: {
        target: [0, 0.8, 0] as readonly [number, number, number],
        distance: 10,
        azimuth: 0.62,
        polar: 1.04,
      },
    },
  },
} as const;

export type IntegratorId = (typeof SIM_CONFIG.integrators)[number];
export type DtHz = (typeof SIM_CONFIG.dtOptions)[number];
export type ProbeQuantity = (typeof SIM_CONFIG.probes.quantities)[number];
