/**
 * Stage 04 Sandbox builder configuration. All tunables live here (docs 17, stage-04).
 */
export const SANDBOX_CONFIG = {
  schemaVersion: 2,
  history: {
    maxNodes: 500,
    coalesceMs: 300,
    checkpointLabel: 'checkpoint',
  },
  groups: {
    maxDepth: 4,
  },
  logic: {
    checkDebounceMs: 0,
    maxNodes: 250,
    maxWires: 500,
    maxNodesPerTickByTier: { potato: 200, low: 500, medium: 1000, high: 2000, ultra: 2000 },
    timerMinSec: 0.01,
    timerDefaultSec: 0.5,
    counterDefaultTarget: 3,
    compareHysteresis: 0.01,
    defaultZoneSize: [1.5, 1.5, 1.5] as readonly [number, number, number],
    spawnMax: 200,
    spawnRateLimitPerSec: 20,
    pulseMs: 320,
    wirePulseDash: 8,
  },
  snap: {
    gridsM: [0.05, 0.1, 0.5, 1] as readonly number[],
    defaultGridM: 0.1,
    anglesDeg: [5, 15, 45] as readonly number[],
    defaultAngleDeg: 15,
    surfaceSnap: true,
    modifiersInvert: true,
  },
  gizmo: {
    axisLengthPx: 46,
    handleHitPx: 22,
    touchHitPx: 44,
    rotateRadiusPx: 62,
    scaleSizePx: 16,
    dragThresholdPx: 4,
    minScale: 0.05,
    maxScale: 20,
  },
  autosave: {
    debounceMs: 2_000,
    backups: 3,
    storagePrefix: 'physia.sandbox.',
  },
  gallery: {
    storageKey: 'physia.sandbox.gallery.v1',
    maxItems: 50,
    maxBytes: 2_000_000,
    thumbnailWidth: 512,
    thumbnailHeight: 320,
  },
  selection: {
    marqueeMinPx: 6,
    duplicateOffsetM: 0.4,
    distributeMaxItems: 50,
  },
  limits: {
    maxObjects: 2_000,
    warnObjects: 800,
    maxGroups: 200,
    maxTargetsPerLogicNode: 8,
    maxSpawnBodies: 200,
    minObjectSizeM: 0.05,
    maxObjectSizeM: 10,
    magneticMinRadius: 0.25,
    magneticMaxForce: 500,
    fanDefaultSpeed: 4,
    fanDefaultArea: 1.5,
    fanDragCoeff: 1.0,
    gravityZoneMax: 100,
    impulseJ0Max: 25,
    impulseRadiusMax: 5,
    launcherMaxSpeed: 60,
    launcherDefaultSpeed: 8,
    launcherDefaultAngleDeg: 35,
    wheelRadius: 0.25,
    ropeSegments: 6,
  },
  starters: {
    directory: 'src/content/sandbox',
    files: [
      '01-first-machine.physia.json',
      '02-seesaw-balance.physia.json',
      '03-domino-run.physia.json',
      '04-pendulum-clock.physia.json',
      '05-cannon-target.physia.json',
      '06-bridge-truss.physia.json',
      '07-orbit-system.physia.json',
      '08-ripple-tank.physia.json',
    ] as readonly string[],
  },
  benchmarks: {
    collapseBoxes: 600,
    dominoes: 500,
    logicNodes: 1000,
    editingObjects: 1000,
    pickingBudgetMsByTier: { potato: 2, low: 1.5, medium: 1, high: 1, ultra: 1 },
    logicBudgetNodesByTier: { potato: 200, low: 500, medium: 1000, high: 2000, ultra: 2000 },
    activeBodiesByTier: { potato: 150, low: 300, medium: 600, high: 1500, ultra: 1500 },
    drawCallsByTier: { potato: 80, low: 110, medium: 150, high: 250, ultra: 250 },
  },
  thumbnail: {
    seed: 17,
    background: '#0f172a',
    floorColor: '#334155',
  },
  modelNotes: {
    gravity: 'Uniform gravity field (flat-field approximation).',
    pulley: 'Ideal massless frictionless pulley with vertical strands.',
    rope: 'Inextensible taut-only rope (ideal distance constraint).',
    spring: 'Explicit force spring at 120 Hz with stability clamp.',
    conveyor: 'Moving-surface friction boundary; belt speed clamps at μ·g.',
    impulse:
      'Radial impulse J(r) = J0·max(0, 1 − r/R), capped and labelled an impulse model, not combustion.',
    magnet:
      'Simplified inverse-square magnet capped at r_min; full dipole fields belong to the E&M lab.',
    fan: 'Quadratic drag-model wind zone (approximation).',
    gravityZone:
      'Uniform local gravity override inside the volume; sharp boundary is a model artefact.',
    launcher:
      'Gives the bound projectile an initial velocity; honest projectile physics afterwards.',
    compound:
      'Single rigid body built from compound colliders; rendered as its bounding primitive.',
    container: 'Single rigid body with 5 colliders (floor + walls); rendered as a bin.',
  },
} as const;

export type SandboxConfig = typeof SANDBOX_CONFIG;
export type LogicKind =
  | 'sensor.touch'
  | 'sensor.zone'
  | 'sensor.speed'
  | 'sensor.fluidLevel'
  | 'sensor.lightScreen'
  | 'timer'
  | 'counter'
  | 'compare'
  | 'gate.and'
  | 'gate.or'
  | 'gate.not'
  | 'action.impulse'
  | 'action.motor'
  | 'action.pump'
  | 'action.drain'
  | 'action.emitter'
  | 'action.source'
  | 'action.laser'
  | 'action.shutter'
  | 'action.spawn'
  | 'action.destroy'
  | 'action.sound'
  | 'action.camera'
  | 'delay';

export type PortType = 'signal' | 'number' | 'boolean';
