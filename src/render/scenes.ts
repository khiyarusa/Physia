import { RENDER_CONFIG } from '../config/render';
import { tokens } from '../design/tokens';
import { mulberry32 } from './random';
import type {
  BodyDescriptor,
  BodyShape,
  MaterialId,
  SceneDescriptor,
  SceneProp,
  Transform,
} from './types';

const TWO_PI = Math.PI * 2;
const RING_PHASE = 0.45;
const RING_COLOR_SHIFT = 3;
const RING_4_COLOR_MOD = 4;
const HALF = 0.5;

const LAB_COLORS = Object.values(tokens.color.labs);
interface HeroSlotPlan {
  readonly shape: BodyShape;
  readonly materialId: MaterialId;
  readonly emissiveColor?: string;
}

const G = 'glossy' as const;
const M = 'metal' as const;
const X = 'matte' as const;
const R = 'rubber' as const;
const W = 'wood' as const;
const GL = 'glass' as const;
const I = 'ice' as const;
const E = 'emissive' as const;

const RING_PLANS: readonly (readonly HeroSlotPlan[])[] = [
  [{ shape: 'sphere', materialId: G }],
  [
    { shape: 'sphere', materialId: G },
    { shape: 'sphere', materialId: GL },
    { shape: 'sphere', materialId: G },
    { shape: 'sphere', materialId: I },
    { shape: 'sphere', materialId: GL },
    { shape: 'sphere', materialId: G },
    { shape: 'sphere', materialId: I },
    { shape: 'sphere', materialId: G },
  ],
  [
    { shape: 'box', materialId: G },
    { shape: 'box', materialId: X },
    { shape: 'box', materialId: W },
    { shape: 'cylinder', materialId: M },
    { shape: 'box', materialId: G },
    { shape: 'box', materialId: X },
    { shape: 'cylinder', materialId: G },
    { shape: 'box', materialId: W },
    { shape: 'cylinder', materialId: M },
    { shape: 'box', materialId: X },
  ],
  [
    { shape: 'capsule', materialId: R },
    { shape: 'cylinder', materialId: M },
    { shape: 'sphere', materialId: G },
    { shape: 'cylinder', materialId: G },
    { shape: 'capsule', materialId: R },
    { shape: 'sphere', materialId: GL },
    { shape: 'cylinder', materialId: M },
    { shape: 'sphere', materialId: I },
    { shape: 'capsule', materialId: R },
    { shape: 'sphere', materialId: G },
    { shape: 'sphere', materialId: E, emissiveColor: tokens.color.labs.mechanics },
  ],
  [
    { shape: 'sphere', materialId: G },
    { shape: 'sphere', materialId: GL },
    { shape: 'sphere', materialId: E, emissiveColor: tokens.color.vectors.default.magneticField },
    { shape: 'sphere', materialId: I },
    { shape: 'sphere', materialId: G },
    { shape: 'box', materialId: W },
    { shape: 'sphere', materialId: GL },
    { shape: 'sphere', materialId: E, emissiveColor: tokens.color.labs.waves },
    { shape: 'capsule', materialId: R },
    { shape: 'sphere', materialId: E, emissiveColor: tokens.color.vectors.default.magneticField },
  ],
];

function sizeVector(shape: BodyShape, size: number): readonly [number, number, number] {
  const factors = RENDER_CONFIG.hero.shapeFactors[shape];
  return [size * factors[0], size * factors[1], size * factors[2]];
}

export interface HeroSceneBundle {
  readonly descriptor: SceneDescriptor;
  readonly transforms: ReadonlyMap<string, Transform>;
  updateTransforms: (timeSeconds: number) => ReadonlyMap<string, Transform>;
}

export function createHeroScene(theme: 'light' | 'dark'): HeroSceneBundle {
  const cfg = RENDER_CONFIG.hero;
  const rng = mulberry32(cfg.seed);
  const bodies: HeroBodyDescriptorPlan[] = [];
  const transforms = new Map<string, Transform>();
  let bodyIndex = 0;

  cfg.ringCounts.forEach((count, ring) => {
    const radius = cfg.ringRadii[ring] ?? 2;
    const height = cfg.ringHeights[ring] ?? 1;
    const ringPlan = RING_PLANS[ring] ?? [];
    for (let i = 0; i < Math.min(count, ringPlan.length); i += 1) {
      const slot = ringPlan[i];
      if (!slot) {
        continue;
      }
      const angle = (i / Math.max(1, count)) * TWO_PI + ring * RING_PHASE;
      const size = ring === 0 ? cfg.centerSize : rng.range(cfg.sizeMin, cfg.sizeMax);
      const colorIndex = (bodyIndex + ring * RING_COLOR_SHIFT) % LAB_COLORS.length;
      const color =
        slot.materialId === 'emissive'
          ? (slot.emissiveColor ?? tokens.color.labs.mechanics)
          : (LAB_COLORS[colorIndex] ?? tokens.color.labs.mechanics);
      const id = `hero-${bodyIndex}`;
      const descriptor: BodyDescriptor = {
        id,
        shape: slot.shape,
        size: sizeVector(slot.shape, size),
        materialId: slot.materialId,
        color,
        castShadow: true,
        receiveShadow: true,
      };
      bodies.push({
        descriptor,
        ring,
        angle,
        radius,
        baseHeight: height,
        phase: rng.range(0, TWO_PI),
        spin: rng.range(-1, 1) * cfg.spinSpeed,
      });
      transforms.set(id, {
        position: [0, height, 0],
        quaternion: [0, 0, 0, 1],
      });
      bodyIndex += 1;
    }
  });

  const descriptors = bodies.map((plan) => plan.descriptor);

  const props: readonly SceneProp[] = [
    {
      id: 'spring-a',
      kind: 'spring',
      color: tokens.color.neutral.dark[200],
      coils: RENDER_CONFIG.hero.springCoils,
      radius: RENDER_CONFIG.hero.springRadius,
      height: RENDER_CONFIG.hero.springHeight,
    },
    {
      id: 'spring-b',
      kind: 'spring',
      color: tokens.color.neutral.dark[200],
      coils: RENDER_CONFIG.hero.springCoils,
      radius: RENDER_CONFIG.hero.springRadius,
      height: RENDER_CONFIG.hero.springHeight,
    },
  ];

  const descriptor: SceneDescriptor = {
    id: 'hero',
    lab: 'mechanics',
    accentHex: tokens.color.labs.mechanics,
    theme,
    bodies: descriptors,
    floor: true,
    grid: true,
    props,
    camera: RENDER_CONFIG.hero.camera,
  };

  const updateTransforms = (timeSeconds: number): ReadonlyMap<string, Transform> => {
    for (const plan of bodies) {
      const transform = transforms.get(plan.descriptor.id);
      if (!transform) {
        continue;
      }
      const orbitDirection =
        plan.ring === 0 ? 0 : timeSeconds * cfg.orbitSpeed * (plan.ring % 2 === 0 ? 1 : -1);
      const angle = plan.angle + orbitDirection;
      const bob = Math.sin(timeSeconds * cfg.bobSpeed + plan.phase) * cfg.bobAmplitude;
      const x = Math.sin(angle) * plan.radius;
      const z = Math.cos(angle) * plan.radius;
      const y = plan.baseHeight + bob;
      const spinAngle = timeSeconds * plan.spin + plan.phase;
      const half = spinAngle * HALF;
      const position = transform.position as [number, number, number];
      const quaternion = transform.quaternion as [number, number, number, number];
      position[0] = x;
      position[1] = y;
      position[2] = z;
      quaternion[0] = 0;
      quaternion[1] = Math.sin(half);
      quaternion[2] = 0;
      quaternion[3] = Math.cos(half);
    }
    return transforms;
  };

  updateTransforms(0);

  return { descriptor, transforms, updateTransforms };
}

interface HeroBodyDescriptorPlan {
  readonly descriptor: BodyDescriptor;
  readonly ring: number;
  readonly angle: number;
  readonly radius: number;
  readonly baseHeight: number;
  readonly phase: number;
  readonly spin: number;
}

export interface BenchSceneBundle {
  readonly descriptor: SceneDescriptor;
  readonly transforms: ReadonlyMap<string, Transform>;
}

export function createBenchInstancingScene(theme: 'light' | 'dark'): BenchSceneBundle {
  const cfg = RENDER_CONFIG.bench;
  const bodies: BodyDescriptor[] = [];
  const transforms = new Map<string, Transform>();
  const rows = Math.ceil(cfg.sphereCount / cfg.sphereCols);
  for (let i = 0; i < cfg.sphereCount; i += 1) {
    const col = i % cfg.sphereCols;
    const row = Math.floor(i / cfg.sphereCols);
    const x = (col - (cfg.sphereCols - 1) * HALF) * cfg.sphereSpacing;
    const z = (row - (rows - 1) * HALF) * cfg.sphereSpacing;
    const y =
      cfg.sphereBaseY +
      Math.sin(col * cfg.waveFrequency) * Math.cos(row * cfg.waveFrequency) * cfg.waveAmplitude;
    const id = `bench-s-${i}`;
    bodies.push({
      id,
      shape: 'sphere',
      size: [cfg.sphereSize, cfg.sphereSize, cfg.sphereSize],
      materialId: 'glossy',
      color: LAB_COLORS[i % cfg.colorCount] ?? tokens.color.labs.mechanics,
      castShadow: false,
      receiveShadow: false,
    });
    transforms.set(id, { position: [x, y, z], quaternion: [0, 0, 0, 1] });
  }
  const boxRows = Math.ceil(cfg.boxCount / cfg.boxCols);
  for (let i = 0; i < cfg.boxCount; i += 1) {
    const col = i % cfg.boxCols;
    const row = Math.floor(i / cfg.boxCols);
    const x = cfg.boxOffsetX + (col - (cfg.boxCols - 1) * HALF) * cfg.boxSpacing;
    const z = cfg.boxOffsetZ + (row - (boxRows - 1) * HALF) * cfg.boxSpacing;
    const id = `bench-b-${i}`;
    bodies.push({
      id,
      shape: 'box',
      size: [cfg.boxSize, cfg.boxSize, cfg.boxSize],
      materialId: 'matte',
      color: LAB_COLORS[(i + RING_4_COLOR_MOD) % cfg.colorCount] ?? tokens.color.labs.gravity,
      castShadow: false,
      receiveShadow: false,
    });
    transforms.set(id, { position: [x, cfg.boxBaseY, z], quaternion: [0, 0, 0, 1] });
  }
  return {
    descriptor: {
      id: 'bench-instancing',
      lab: 'mechanics',
      accentHex: tokens.color.labs.fluids,
      theme,
      bodies,
      floor: true,
      grid: true,
      camera: RENDER_CONFIG.bench.camera,
    },
    transforms,
  };
}
export interface GravityShowcaseBundle {
  readonly descriptor: SceneDescriptor;
  readonly transforms: ReadonlyMap<string, Transform>;
  readonly updateTransforms: (timeSeconds: number) => ReadonlyMap<string, Transform>;
}

/** Gravity showcase: a live miniature system with a glowing star, planets, a moon,
 *  an asteroid belt and a star backdrop — real orbital motion, not floating props. */
export function createGravityShowcaseScene(theme: 'light' | 'dark'): GravityShowcaseBundle {
  const cfg = RENDER_CONFIG.showcase.gravity;
  const rng = mulberry32(cfg.beltSeed);
  const bodies: BodyDescriptor[] = [];
  const transforms = new Map<string, Transform>();
  const starRng = mulberry32(cfg.starSeed);

  bodies.push({
    id: 'sun',
    shape: 'sphere',
    size: [cfg.sunSize, cfg.sunSize, cfg.sunSize],
    materialId: 'emissive',
    color: cfg.sunColor,
    castShadow: false,
    receiveShadow: false,
  });
  transforms.set('sun', { position: [0, cfg.sunY, 0], quaternion: [0, 0, 0, 1] });

  interface PlanetPlan {
    readonly id: string;
    readonly radius: number;
    readonly size: number;
    readonly speed: number;
    readonly angle: number;
    readonly y: number;
    readonly tilt: number;
    readonly phase: number;
    readonly eccentricity: number;
    readonly material: MaterialId;
    readonly color: string;
    readonly moon?: {
      readonly radius: number;
      readonly size: number;
      readonly speed: number;
      readonly color: string;
    };
  }
  const planets: readonly PlanetPlan[] = cfg.planets;
  for (const planet of planets) {
    bodies.push({
      id: `planet-${planet.id}`,
      shape: 'sphere',
      size: [planet.size, planet.size, planet.size],
      materialId: planet.material,
      color: planet.color,
      castShadow: true,
      receiveShadow: true,
    });
    transforms.set(`planet-${planet.id}`, { position: [0, planet.y, 0], quaternion: [0, 0, 0, 1] });
    if (planet.moon) {
      bodies.push({
        id: `moon-${planet.id}`,
        shape: 'sphere',
        size: [planet.moon.size, planet.moon.size, planet.moon.size],
        materialId: 'glossy',
        color: planet.moon.color,
        castShadow: true,
        receiveShadow: false,
      });
      transforms.set(`moon-${planet.id}`, { position: [0, planet.y, 0], quaternion: [0, 0, 0, 1] });
    }
  }

  for (let i = 0; i < cfg.beltCount; i += 1) {
    const id = `belt-${i}`;
    const size = cfg.beltSize * (0.55 + rng.range(0, 1));
    bodies.push({
      id,
      shape: 'box',
      size: [size, size * 0.8, size],
      materialId: 'matte',
      color: LAB_COLORS[(i + 2) % LAB_COLORS.length] ?? tokens.color.labs.gravity,
      castShadow: false,
      receiveShadow: false,
    });
    transforms.set(id, { position: [0, cfg.beltY, 0], quaternion: [0, 0, 0, 1] });
  }

  for (let i = 0; i < cfg.starCount; i += 1) {
    const id = `star-${i}`;
    const size = cfg.starSizeMin + starRng.range(0, cfg.starSizeMax - cfg.starSizeMin);
    bodies.push({
      id,
      shape: 'sphere',
      size: [size, size, size],
      materialId: 'emissive',
      color: cfg.starColor,
      castShadow: false,
      receiveShadow: false,
    });
    const theta = starRng.range(0, TWO_PI);
    const phi = Math.acos(starRng.range(-0.45, 1));
    const radius = cfg.starRadiusMin + starRng.range(0, cfg.starRadiusMax - cfg.starRadiusMin);
    transforms.set(id, {
      position: [
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi) + cfg.sunY,
        radius * Math.sin(phi) * Math.sin(theta),
      ],
      quaternion: [0, 0, 0, 1],
    });
  }

  const updateTransforms = (timeSeconds: number): ReadonlyMap<string, Transform> => {
    const sun = transforms.get('sun');
    if (sun) {
      const half = timeSeconds * 0.05 * HALF;
      const q = sun.quaternion as [number, number, number, number];
      q[1] = Math.sin(half);
      q[3] = Math.cos(half);
    }
    for (const planet of planets) {
      const t = transforms.get(`planet-${planet.id}`);
      if (!t) continue;
      const pos = t.position as [number, number, number];
      const quat = t.quaternion as [number, number, number, number];
      const angle = planet.angle + timeSeconds * planet.speed;
      const x = Math.cos(angle) * planet.radius;
      const z = Math.sin(angle) * planet.radius * planet.eccentricity;
      const y = planet.y + Math.sin(angle * 2 + planet.phase) * planet.tilt;
      const spinHalf = (timeSeconds * planet.speed * 1.8 + planet.phase) * HALF;
      pos[0] = x;
      pos[1] = y;
      pos[2] = z;
      quat[1] = Math.sin(spinHalf);
      quat[3] = Math.cos(spinHalf);
      if (planet.moon) {
        const m = transforms.get(`moon-${planet.id}`);
        if (m) {
          const mpos = m.position as [number, number, number];
          const moonAngle = planet.phase + timeSeconds * planet.moon.speed;
          mpos[0] = x + Math.cos(moonAngle) * planet.moon.radius;
          mpos[1] = y + Math.sin(moonAngle * 1.4) * planet.moon.radius * 0.25;
          mpos[2] = z + Math.sin(moonAngle) * planet.moon.radius * 0.8;
        }
      }
    }
    for (let i = 0; i < cfg.beltCount; i += 1) {
      const t = transforms.get(`belt-${i}`);
      if (!t) continue;
      const pos = t.position as [number, number, number];
      const quat = t.quaternion as [number, number, number, number];
      const baseAngle = (i / cfg.beltCount) * TWO_PI + rng.range(0, 0.4);
      const radius =
        cfg.beltInnerRadius +
        ((cfg.beltOuterRadius - cfg.beltInnerRadius) * ((i * 37) % cfg.beltCount)) / cfg.beltCount;
      const angle = baseAngle + timeSeconds * cfg.beltSpeed * (1 + (i % 3) * 0.08);
      pos[0] = Math.cos(angle) * radius;
      pos[2] = Math.sin(angle) * radius * 0.8;
      pos[1] = cfg.beltY + Math.sin(i * 1.7) * 0.07;
      const spin = timeSeconds * 0.8 + i;
      quat[1] = Math.sin(spin * HALF);
      quat[3] = Math.cos(spin * HALF);
    }
    return transforms;
  };

  updateTransforms(0);

  return {
    descriptor: {
      id: 'showcase-gravity',
      lab: 'gravity',
      accentHex: tokens.color.labs.gravity,
      theme,
      bodies,
      floor: false,
      grid: false,
      camera: cfg.camera,
    },
    transforms,
    updateTransforms,
  };
}
