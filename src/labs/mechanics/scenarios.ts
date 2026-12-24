import { MECHANICS_CONFIG } from '../../config/mechanics';
import {
  createConstraint,
  createDefaultSceneDocument,
  createRigidBodyEntity,
  type ConstraintIR,
  type EntityIR,
  type SceneDocument,
  type Vec3,
} from '../../sim/ir';

const NOW_ISO = '2026-01-01T00:00:00.000Z';

export function createFloorEntity(options?: {
  readonly id?: string;
  readonly size?: Vec3;
  readonly position?: Vec3;
  readonly friction?: number;
  readonly restitution?: number;
  readonly color?: string;
}): EntityIR {
  return createRigidBodyEntity({
    id: options?.id ?? 'floor',
    name: 'Floor',
    shape: 'box',
    size: options?.size ?? [24, 0.5, 18],
    position: options?.position ?? [0, -0.25, 0],
    bodyType: 'fixed',
    material: {
      density: 700,
      friction: options?.friction ?? 0.7,
      restitution: options?.restitution ?? 0.05,
    },
    color: options?.color ?? '#64748B',
    visualMaterialId: 'matte',
  });
}

export function baseMechanicsDoc(options: {
  readonly name: string;
  readonly seed?: number;
  readonly gravity?: Vec3;
  readonly entities: EntityIR[];
  readonly constraints?: ConstraintIR[];
  readonly camera?: SceneDocument['camera'];
  readonly dtHz?: 60 | 120 | 240;
}): SceneDocument {
  const base = createDefaultSceneDocument({
    name: options.name,
    seed: options.seed ?? 11,
    nowIso: NOW_ISO,
    lab: 'mechanics',
  });
  return {
    ...base,
    camera: options.camera ?? {
      target: [...MECHANICS_CONFIG.camera.starter.target] as Vec3,
      distance: MECHANICS_CONFIG.camera.starter.distance,
      azimuth: MECHANICS_CONFIG.camera.starter.azimuth,
      polar: MECHANICS_CONFIG.camera.starter.polar,
    },
    environment: {
      ...base.environment,
      gravity: options.gravity ? [...options.gravity] : [...base.environment.gravity],
      dtHz: options.dtHz ?? base.environment.dtHz,
    },
    entities: options.entities,
    constraints: options.constraints ?? [],
  };
}

export function rotatedPoint(
  origin: Vec3,
  local: Vec3,
  quaternion: readonly [number, number, number, number],
): Vec3 {
  const [qx, qy, qz, qw] = quaternion;
  const [vx, vy, vz] = local;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    origin[0] + vx + qw * tx + (qy * tz - qz * ty),
    origin[1] + vy + qw * ty + (qz * tx - qx * tz),
    origin[2] + vz + qw * tz + (qx * ty - qy * tx),
  ];
}

export function quatZ(angleRad: number): [number, number, number, number] {
  return [0, 0, Math.sin(angleRad / 2), Math.cos(angleRad / 2)];
}

export function createRampEntity(
  id: string,
  options: {
    readonly position: Vec3;
    readonly angleDeg: number;
    readonly size?: Vec3;
    readonly material?: string;
    readonly friction?: number;
    readonly restitution?: number;
  },
): EntityIR {
  const size = options.size ?? [4, 0.2, 2];
  const magic = (options.angleDeg * Math.PI) / 180;
  return createRigidBodyEntity({
    id,
    name: 'Ramp',
    shape: 'box',
    size,
    position: options.position,
    orientation: quatZ(-magic),
    bodyType: 'fixed',
    material:
      options.friction !== undefined || options.restitution !== undefined
        ? {
            density: 700,
            friction: options.friction ?? 0.4,
            restitution: options.restitution ?? 0.3,
          }
        : (options.material ?? 'wood'),
    color: '#475569',
    visualMaterialId: 'matte',
  });
}

function createStarterTower(): EntityIR[] {
  const entities: EntityIR[] = [];
  const baseX = -4.2;
  const baseZ = 0;
  let index = 0;
  for (let layer = 0; layer < 3; layer += 1) {
    for (let i = 0; i < 2; i += 1) {
      for (let j = 0; j < 2; j += 1) {
        entities.push(
          createRigidBodyEntity({
            id: `starter-box-${index}`,
            name: `Tower box ${index + 1}`,
            shape: 'box',
            size: [0.62, 0.54, 0.62],
            position: [
              baseX + (i === 0 ? -0.32 : 0.32),
              0.27 + layer * 0.546,
              baseZ + (j === 0 ? -0.32 : 0.32),
            ],
            material: 'wood',
            color: (layer + i + j) % 2 === 0 ? '#B45309' : '#F59E0B',
            visualMaterialId: 'wood',
            mass: 4,
          }),
        );
        index += 1;
      }
    }
  }
  return entities;
}

export function createStarterScene(): SceneDocument {
  const entities: EntityIR[] = [createFloorEntity()];
  const constraints: ConstraintIR[] = [];

  // Tower of 12 boxes.
  entities.push(...createStarterTower());

  // Ramp + two rolling balls.
  const angleDeg = 22;
  const angle = (angleDeg * Math.PI) / 180;
  const rampPos: Vec3 = [3.2, 1.0, 1.6];
  const rampQ = quatZ(-angle);
  const rampSize: Vec3 = [3.6, 0.2, 2.0];
  entities.push(
    createRampEntity('starter-ramp', {
      position: rampPos,
      angleDeg,
      size: rampSize,
      material: 'wood',
    }),
  );
  const ballRadius = 0.28;
  for (let i = 0; i < 2; i += 1) {
    const localPoint: Vec3 = [
      -1.3 + i * 0.65,
      rampSize[1] / 2 + ballRadius + 0.004,
      i === 0 ? -0.15 : 0.25,
    ];
    entities.push(
      createRigidBodyEntity({
        id: `starter-ball-${i}`,
        name: `Ball ${i + 1}`,
        shape: 'sphere',
        size: [ballRadius * 2, ballRadius * 2, ballRadius * 2],
        position: rotatedPoint(rampPos, localPoint, rampQ),
        material: 'rubber',
        color: i === 0 ? '#F97316' : '#2563EB',
        visualMaterialId: 'glossy',
        mass: 1.5,
      }),
    );
  }

  // Pendulum.
  const pivot: Vec3 = [0.2, 3.5, 3.0];
  entities.push(
    createRigidBodyEntity({
      id: 'starter-pivot',
      name: 'Pendulum pivot',
      shape: 'box',
      size: [0.2, 0.2, 0.2],
      position: pivot,
      bodyType: 'fixed',
      material: 'steel',
      color: '#94A3B8',
      visualMaterialId: 'metal',
    }),
  );
  const length = 0.8;
  const swing = 0.35;
  entities.push(
    createRigidBodyEntity({
      id: 'starter-bob',
      name: 'Pendulum bob',
      shape: 'sphere',
      size: [0.46, 0.46, 0.46],
      position: [
        pivot[0] + Math.sin(swing) * length,
        pivot[1] - Math.cos(swing) * length,
        pivot[2],
      ],
      material: { density: 1100, friction: 0.2, restitution: 0.2 },
      color: '#7C3AED',
      visualMaterialId: 'glossy',
      mass: 1,
    }),
  );
  constraints.push(
    createConstraint({
      id: 'starter-pendulum-rope',
      type: 'rope',
      a: 'starter-pivot',
      b: 'starter-bob',
      maxLength: length,
    }),
  );

  // Spring with hanging mass.
  entities.push(
    createRigidBodyEntity({
      id: 'starter-spring-anchor',
      name: 'Spring anchor',
      shape: 'box',
      size: [0.3, 0.2, 0.3],
      position: [-4.2, 3.8, -3.2],
      bodyType: 'fixed',
      material: 'steel',
      color: '#94A3B8',
      visualMaterialId: 'metal',
    }),
  );
  entities.push(
    createRigidBodyEntity({
      id: 'starter-spring-mass',
      name: 'Hanging mass',
      shape: 'box',
      size: [0.5, 0.5, 0.5],
      position: [-4.2, 2.85, -3.2],
      material: 'rubber',
      color: '#16A34A',
      visualMaterialId: 'glossy',
      mass: 1,
    }),
  );
  constraints.push(
    createConstraint({
      id: 'starter-spring',
      type: 'spring',
      a: 'starter-spring-anchor',
      b: 'starter-spring-mass',
      restLength: 0.8,
      stiffness: 60,
      damping: 0.6,
    }),
  );

  // Seesaw.
  const fulcrumX = 3.4;
  const fulcrumZ = -3.2;
  entities.push(
    createRigidBodyEntity({
      id: 'starter-fulcrum',
      name: 'Fulcrum',
      shape: 'box',
      size: [0.5, 0.8, 0.6],
      position: [fulcrumX, 0.4, fulcrumZ],
      bodyType: 'fixed',
      material: 'steel',
      color: '#64748B',
      visualMaterialId: 'metal',
    }),
  );
  entities.push(
    createRigidBodyEntity({
      id: 'starter-plank',
      name: 'Seesaw plank',
      shape: 'box',
      size: [3.0, 0.14, 0.8],
      position: [fulcrumX, 0.92, fulcrumZ],
      material: 'wood',
      color: '#B45309',
      visualMaterialId: 'wood',
      mass: 2,
    }),
  );
  constraints.push(
    createConstraint({
      id: 'starter-seesaw-hinge',
      type: 'hinge',
      a: 'starter-fulcrum',
      b: 'starter-plank',
      anchorA: [0, 0.52, 0],
      anchorB: [0, 0, 0],
      axis: [0, 0, 1],
    }),
  );
  const seatA = 0.8;
  const seatB = 1.6;
  entities.push(
    createRigidBodyEntity({
      id: 'starter-seat-a',
      name: 'Seesaw mass A',
      shape: 'box',
      size: [0.4, 0.3, 0.4],
      position: [fulcrumX - seatA, 1.14, fulcrumZ],
      material: 'rubber',
      color: '#DC2626',
      visualMaterialId: 'rubber',
      mass: 0.5,
    }),
  );
  entities.push(
    createRigidBodyEntity({
      id: 'starter-seat-b',
      name: 'Seesaw mass B',
      shape: 'box',
      size: [0.4, 0.3, 0.4],
      position: [fulcrumX + seatB, 1.14, fulcrumZ],
      material: 'steel',
      color: '#2563EB',
      visualMaterialId: 'metal',
      mass: 0.25,
    }),
  );
  constraints.push(
    createConstraint({
      id: 'starter-seat-a-fixed',
      type: 'fixed',
      a: 'starter-plank',
      b: 'starter-seat-a',
      anchorA: [-seatA, 0.22, 0],
      anchorB: [0, 0, 0],
    }),
  );
  constraints.push(
    createConstraint({
      id: 'starter-seat-b-fixed',
      type: 'fixed',
      a: 'starter-plank',
      b: 'starter-seat-b',
      anchorA: [seatB, 0.22, 0],
      anchorB: [0, 0, 0],
    }),
  );

  return baseMechanicsDoc({
    name: 'Mechanics starter',
    seed: 23,
    entities,
    constraints,
  });
}

export type SandboxTemplateId = 'tower' | 'chain' | 'pendulum-row';

export function createSandboxTemplate(template: SandboxTemplateId): SceneDocument {
  const entities: EntityIR[] = [createFloorEntity()];
  const constraints: ConstraintIR[] = [];
  if (template === 'tower') {
    let index = 0;
    for (let layer = 0; layer < 3; layer += 1) {
      for (let i = 0; i < 2; i += 1) {
        for (let j = 0; j < 2; j += 1) {
          entities.push(
            createRigidBodyEntity({
              id: `tower-box-${index}`,
              name: `Box ${index + 1}`,
              shape: 'box',
              size: [0.8, 0.6, 0.8],
              position: [-0.42 + i * 0.84, 0.3 + layer * 0.62, -0.42 + j * 0.84],
              material: 'wood',
              color: (layer + i + j) % 2 === 0 ? '#B45309' : '#F59E0B',
              visualMaterialId: 'wood',
            }),
          );
          index += 1;
        }
      }
    }
  } else if (template === 'chain') {
    entities.push(
      createRampEntity('chain-ramp', {
        position: [0.5, 1.0, 0],
        angleDeg: 20,
        size: [3, 0.2, 1.6],
      }),
    );
    const angle = (20 * Math.PI) / 180;
    entities.push(
      createRigidBodyEntity({
        id: 'chain-ball',
        name: 'Starter ball',
        shape: 'sphere',
        size: [0.5, 0.5, 0.5],
        position: rotatedPoint([0.5, 1.0, 0], [-1.25, 0.1 + 0.25 + 0.03, 0], quatZ(-angle)),
        material: 'steel',
        color: '#F97316',
        visualMaterialId: 'glossy',
      }),
    );
    for (let i = 0; i < 5; i += 1) {
      entities.push(
        createRigidBodyEntity({
          id: `chain-domino-${i}`,
          name: `Domino ${i + 1}`,
          shape: 'box',
          size: [0.18, 0.8, 0.42],
          position: [2.7 + i * 0.55, 0.4, 0],
          material: 'wood',
          color: i % 2 === 0 ? '#2563EB' : '#0EA5E9',
          visualMaterialId: 'wood',
          mass: 0.3,
        }),
      );
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      const x = -2 + i * 2;
      const pivot: Vec3 = [x, 3.5, 0];
      const length = 0.7 + i * 0.25;
      entities.push(
        createRigidBodyEntity({
          id: `row-pivot-${i}`,
          name: `Pivot ${i + 1}`,
          shape: 'box',
          size: [0.2, 0.2, 0.2],
          position: pivot,
          bodyType: 'fixed',
          material: 'steel',
          color: '#94A3B8',
          visualMaterialId: 'metal',
        }),
      );
      entities.push(
        createRigidBodyEntity({
          id: `row-bob-${i}`,
          name: `Bob ${i + 1}`,
          shape: 'sphere',
          size: [0.4, 0.4, 0.4],
          position: [x + Math.sin(0.35) * length, pivot[1] - Math.cos(0.35) * length, 0],
          material: 'rubber',
          color: i === 0 ? '#F97316' : i === 1 ? '#7C3AED' : '#16A34A',
          visualMaterialId: 'glossy',
          mass: 0.8,
        }),
      );
      constraints.push(
        createConstraint({
          id: `row-rope-${i}`,
          type: 'rope',
          a: `row-pivot-${i}`,
          b: `row-bob-${i}`,
          maxLength: length,
        }),
      );
    }
  }
  return baseMechanicsDoc({
    name: `Sandbox template: ${template}`,
    seed: 31,
    entities,
    constraints,
  });
}

export function countSceneBodies(doc: SceneDocument): number {
  return doc.entities.filter((entity) => entity.kind === 'rigid-body').length;
}
