import { SIM_CONFIG } from '../config/sim';
import type { IntegratorId } from '../config/sim';

export type Vec3 = [number, number, number];
export type Vec4 = [number, number, number, number];
export type ShapeId = string;

export type EntityKind = 'projectile' | 'spring-mass' | 'rigid-body' | string;

export type BodyType = 'dynamic' | 'kinematic' | 'fixed';
export type ColliderShape =
  | 'sphere'
  | 'box'
  | 'cylinder'
  | 'capsule'
  | 'convex-hull'
  | 'cone'
  | 'compound';

export interface ColliderIR {
  readonly id?: string;
  readonly shape: ColliderShape;
  /** Shape dimensions: sphere=[d,d,d], box=[w,h,d], cylinder/capsule=[d,h,d]. */
  size: Vec3;
  /** Local offset from body origin. */
  readonly offset?: Vec3;
  readonly rotation?: Vec4;
  /** Convex hull point cloud (local space, xyz triplets). */
  readonly points?: readonly number[];
}

export interface MaterialSpec {
  readonly density: number;
  readonly friction: number;
  readonly restitution: number;
}

export type MaterialRef = string | MaterialSpec;

export interface EntityAppearance {
  shape: ShapeId;
  size: Vec3;
  color: string;
  materialId: string;
}

export interface EntityIR {
  readonly id: string;
  readonly kind: EntityKind;
  name: string;
  position: Vec3;
  velocity: Vec3;
  params: Record<string, number>;
  appearance: EntityAppearance;
  /** Rigid body orientation (x, y, z, w); defaults to identity. */
  orientation?: Vec4;
  /** Rigid body angular velocity (rad/s). */
  angularVelocity?: Vec3;
  bodyType?: BodyType;
  /** Compound colliders (one rigid body, many colliders). */
  colliders?: ColliderIR[];
  /** Preset id or explicit density/friction/restitution values. */
  material?: MaterialRef;
  linearDamping?: number;
  angularDamping?: number;
  ccd?: boolean | 'auto';
  /** Fixed surface speed for conveyor belts (m/s along +x), simplified model. */
  surfaceVelocity?: number;
  /** Convex hull point cloud (xyz triplets) when using a hull collider. */
  convexPoints?: readonly number[];
  /** Sandbox palette tool id (v2); unknown ids are kept as inert placeholders. */
  toolId?: string;
  locked?: boolean;
  visible?: boolean;
  groupId?: string;
  /** Non-numeric v2 object options (logic bindings, force settings, etc.). */
  options?: Record<string, string | number | boolean>;
}

export type ConstraintType = 'hinge' | 'spring' | 'rope' | 'slider' | 'fixed' | 'ball' | 'pulley';

export interface JointMotorIR {
  readonly speed: number;
  readonly maxTorque: number;
}

export interface ConstraintIR {
  readonly id: string;
  readonly type: string;
  readonly a: string;
  readonly b: string;
  params: Record<string, number>;
  readonly anchorA?: Vec3;
  readonly anchorB?: Vec3;
  readonly axis?: Vec3;
  readonly limitsDeg?: [number, number];
  readonly limits?: [number, number];
  readonly motor?: JointMotorIR;
  readonly restLength?: number;
  readonly stiffness?: number;
  readonly damping?: number;
  readonly maxLength?: number;
  readonly breakForce?: number;
  /** Third endpoint for pulley/Atwood constraints (mass B), when needed. */
  readonly c?: string;
}

export interface ProbeIR {
  readonly id: string;
  readonly entityId: string;
  quantities: string[];
  readonly targetId?: string;
  readonly quantity?: string;
  readonly label?: string;
  readonly colorToken?: string;
  readonly uncertainty?: number;
}

export interface EnvironmentIR {
  gravity: Vec3;
  airDensity: number;
  dtHz: 60 | 120 | 240;
  integrator: IntegratorId;
  seed: number;
  timeScaleDefault: number;
}

export interface GravityEnvIR {
  G: number;
  softeningM: number;
  method: 'auto' | 'direct' | 'barnes-hut';
  theta: number;
  integrator: 'leapfrog' | 'yoshida4';
  dtSeconds: number;
  collisions: 'merge' | 'bounce' | 'pass';
  timeScale: number;
  frame: 'inertial' | 'follow' | 'rotating';
  adaptive?: boolean;
  /** Apple-drop comparison toggle: uniform g approximation (signed y, m/s²). */
  uniformGravityMps2?: number;
}

export interface FluidOutletIR {
  readonly side: 'left' | 'right';
  readonly yMinM: number;
  readonly yMaxM: number;
}

export interface FluidTankIR {
  readonly widthM: number;
  readonly heightM: number;
  readonly initialFillM: number;
  readonly spacingM?: number;
  readonly c0?: number;
  readonly alpha?: number;
  readonly xsph?: number;
  readonly surfaceTension?: number;
  readonly overflowY?: number;
  readonly outlet?: FluidOutletIR;
  readonly waveMakerSide?: 'left' | 'right';
  readonly initialFillRegions?: readonly {
    readonly x0M: number;
    readonly x1M: number;
    readonly y0M: number;
    readonly y1M: number;
  }[];
}

export interface FluidBodyIR {
  readonly id: string;
  readonly name?: string;
  readonly shape?: 'box' | 'sphere';
  readonly xM: number;
  readonly yM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly densityKgM3: number;
  readonly color?: string;
  readonly fixed?: boolean;
  readonly material?: string;
}

export interface FluidEmitterIR {
  readonly id: string;
  readonly xM: number;
  readonly yM: number;
  readonly vxMps: number;
  readonly vyMps: number;
  readonly ratePerSec: number;
  readonly spreadDeg: number;
  readonly dye: number;
  readonly enabled?: boolean;
  readonly color?: string;
}

export interface FluidDrainIR {
  readonly id: string;
  readonly xM: number;
  readonly yM: number;
  readonly radiusM: number;
  readonly ratePerSec: number;
  readonly enabled?: boolean;
}

export interface FluidPumpIR {
  readonly id: string;
  readonly inletXM: number;
  readonly inletYM: number;
  readonly outletXM: number;
  readonly outletYM: number;
  readonly radiusM: number;
  readonly ratePerSec: number;
  readonly outletVxMps: number;
  readonly outletVyMps: number;
  readonly enabled?: boolean;
}

export interface FluidStirrerIR {
  readonly id: string;
  readonly xM: number;
  readonly yM: number;
  readonly radiusM: number;
  readonly omegaRadPerSec: number;
  readonly enabled?: boolean;
}

export interface FluidRainIR {
  readonly id: string;
  readonly ratePerSec: number;
  readonly dropSpeedMps: number;
  readonly dye: number;
  readonly enabled?: boolean;
}

export interface FluidDyeIR {
  readonly id: string;
  readonly xM: number;
  readonly yM: number;
  readonly ratePerSec: number;
  readonly dye: number;
  readonly vxMps: number;
  readonly vyMps: number;
  readonly enabled?: boolean;
  readonly color?: string;
}

export interface FluidFloatIR {
  readonly id: string;
  readonly xM: number;
  readonly zM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly densityKgM3: number;
  readonly color?: string;
}

export interface FluidWaveMakerIR {
  readonly enabled: boolean;
  readonly amplitudeM: number;
  readonly frequencyHz: number;
}

export interface FluidHeightfieldIR {
  readonly sizeM: number;
  readonly depthM: number;
  readonly gridSize: 128 | 256 | 512;
  readonly damping: number;
  readonly reflectiveWalls?: boolean;
  readonly waveMaker?: FluidWaveMakerIR;
  readonly rainRatePerSec?: number;
  readonly floats?: readonly FluidFloatIR[];
}

export interface FluidVenturiIR {
  readonly inletAreaM2: number;
  readonly throatAreaM2: number;
  readonly inletVelocityMps: number;
  readonly lengthM: number;
  readonly densityKgM3?: number;
  readonly frictionFactor?: number;
  readonly fluctuationAmplitude?: number;
  readonly fluctuationHz?: number;
}

export interface FluidPipeIR {
  readonly radiusM: number;
  readonly lengthM: number;
  readonly deltaPressurePa: number;
  readonly viscosityPaS: number;
  readonly densityKgM3?: number;
  readonly radialCells?: number;
}

export interface FluidEnvIR {
  readonly mode: 'sph' | 'heightfield' | 'venturi' | 'pipe';
  readonly tank?: FluidTankIR;
  readonly viscosityModel?: 'morris' | 'artificial';
  readonly viscosity?: number;
  readonly gravityScale?: number;
  readonly maxParticles?: number;
  readonly maxSubsteps?: number;
  readonly dtSeconds?: number;
  readonly deterministic?: boolean;
  readonly bodies?: readonly FluidBodyIR[];
  readonly emitters?: readonly FluidEmitterIR[];
  readonly drains?: readonly FluidDrainIR[];
  readonly pumps?: readonly FluidPumpIR[];
  readonly stirrers?: readonly FluidStirrerIR[];
  readonly rain?: readonly FluidRainIR[];
  readonly dyes?: readonly FluidDyeIR[];
  readonly heightfield?: FluidHeightfieldIR;
  readonly venturi?: FluidVenturiIR;
  readonly pipe?: FluidPipeIR;
  readonly notes?: { readonly fa?: string; readonly en?: string };
}

export interface WaveSourceIR {
  readonly id: string;
  readonly kind: 'point' | 'line';
  readonly xM: number;
  readonly yM: number;
  readonly lengthM?: number;
  readonly angleDeg?: number;
  readonly frequencyHz: number;
  readonly amplitude: number;
  readonly phaseRad: number;
  readonly randomPhase?: boolean;
  readonly enabled?: boolean;
}

export interface WaveBarrierIR {
  readonly xM: number;
  readonly slitCount: number;
  readonly slitWidthM: number;
  readonly slitSpacingM: number;
}

export interface WaveTankIR {
  readonly sizeM: number;
  readonly gridSize?: number;
  readonly waveSpeedMps: number;
  readonly damping?: number;
  readonly absorbing?: boolean;
  readonly reflective?: boolean;
  readonly sources?: readonly WaveSourceIR[];
  readonly barrier?: WaveBarrierIR | null;
}

export interface WaveStringIR {
  readonly lengthM: number;
  readonly tensionN: number;
  readonly densityKgM: number;
  readonly endMode?: 'fixed-fixed' | 'fixed-free';
  readonly harmonic?: number;
  readonly amplitude?: number;
  readonly driven?: boolean;
  readonly driveFrequencyHz?: number;
  readonly damping?: number;
}

export interface WaveMembraneIR {
  readonly sizeM: number;
  readonly waveSpeedMps: number;
  readonly modeM: number;
  readonly modeN: number;
}

export interface WaveOpticsComponentIR {
  readonly id: string;
  readonly kind:
    | 'laser'
    | 'source'
    | 'lens-convex'
    | 'lens-concave'
    | 'mirror-plane'
    | 'mirror-concave'
    | 'mirror-convex'
    | 'prism'
    | 'slab'
    | 'aperture'
    | 'screen'
    | 'shutter'
    | 'sensor';
  readonly xM: number;
  readonly yM: number;
  readonly angleDeg: number;
  readonly focalM?: number;
  readonly apertureM?: number;
  readonly thicknessM?: number;
  readonly heightM?: number;
  readonly widthM?: number;
  readonly apexDeg?: number;
  readonly material?: string;
  readonly wavelengthNm?: number;
  readonly rayCount?: number;
  readonly coneDeg?: number;
  readonly enabled?: boolean;
}

export interface WaveOpticsIR {
  readonly wavelengthNm?: number;
  readonly rayCount?: number;
  readonly fresnelSplit?: boolean;
  readonly maxBounces?: number;
  readonly maxRays?: number;
  readonly components: readonly WaveOpticsComponentIR[];
}

export interface WaveSoundIR {
  readonly mode: 'doppler' | 'beats' | 'resonance';
  readonly frequencyHz: number;
  readonly secondFrequencyHz?: number;
  readonly waveform?: 'sine' | 'square' | 'sawtooth';
  readonly sourceSpeedMps?: number;
  readonly observerSpeedMps?: number;
  readonly temperatureC?: number;
  readonly tubeLengthM?: number;
  readonly sourceX?: number;
  readonly observerX?: number;
  readonly autoMove?: boolean;
}

export interface WaveEnvIR {
  readonly mode: 'ripple' | 'string' | 'membrane' | 'optics' | 'sound';
  readonly tank?: WaveTankIR;
  readonly string?: WaveStringIR;
  readonly membrane?: WaveMembraneIR;
  readonly optics?: WaveOpticsIR;
  readonly sound?: WaveSoundIR;
  readonly notes?: { readonly fa?: string; readonly en?: string };
}

export interface CircuitComponentIR {
  readonly id: string;
  readonly kind: string;
  params: Record<string, number>;
  position: Vec3;
  rotationY: number;
  readonly name?: string;
}

export interface CircuitWireIR {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  waypoints: Vec3[];
}

export interface CircuitIR {
  readonly components: readonly CircuitComponentIR[];
  readonly wires: readonly CircuitWireIR[];
  readonly wireResistance?: boolean;
}

export interface FieldSourceIR {
  readonly id: string;
  readonly kind: 'pointCharge' | 'dipole' | 'plates' | 'barMagnet' | 'solenoid' | 'wireCurrent';
  params: Record<string, number>;
  position: Vec3;
  orientation: Vec4;
}

export interface FieldsIR {
  readonly sources: readonly FieldSourceIR[];
  readonly probe?: { readonly xM: number; readonly yM: number };
  readonly testChargeC?: number;
  readonly showLines?: boolean;
  readonly showEquipotentials?: boolean;
  readonly showVectors?: boolean;
}

export interface LorentzIR {
  readonly particle: 'proton' | 'electron';
  readonly speedMps: number;
  readonly angleDeg?: number;
  readonly electricField?: Vec3;
  readonly magneticField?: Vec3;
  readonly preset?: string;
}

export interface HallIR {
  readonly currentA: number;
  readonly magneticFieldT: number;
  readonly density: number;
  readonly thicknessM: number;
  readonly carrierSign?: 'negative' | 'positive';
}

export interface MagnetIR {
  readonly sources?: readonly FieldSourceIR[];
  readonly lorentz?: LorentzIR;
  readonly hall?: HallIR;
}

export interface InductionIR {
  readonly kind: 'coil' | 'transformer';
  readonly turns?: number;
  readonly areaM2?: number;
  readonly magnetMomentAm2?: number;
  readonly speedMps?: number;
  readonly magnetOffsetM?: number;
  readonly loadOhm?: number;
  readonly circuitOpen?: boolean;
  readonly primaryTurns?: number;
  readonly secondaryTurns?: number;
  readonly primaryVoltageV?: number;
  readonly primaryResistanceOhm?: number;
  readonly secondaryResistanceOhm?: number;
  readonly coreLossW?: number;
  readonly sourceType?: 'ac' | 'dc';
  readonly frequencyHz?: number;
  readonly lossy?: boolean;
}

export interface MachineIR {
  readonly kind: 'motor' | 'generator';
  readonly voltageV?: number;
  readonly driveSpeed?: number;
  readonly loadTorque?: number;
  readonly loadResistanceOhm?: number;
  readonly ke?: number;
  readonly kt?: number;
  readonly armatureResistance?: number;
  readonly inertiaKgM2?: number;
  readonly damping?: number;
}

export interface ElectricityEnvIR {
  readonly mode: 'circuit' | 'fields' | 'magnet' | 'induction' | 'machine';
  readonly circuit?: CircuitIR;
  readonly fields?: FieldsIR;
  readonly magnet?: MagnetIR;
  readonly induction?: InductionIR;
  readonly machine?: MachineIR;
  readonly notes?: { readonly fa?: string; readonly en?: string };
}

export interface GasIR {
  readonly particleCount?: number;
  readonly species?: string;
  readonly temperatureK?: number;
  readonly moles?: number;
  readonly volumeM3?: number;
  readonly pistonMode?: 'locked' | 'free' | 'driven';
  readonly wallMode?: 'adiabatic' | 'isothermal' | 'heated';
  readonly targetTemperatureK?: number;
  readonly pistonSpeedMps?: number;
  readonly collisions?: boolean;
  readonly seed?: number;
}

export interface CycleIR {
  readonly kind: 'carnot' | 'otto' | 'diesel' | 'stirling' | 'refrigerator';
  readonly thK?: number;
  readonly tcK?: number;
  readonly t1K?: number;
  readonly p1Pa?: number;
  readonly compressionRatio?: number;
  readonly cutoffRatio?: number;
  readonly gamma?: number;
  readonly moles?: number;
  readonly heatInputJ?: number;
  readonly regenerator?: number;
}

export interface ConductionIR {
  readonly material?: string;
  readonly nodes?: number;
  readonly lengthM?: number;
  readonly areaM2?: number;
  readonly hotK?: number;
  readonly coldK?: number;
}

export interface RadiationIR {
  readonly mode?: 'stefan' | 'cooling';
  readonly emissivity?: number;
  readonly areaM2?: number;
  readonly tempK?: number;
  readonly envK?: number;
  readonly coolingK?: number;
}

export interface PhaseIR {
  readonly massKg?: number;
  readonly heaterPowerW?: number;
  readonly energyJ?: number;
}

export interface ThermoEnvIR {
  readonly mode: 'gas' | 'cycles' | 'conduction' | 'radiation' | 'phase';
  readonly gas?: GasIR;
  readonly cycle?: CycleIR;
  readonly conduction?: ConductionIR;
  readonly radiation?: RadiationIR;
  readonly phase?: PhaseIR;
  readonly notes?: { readonly fa?: string; readonly en?: string };
}

export interface RelativityIR {
  readonly mode: 'relativity';
  readonly topic: 'light-clock' | 'length' | 'velocity' | 'twin' | 'doppler' | 'energy';
  readonly beta?: number;
  readonly probeBeta?: number;
  readonly distanceLy?: number;
  readonly approach?: boolean;
  readonly massKg?: number;
  readonly smoothTurnaround?: boolean;
  readonly phase?: number;
  readonly seed?: number;
}

export interface SlitIR {
  readonly lambdaNm?: number;
  readonly dMm?: number;
  readonly Lm?: number;
  readonly slitWidthUm?: number;
  readonly detector?: boolean;
  readonly visibility?: number;
  readonly speedHz?: number;
  readonly seed?: number;
}

export interface BoxIR {
  readonly lengthNm?: number;
  readonly n?: number;
  readonly superpose?: boolean;
  readonly phase?: number;
  readonly seed?: number;
}

export interface TunnelingIR {
  readonly energyEv?: number;
  readonly barrierEv?: number;
  readonly widthNm?: number;
  readonly seed?: number;
}

export interface OrbitalIR {
  readonly n?: number;
  readonly l?: number;
  readonly m?: number;
  readonly seed?: number;
}

export interface PhotoelectricIR {
  readonly metal?: 'Cs' | 'Na' | 'Zn';
  readonly lambdaNm?: number;
  readonly intensity?: number;
  readonly seed?: number;
}

export interface UncertaintyIR {
  readonly sigmaXPm?: number;
  readonly seed?: number;
}

export interface BalmerIR {
  readonly nUpper?: number;
  readonly nLower?: number;
  readonly seed?: number;
}

export interface QuantumIR {
  readonly mode: 'quantum';
  readonly topic:
    | 'slit'
    | 'box'
    | 'tunneling'
    | 'orbital'
    | 'balmer'
    | 'photoelectric'
    | 'uncertainty';
  readonly slit?: SlitIR;
  readonly box?: BoxIR;
  readonly tunneling?: TunnelingIR;
  readonly orbital?: OrbitalIR;
  readonly balmer?: BalmerIR;
  readonly photoelectric?: PhotoelectricIR;
  readonly uncertainty?: UncertaintyIR;
}

export interface RqLocalized {
  readonly en: string;
  readonly fa: string;
}

export interface RqModelCardIR {
  readonly shows: RqLocalized;
  readonly doesNotShow: RqLocalized;
  readonly formula: string;
  readonly scale: RqLocalized;
  readonly tryThis: RqLocalized;
}

export interface RqContentIR {
  readonly goal: RqLocalized;
  readonly setup: RqLocalized;
  readonly expected: RqLocalized;
  readonly law: RqLocalized;
  readonly limits: RqLocalized;
  readonly hints: readonly [RqLocalized, RqLocalized, RqLocalized];
  readonly solution: RqLocalized;
  readonly modelCard: RqModelCardIR;
  readonly validationRef: string;
}

export interface CameraIR {
  target: Vec3;
  distance: number;
  azimuth: number;
  polar: number;
}

export interface GroupIR {
  readonly id: string;
  name: string;
  memberIds: string[];
}

export interface LogicNodeIR {
  readonly id: string;
  readonly kind: string;
  params: Record<string, number | string | boolean>;
  boundObjectId?: string;
  position: [number, number];
  enabled?: boolean;
}

export interface WirePortRef {
  readonly nodeId: string;
  readonly port: string;
}

export interface WireIR {
  readonly id: string;
  readonly from: WirePortRef;
  readonly to: WirePortRef;
}

export interface SceneMetaIR {
  description?: string;
  tags: string[];
  thumbnail?: string;
  preset?: {
    readonly id: string;
    readonly source: string;
    readonly epoch?: string;
    readonly lengthScale?: string;
    readonly timeScale?: string;
    readonly massScale?: string;
    readonly notesFa?: string;
    readonly notesEn?: string;
    readonly scaleFactor?: number;
    readonly timeFactor?: number;
    readonly massFactor?: number;
    readonly suggestedSpeed?: number;
    readonly displayWarpSqrtUnits?: number;
  };
}

export interface DataGraphLayoutIR {
  readonly dock: 'floating' | 'bottom' | 'side';
  readonly collapsed: boolean;
  readonly xMode: 'time' | 'xy';
  readonly xSeriesId?: string;
  readonly ySeriesId?: string;
  readonly logX?: boolean;
  readonly logY?: boolean;
}

export interface EmbeddedSeriesIR {
  readonly probeId: string;
  readonly label: string;
  readonly quantity: string;
  readonly targetId: string;
  readonly unit: string;
  readonly dimension: readonly number[];
  readonly t: readonly number[];
  readonly v: readonly number[];
}

export interface DataRecordingRefIR {
  readonly id: string;
  readonly sessionId: string;
  readonly sceneHash: string;
  readonly samplePeriodSec: number;
  readonly seriesCount: number;
  readonly checksum: string;
  readonly embedded?: { readonly series: readonly EmbeddedSeriesIR[] };
}

export interface SceneDocument {
  readonly schemaVersion: 1 | 2 | 3;
  readonly id: string;
  name: string;
  readonly createdAt: string;
  modifiedAt: string;
  environment: EnvironmentIR;
  entities: EntityIR[];
  constraints: ConstraintIR[];
  probes: ProbeIR[];
  dataGraph?: DataGraphLayoutIR;
  dataRecordings?: DataRecordingRefIR[];
  camera: CameraIR;
  lab: string;
  gravity?: GravityEnvIR;
  fluid?: FluidEnvIR;
  wave?: WaveEnvIR;
  electricity?: ElectricityEnvIR;
  thermo?: ThermoEnvIR;
  relativity?: RelativityIR;
  quantum?: QuantumIR;
  rqContent?: RqContentIR;
  groups?: GroupIR[];
  logic?: LogicNodeIR[];
  wires?: WireIR[];
  meta?: SceneMetaIR;
}

export interface ValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly messageKey: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: ValidationIssue[];
  readonly warnings: ValidationIssue[];
  readonly doc: SceneDocument | null;
  readonly inertEntityIds: readonly string[];
}

const defaultGravity = (): Vec3 => [...SIM_CONFIG.defaults.gravity] as Vec3;

export function createDefaultSceneDocument(options?: {
  readonly name?: string;
  readonly seed?: number;
  readonly lab?: string;
  readonly nowIso?: string;
  readonly idSequence?: number;
}): SceneDocument {
  const seed = options?.seed ?? SIM_CONFIG.defaults.seed;
  const now = options?.nowIso ?? '1970-01-01T00:00:00.000Z';
  return {
    schemaVersion: 3,
    id: `scene-${seed}-${options?.idSequence ?? 0}`,
    name: options?.name ?? 'Untitled scene',
    createdAt: now,
    modifiedAt: now,
    environment: {
      gravity: defaultGravity(),
      airDensity: SIM_CONFIG.defaults.airDensity,
      dtHz: SIM_CONFIG.defaults.dtHz,
      integrator: SIM_CONFIG.defaults.integrator,
      seed,
      timeScaleDefault: SIM_CONFIG.defaults.timeScale,
    },
    entities: [],
    constraints: [],
    probes: [],
    dataGraph: { dock: 'floating', collapsed: false, xMode: 'time' },
    dataRecordings: [],
    camera: { target: [0, 1.5, 0], distance: 15, azimuth: 0.62, polar: 1.04 },
    lab: options?.lab ?? 'mechanics',
    groups: [],
    logic: [],
    wires: [],
    meta: { tags: [] },
  };
}

export function createProjectileEntity(
  id: string,
  options?: {
    readonly name?: string;
    readonly position?: Vec3;
    readonly velocity?: Vec3;
    readonly mass?: number;
    readonly dragK?: number;
    readonly color?: string;
  },
): EntityIR {
  return {
    id,
    kind: 'projectile',
    name: options?.name ?? 'Projectile',
    position: options?.position ?? [0, 1, 0],
    velocity: options?.velocity ?? [10, 10, 0],
    params: {
      mass: options?.mass ?? 1,
      dragK: options?.dragK ?? 0,
    },
    appearance: {
      shape: 'sphere',
      size: [0.35, 0.35, 0.35],
      color: options?.color ?? '#F97316',
      materialId: 'glossy',
    },
  };
}

export function createSpringMassEntity(
  id: string,
  options?: {
    readonly name?: string;
    readonly position?: Vec3;
    readonly velocity?: Vec3;
    readonly mass?: number;
    readonly springK?: number;
    readonly damping?: number;
    readonly restX?: number;
    readonly color?: string;
  },
): EntityIR {
  return {
    id,
    kind: 'spring-mass',
    name: options?.name ?? 'Spring mass',
    position: options?.position ?? [1, 1, 0],
    velocity: options?.velocity ?? [0, 0, 0],
    params: {
      mass: options?.mass ?? 0.5,
      springK: options?.springK ?? 50,
      damping: options?.damping ?? 0,
      restX: options?.restX ?? 0,
    },
    appearance: {
      shape: 'box',
      size: [0.5, 0.5, 0.5],
      color: options?.color ?? '#22C55E',
      materialId: 'glossy',
    },
  };
}

export function isFiniteVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

export function isFiniteVec4(value: unknown): value is Vec4 {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

export interface RigidBodyOptions {
  readonly id: string;
  readonly name?: string;
  readonly shape?: 'sphere' | 'box' | 'cylinder' | 'capsule';
  readonly size?: Vec3;
  readonly position?: Vec3;
  readonly velocity?: Vec3;
  readonly orientation?: Vec4;
  readonly angularVelocity?: Vec3;
  readonly bodyType?: BodyType;
  readonly material?: MaterialRef;
  readonly color?: string;
  readonly visualMaterialId?: string;
  readonly colliders?: ColliderIR[];
  readonly linearDamping?: number;
  readonly angularDamping?: number;
  readonly ccd?: boolean | 'auto';
  readonly surfaceVelocity?: number;
  readonly mass?: number;
  readonly convexPoints?: readonly number[];
}

export function createRigidBodyEntity(options: RigidBodyOptions): EntityIR {
  const shape = options.shape ?? 'box';
  const size = options.size ?? [1, 1, 1];
  const material = options.material ?? 'wood';
  return {
    id: options.id,
    kind: 'rigid-body',
    name: options.name ?? options.id,
    position: options.position ? [...options.position] : [0, 1, 0],
    velocity: options.velocity ? [...options.velocity] : [0, 0, 0],
    params: options.mass !== undefined ? { mass: options.mass } : {},
    appearance: {
      shape,
      size: [...size] as Vec3,
      color: options.color ?? '#F97316',
      materialId: options.visualMaterialId ?? 'matte',
    },
    orientation: options.orientation ? [...options.orientation] : [0, 0, 0, 1],
    angularVelocity: options.angularVelocity ? [...options.angularVelocity] : [0, 0, 0],
    bodyType: options.bodyType ?? 'dynamic',
    ...(options.colliders
      ? {
          colliders: options.colliders.map((collider) => ({
            ...collider,
            size: [...collider.size] as Vec3,
            ...(collider.offset ? { offset: [...collider.offset] as Vec3 } : {}),
            ...(collider.rotation ? { rotation: [...collider.rotation] as Vec4 } : {}),
            ...(collider.points ? { points: [...collider.points] } : {}),
          })),
        }
      : {}),
    material: typeof material === 'string' ? material : { ...material },
    linearDamping: options.linearDamping ?? 0,
    angularDamping: options.angularDamping ?? 0,
    ccd: options.ccd ?? 'auto',
    ...(options.surfaceVelocity !== undefined ? { surfaceVelocity: options.surfaceVelocity } : {}),
    ...(options.convexPoints ? { convexPoints: [...options.convexPoints] } : {}),
  };
}

export function createConstraint(options: {
  readonly id: string;
  readonly type: ConstraintType;
  readonly a: string;
  readonly b: string;
  readonly anchorA?: Vec3;
  readonly anchorB?: Vec3;
  readonly axis?: Vec3;
  readonly limitsDeg?: [number, number];
  readonly limits?: [number, number];
  readonly motor?: JointMotorIR;
  readonly restLength?: number;
  readonly stiffness?: number;
  readonly damping?: number;
  readonly maxLength?: number;
  readonly breakForce?: number;
  readonly c?: string;
  readonly params?: Record<string, number>;
}): ConstraintIR {
  return {
    id: options.id,
    type: options.type,
    a: options.a,
    b: options.b,
    params: options.params ? { ...options.params } : {},
    ...(options.anchorA ? { anchorA: [...options.anchorA] as Vec3 } : {}),
    ...(options.anchorB ? { anchorB: [...options.anchorB] as Vec3 } : {}),
    ...(options.axis ? { axis: [...options.axis] as Vec3 } : {}),
    ...(options.limitsDeg ? { limitsDeg: [...options.limitsDeg] as [number, number] } : {}),
    ...(options.limits ? { limits: [...options.limits] as [number, number] } : {}),
    ...(options.motor ? { motor: { ...options.motor } } : {}),
    ...(options.restLength !== undefined ? { restLength: options.restLength } : {}),
    ...(options.stiffness !== undefined ? { stiffness: options.stiffness } : {}),
    ...(options.damping !== undefined ? { damping: options.damping } : {}),
    ...(options.maxLength !== undefined ? { maxLength: options.maxLength } : {}),
    ...(options.breakForce !== undefined ? { breakForce: options.breakForce } : {}),
    ...(options.c !== undefined ? { c: options.c } : {}),
  };
}
