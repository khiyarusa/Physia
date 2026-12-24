import { MECHANICS_CONFIG } from '../../../config/mechanics';
import { SANDBOX_CONFIG } from '../../../config/sandbox';
import { hashState } from '../../hash';
import { clampNumber, materialForEntity, type ResolvedMaterial } from '../../mechanics/materials';
import { createSimRng, type SimRng } from '../../rng';
import {
  EMPTY_EVENTS,
  STATE_STRIDE,
  type MechanicsDiagnostics,
  type Solver,
  type SolverDiagnostics,
  type StepEvents,
} from '../../solvers';
import { getRapier } from './init';
import type { SimCommand } from '../../commands';
import type { ColliderIR, ConstraintIR, EntityIR, SceneDocument, Vec3 } from '../../ir';
import type * as RapierNS from '@dimforge/rapier3d-compat';

const SNAPSHOT_MAGIC = 0x50485333;
const SNAPSHOT_VERSION = 1;
const HEADER_BYTES = 32;
const DEG_TO_RAD = Math.PI / 180;
const IDENTITY_ROTATION = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

type RapierRigidBody = RapierNS.RigidBody;
type RapierCollider = RapierNS.Collider;
type RapierImpulseJoint = RapierNS.ImpulseJoint;
type RapierWorld = RapierNS.World;
type RapierEventQueue = RapierNS.EventQueue;

interface BodySlot {
  readonly id: string;
  readonly body: RapierRigidBody | null;
  colliderHandles: number[];
  entity: EntityIR;
  material: ResolvedMaterial;
  mass: number;
  inertia: [number, number, number];
  sleeping: boolean;
  ccdAuto: boolean;
  frozen: boolean;
  surfaceVelocity: number;
  minDimension: number;
  colliderSignature: string;
}

interface JointSlot {
  readonly id: string;
  readonly type: string;
  readonly a: string;
  readonly b: string;
  readonly constraint: ConstraintIR;
  joint: RapierImpulseJoint | null;
  handle: number;
  broken: boolean;
}

interface SnapshotMeta {
  readonly stepIndex: number;
  readonly rngState: number;
  readonly frozen: readonly string[];
  readonly broken: readonly string[];
  readonly lastExplosionTime: number;
  readonly lostEnergyJ: number;
  readonly inputEnergyJ: number;
  readonly bodies: readonly {
    readonly id: string;
    readonly bodyHandle: number;
    readonly colliderHandles: readonly number[];
  }[];
  readonly joints: readonly { readonly id: string; readonly handle: number }[];
}

interface ContactDraft {
  readonly a: string;
  readonly b: string;
  readonly impulse: number;
  readonly point: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

interface GrabState {
  readonly entityId: string;
  target: Vec3;
  readonly vertical: boolean;
  lastTarget: Vec3;
  targetVel: Vec3;
  lastStep: number;
}

function clampVec(vec: Vec3, maxMagnitude: number): Vec3 {
  const length = Math.hypot(vec[0], vec[1], vec[2]);
  if (length <= maxMagnitude || length === 0) {
    return [vec[0], vec[1], vec[2]];
  }
  const scale = maxMagnitude / length;
  return [vec[0] * scale, vec[1] * scale, vec[2] * scale];
}

function normalizeQuaternion(q: readonly [number, number, number, number]) {
  const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return { x: q[0] / length, y: q[1] / length, z: q[2] / length, w: q[3] / length };
}

function rotateByQuaternion(
  vector: Vec3,
  q: { readonly x: number; readonly y: number; readonly z: number; readonly w: number },
): Vec3 {
  const vx = vector[0];
  const vy = vector[1];
  const vz = vector[2];
  // t = 2 * cross(q.xyz, v)
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  return [
    vx + q.w * tx + (q.y * tz - q.z * ty),
    vy + q.w * ty + (q.z * tx - q.x * tz),
    vz + q.w * tz + (q.x * ty - q.y * tx),
  ];
}

function shapeVolume(collider: ColliderIR): number {
  const [sx, sy, sz] = collider.size;
  switch (collider.shape) {
    case 'sphere': {
      const r = sx / 2;
      return (4 / 3) * Math.PI * r * r * r;
    }
    case 'cylinder': {
      const r = sx / 2;
      return Math.PI * r * r * sy;
    }
    case 'capsule': {
      const r = Math.min(sx / 2, sy / 2);
      const cylinderHeight = Math.max(0, sy - 2 * r);
      return Math.PI * r * r * cylinderHeight + (4 / 3) * Math.PI * r * r * r;
    }
    case 'cone': {
      const r = sx / 2;
      return (1 / 3) * Math.PI * r * r * sy;
    }
    case 'box':
    case 'convex-hull':
    case 'compound':
    default:
      return Math.max(1e-6, sx * sy * sz);
  }
}

function colliderBoundsVolume(entity: EntityIR): number {
  const colliders = resolveColliders(entity);
  return colliders.reduce((total, collider) => total + shapeVolume(collider), 0) || 1;
}

function resolveColliders(entity: EntityIR): ColliderIR[] {
  if (entity.colliders && entity.colliders.length > 0) {
    return [...entity.colliders];
  }
  const shape = entity.appearance.shape;
  if (
    shape === 'convex-hull' ||
    (shape !== 'sphere' && shape !== 'box' && shape !== 'cylinder' && shape !== 'capsule')
  ) {
    return [
      {
        shape: entity.convexPoints ? 'convex-hull' : 'box',
        size: [...entity.appearance.size] as Vec3,
        ...(entity.convexPoints ? { points: [...entity.convexPoints] } : {}),
      },
    ];
  }
  return [{ shape, size: [...entity.appearance.size] as Vec3 }];
}

function minColliderDimension(entity: EntityIR): number {
  const colliders = resolveColliders(entity);
  let minDim = Number.POSITIVE_INFINITY;
  for (const collider of colliders) {
    const dims = collider.size;
    minDim = Math.min(minDim, dims[0], dims[1], dims[2]);
  }
  return Number.isFinite(minDim) ? minDim : 1;
}

function colliderSignature(entity: EntityIR): string {
  return JSON.stringify({
    shape: entity.appearance.shape,
    size: entity.appearance.size,
    colliders: entity.colliders ?? null,
    convex: entity.convexPoints ?? null,
    surface: entity.surfaceVelocity ?? 0,
  });
}

function anchorOrDefault(anchor: Vec3 | undefined): { x: number; y: number; z: number } {
  return { x: anchor?.[0] ?? 0, y: anchor?.[1] ?? 0, z: anchor?.[2] ?? 0 };
}

function axisOrDefault(axis: Vec3 | undefined): { x: number; y: number; z: number } {
  const raw = axis ?? [0, 1, 0];
  const length = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  return { x: raw[0] / length, y: raw[1] / length, z: raw[2] / length };
}

/**
 * Rapier rigid-body solver implementing the stage-02 Solver interface.
 * All Rapier objects stay inside this file (stage 03 §7): callers only see
 * SceneDocument, SimCommand, stride-13 state buffers and opaque snapshots.
 */
export class RapierSolver implements Solver {
  readonly id = 'rapier';
  private doc: SceneDocument | null = null;
  private world: RapierWorld | null = null;
  private eventQueue: RapierEventQueue | null = null;
  private slots: BodySlot[] = [];
  private slotById = new Map<string, BodySlot>();
  private slotIndexById = new Map<string, number>();
  private colliderEntity = new Map<number, string>();
  private joints: JointSlot[] = [];
  private jointById = new Map<string, JointSlot>();
  private brokenJoints = new Set<string>();
  private frozen = new Set<string>();
  private curr = new Float64Array(0);
  private prev = new Float64Array(0);
  private stepIndex = 0;
  private rng: SimRng = createSimRng(1);
  private grab: GrabState | null = null;
  private lastExplosionTime = Number.NEGATIVE_INFINITY;
  private inputEnergyJ = 0;
  private lostEnergyJ = 0;
  private tunnelingSuspects: string[] = [];
  private readonly scratchVec = { x: 0, y: 0, z: 0 };
  private readonly scratchRot = { x: 0, y: 0, z: 0, w: 1 };
  private readonly scratchVel = { x: 0, y: 0, z: 0 };
  private triggeredEmitters = new Set<string>();

  init(doc: SceneDocument): void {
    this.dispose();
    const R = getRapier();
    this.doc = doc;
    this.rng = createSimRng(doc.environment.seed);
    this.world = new R.World({
      x: doc.environment.gravity[0],
      y: doc.environment.gravity[1],
      z: doc.environment.gravity[2],
    });
    this.eventQueue = new R.EventQueue(true);
    this.world.timestep = 1 / doc.environment.dtHz;
    this.world.numSolverIterations = MECHANICS_CONFIG.solver.iterationsByTier.medium;
    this.world.maxCcdSubsteps = MECHANICS_CONFIG.solver.maxCcdSubsteps;
    this.stepIndex = 0;
    this.grab = null;
    this.lastExplosionTime = Number.NEGATIVE_INFINITY;
    this.inputEnergyJ = 0;
    this.lostEnergyJ = 0;
    this.frozen.clear();
    this.brokenJoints.clear();
    this.triggeredEmitters.clear();
    this.tunnelingSuspects = [];
    this.buildWorldFromDocument(doc);
  }

  private buildWorldFromDocument(doc: SceneDocument): void {
    this.slots = [];
    this.slotById.clear();
    this.slotIndexById.clear();
    this.colliderEntity.clear();
    this.joints = [];
    this.jointById.clear();
    const entities = [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const entity of entities) {
      const slot = this.createSlot(entity);
      this.slotIndexById.set(slot.id, this.slots.length);
      this.slots.push(slot);
      this.slotById.set(slot.id, slot);
    }
    const constraints = [...doc.constraints].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    for (const constraint of constraints) {
      this.createJointSlot(constraint);
    }
    this.curr = new Float64Array(this.slots.length * STATE_STRIDE);
    this.prev = new Float64Array(this.slots.length * STATE_STRIDE);
    this.syncStateFromWorld();
    this.prev.set(this.curr);
  }

  private createSlot(entity: EntityIR): BodySlot {
    const material = materialForEntity(entity);
    if (entity.kind !== 'rigid-body' || !this.world || entity.options?.placeholder === true) {
      return {
        id: entity.id,
        body: null,
        colliderHandles: [],
        entity,
        material,
        mass: 1,
        inertia: [0, 0, 0],
        sleeping: false,
        ccdAuto: false,
        frozen: false,
        surfaceVelocity: 0,
        minDimension: 1,
        colliderSignature: '',
      };
    }
    const R = getRapier();
    const bodyType = entity.bodyType ?? 'dynamic';
    let bodyDesc: RapierNS.RigidBodyDesc;
    if (bodyType === 'fixed') {
      bodyDesc = R.RigidBodyDesc.fixed();
    } else if (bodyType === 'kinematic') {
      bodyDesc = R.RigidBodyDesc.kinematicVelocityBased();
    } else {
      bodyDesc = R.RigidBodyDesc.dynamic();
    }
    const orientation = normalizeQuaternion(entity.orientation ?? [0, 0, 0, 1]);
    const angular = entity.angularVelocity ?? [0, 0, 0];
    bodyDesc
      .setTranslation(entity.position[0], entity.position[1], entity.position[2])
      .setRotation(orientation)
      .setLinvel(entity.velocity[0], entity.velocity[1], entity.velocity[2])
      .setAngvel({ x: angular[0], y: angular[1], z: angular[2] })
      .setLinearDamping(entity.linearDamping ?? 0)
      .setAngularDamping(entity.angularDamping ?? 0)
      .setCcdEnabled(entity.ccd === true)
      .setUserData(entity.id);
    if (bodyType === 'dynamic') {
      bodyDesc.setCanSleep(true);
    }
    const body = this.world.createRigidBody(bodyDesc);
    const colliders = resolveColliders(entity);
    const totalVolume = colliderBoundsVolume(entity);
    const massOverride = entity.params.mass;
    const hasMassOverride =
      massOverride !== undefined && Number.isFinite(massOverride) && massOverride > 0;
    const colliderHandles: number[] = [];
    const conveyorFriction =
      entity.surfaceVelocity !== undefined && entity.surfaceVelocity !== 0 ? 0 : null;
    for (const collider of colliders) {
      const desc = this.buildColliderDesc(
        collider,
        material,
        totalVolume,
        hasMassOverride ? massOverride : null,
        conveyorFriction,
      );
      if (!desc) {
        continue;
      }
      const created: RapierCollider = this.world.createCollider(desc, body);
      colliderHandles.push(created.handle);
      this.colliderEntity.set(created.handle, entity.id);
    }
    body.recomputeMassPropertiesFromColliders();
    const inertiaVector = body.principalInertia();
    const inertia: [number, number, number] = [inertiaVector.x, inertiaVector.y, inertiaVector.z];
    return {
      id: entity.id,
      body,
      colliderHandles,
      entity,
      material,
      mass: body.mass(),
      inertia,
      sleeping: false,
      ccdAuto: false,
      frozen: false,
      surfaceVelocity: entity.surfaceVelocity ?? 0,
      minDimension: minColliderDimension(entity),
      colliderSignature: colliderSignature(entity),
    };
  }

  private buildColliderDesc(
    collider: ColliderIR,
    material: ResolvedMaterial,
    totalVolume: number,
    massOverride: number | null,
    frictionOverride: number | null = null,
  ): RapierNS.ColliderDesc | null {
    const R = getRapier();
    const size = collider.size;
    let desc: RapierNS.ColliderDesc | null = null;
    switch (collider.shape) {
      case 'sphere':
        desc = R.ColliderDesc.ball(Math.max(0.001, size[0] / 2));
        break;
      case 'cylinder':
        desc = R.ColliderDesc.cylinder(Math.max(0.001, size[1] / 2), Math.max(0.001, size[0] / 2));
        break;
      case 'capsule': {
        const radius = Math.max(0.001, Math.min(size[0], size[1]) / 2);
        const halfHeight = Math.max(0, size[1] / 2 - radius);
        desc = R.ColliderDesc.capsule(halfHeight, radius);
        break;
      }
      case 'cone': {
        desc = R.ColliderDesc.cone(Math.max(0.001, size[1] / 2), Math.max(0.001, size[0] / 2));
        break;
      }
      case 'convex-hull': {
        if (collider.points && collider.points.length >= 12) {
          desc = R.ColliderDesc.convexHull(new Float32Array(collider.points));
        }
        if (!desc) {
          desc = R.ColliderDesc.cuboid(
            Math.max(0.001, size[0] / 2),
            Math.max(0.001, size[1] / 2),
            Math.max(0.001, size[2] / 2),
          );
        }
        break;
      }
      case 'box':
      case 'compound':
      default:
        desc = R.ColliderDesc.cuboid(
          Math.max(0.001, size[0] / 2),
          Math.max(0.001, size[1] / 2),
          Math.max(0.001, size[2] / 2),
        );
        break;
    }
    const density =
      massOverride !== null ? massOverride / Math.max(1e-6, totalVolume) : material.density;
    desc
      .setDensity(density)
      .setFriction(frictionOverride ?? material.friction)
      .setRestitution(material.restitution)
      .setFrictionCombineRule(R.CoefficientCombineRule.Average)
      .setRestitutionCombineRule(R.CoefficientCombineRule.Average)
      .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(MECHANICS_CONFIG.impact.contactForceThreshold);
    if (collider.offset) {
      desc.setTranslation(collider.offset[0], collider.offset[1], collider.offset[2]);
    }
    if (collider.rotation) {
      desc.setRotation(normalizeQuaternion(collider.rotation));
    }
    return desc;
  }

  private createJointSlot(constraint: ConstraintIR): void {
    if (!this.world) {
      return;
    }
    const slotA = this.slotById.get(constraint.a);
    const slotB = this.slotById.get(constraint.b);
    if (!slotA?.body || !slotB?.body) {
      return;
    }
    const R = getRapier();
    const anchorA = anchorOrDefault(constraint.anchorA);
    const anchorB = anchorOrDefault(constraint.anchorB);
    const axis = axisOrDefault(constraint.axis);
    let joint: RapierImpulseJoint | null = null;
    let broken = this.brokenJoints.has(constraint.id);
    if (!broken && constraint.type !== 'spring' && constraint.type !== 'pulley') {
      try {
        if (constraint.type === 'hinge') {
          const data = R.JointData.revolute(anchorA, anchorB, axis);
          joint = this.world.createImpulseJoint(data, slotA.body, slotB.body, true);
          const typed = joint as RapierNS.RevoluteImpulseJoint;
          if (constraint.limitsDeg) {
            typed.setLimits(
              constraint.limitsDeg[0] * DEG_TO_RAD,
              constraint.limitsDeg[1] * DEG_TO_RAD,
            );
          }
          if (constraint.motor) {
            typed.configureMotorModel(R.MotorModel.ForceBased);
            typed.setMotorMaxForce(constraint.motor.maxTorque);
            typed.configureMotorVelocity(constraint.motor.speed, 1);
          }
        } else if (constraint.type === 'slider') {
          const data = R.JointData.prismatic(anchorA, anchorB, axis);
          joint = this.world.createImpulseJoint(data, slotA.body, slotB.body, true);
          const typed = joint as RapierNS.PrismaticImpulseJoint;
          if (constraint.limits) {
            typed.setLimits(constraint.limits[0], constraint.limits[1]);
          }
          if (constraint.motor) {
            typed.configureMotorModel(R.MotorModel.ForceBased);
            typed.setMotorMaxForce(constraint.motor.maxTorque);
            typed.configureMotorVelocity(constraint.motor.speed, 1);
          }
        } else if (constraint.type === 'fixed') {
          const data = R.JointData.fixed(anchorA, IDENTITY_ROTATION, anchorB, IDENTITY_ROTATION);
          joint = this.world.createImpulseJoint(data, slotA.body, slotB.body, true);
        } else if (constraint.type === 'ball') {
          const data = R.JointData.spherical(anchorA, anchorB);
          joint = this.world.createImpulseJoint(data, slotA.body, slotB.body, true);
        } else if (constraint.type === 'rope') {
          const length =
            constraint.maxLength ??
            Math.max(
              MECHANICS_CONFIG.solver.jointLimits.ropeLengthMin,
              Math.hypot(
                slotB.entity.position[0] - slotA.entity.position[0],
                slotB.entity.position[1] - slotA.entity.position[1],
                slotB.entity.position[2] - slotA.entity.position[2],
              ),
            );
          const data = R.JointData.rope(length, anchorA, anchorB);
          joint = this.world.createImpulseJoint(data, slotA.body, slotB.body, true);
        }
      } catch {
        joint = null;
      }
    }
    if (constraint.type === 'pulley') {
      slotB.body.setGravityScale(0, true);
      if (constraint.c) this.slotById.get(constraint.c)?.body?.setGravityScale(0, true);
    }
    if (joint) {
      try {
        joint.setContactsEnabled(false);
      } catch {
        // Some joint types do not expose contact toggles.
      }
    }
    const slot: JointSlot = {
      id: constraint.id,
      type: constraint.type,
      a: constraint.a,
      b: constraint.b,
      constraint,
      joint,
      handle: joint ? joint.handle : -1,
      broken:
        broken || (constraint.type !== 'spring' && constraint.type !== 'pulley' && joint === null),
    };
    if (slot.broken) {
      this.brokenJoints.add(constraint.id);
      broken = true;
    }
    void broken;
    this.joints.push(slot);
    this.jointById.set(slot.id, slot);
  }

  private removeJointSlot(id: string): void {
    const slot = this.jointById.get(id);
    if (!slot) {
      return;
    }
    if (slot.joint && this.world) {
      try {
        this.world.removeImpulseJoint(slot.joint, true);
      } catch {
        // already removed
      }
    }
    this.joints = this.joints.filter((item) => item.id !== id);
    this.jointById.delete(id);
  }

  private rebuildSlotOrder(doc: SceneDocument): void {
    const previous = new Map<string, BodySlot>();
    for (const slot of this.slots) {
      previous.set(slot.id, slot);
    }
    const sorted = [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const nextSlots: BodySlot[] = [];
    let structural = false;
    for (const entity of sorted) {
      const existing = previous.get(entity.id);
      if (existing) {
        existing.entity = entity;
        nextSlots.push(existing);
      } else {
        nextSlots.push(this.createSlot(entity));
        structural = true;
      }
    }
    if (nextSlots.length !== this.slots.length) {
      structural = true;
    }
    this.slots = nextSlots;
    this.slotById.clear();
    this.slotIndexById.clear();
    this.colliderEntity.clear();
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot) continue;
      this.slotById.set(slot.id, slot);
      this.slotIndexById.set(slot.id, i);
      for (const handle of slot.colliderHandles) {
        this.colliderEntity.set(handle, slot.id);
      }
    }
    if (structural || this.curr.length !== this.slots.length * STATE_STRIDE) {
      this.curr = new Float64Array(this.slots.length * STATE_STRIDE);
      this.prev = new Float64Array(this.slots.length * STATE_STRIDE);
      this.syncStateFromWorld();
      this.prev.set(this.curr);
    }
  }

  private syncEntityParams(slot: BodySlot, entity: EntityIR): void {
    slot.entity = entity;
    const material = materialForEntity(entity);
    const changedMaterial =
      material.density !== slot.material.density ||
      material.friction !== slot.material.friction ||
      material.restitution !== slot.material.restitution;
    slot.material = material;
    slot.surfaceVelocity = entity.surfaceVelocity ?? 0;
    slot.minDimension = minColliderDimension(entity);
    const nextSignature = colliderSignature(entity);
    const collidersChanged = nextSignature !== slot.colliderSignature;
    if (!slot.body) {
      slot.colliderSignature = nextSignature;
      return;
    }
    if (collidersChanged && this.world) {
      for (const handle of slot.colliderHandles) {
        this.colliderEntity.delete(handle);
        const old = this.world.getCollider(handle);
        if (old) {
          try {
            this.world.removeCollider(old, true);
          } catch {
            // already gone
          }
        }
      }
      slot.colliderHandles.length = 0;
      const colliders = resolveColliders(entity);
      const totalVolume = colliderBoundsVolume(entity);
      const massOverride = entity.params.mass;
      const hasMassOverride =
        massOverride !== undefined && Number.isFinite(massOverride) && massOverride > 0;
      const conveyorFriction =
        entity.surfaceVelocity !== undefined && entity.surfaceVelocity !== 0 ? 0 : null;
      for (const collider of colliders) {
        const desc = this.buildColliderDesc(
          collider,
          material,
          totalVolume,
          hasMassOverride ? massOverride : null,
          conveyorFriction,
        );
        if (!desc) {
          continue;
        }
        const created = this.world.createCollider(desc, slot.body);
        slot.colliderHandles.push(created.handle);
        this.colliderEntity.set(created.handle, entity.id);
      }
      slot.body.recomputeMassPropertiesFromColliders();
      slot.mass = slot.body.mass();
      const inertia = slot.body.principalInertia();
      slot.inertia = [inertia.x, inertia.y, inertia.z];
      slot.colliderSignature = nextSignature;
      slot.frozen = false;
      return;
    }
    slot.colliderSignature = nextSignature;
    if (changedMaterial && this.world) {
      const colliders = resolveColliders(entity);
      const totalVolume = colliderBoundsVolume(entity);
      const massOverride = entity.params.mass;
      const hasMassOverride =
        massOverride !== undefined && Number.isFinite(massOverride) && massOverride > 0;
      for (let i = 0; i < slot.colliderHandles.length; i += 1) {
        const collider = this.world.getCollider(slot.colliderHandles[i] ?? 0);
        if (!collider) {
          continue;
        }
        collider.setFriction(slot.surfaceVelocity !== 0 ? 0 : material.friction);
        collider.setRestitution(material.restitution);
        const density = hasMassOverride
          ? (massOverride as number) / Math.max(1e-6, totalVolume)
          : material.density;
        collider.setDensity(density);
        void colliders;
      }
      slot.body.recomputeMassPropertiesFromColliders();
      slot.mass = slot.body.mass();
      const inertia = slot.body.principalInertia();
      slot.inertia = [inertia.x, inertia.y, inertia.z];
    }
    if (!slot.frozen) {
      const bodyType = entity.bodyType ?? 'dynamic';
      const R = getRapier();
      const target =
        bodyType === 'fixed'
          ? R.RigidBodyType.Fixed
          : bodyType === 'kinematic'
            ? R.RigidBodyType.KinematicVelocityBased
            : R.RigidBodyType.Dynamic;
      if (slot.body.bodyType() !== target) {
        slot.body.setBodyType(target, true);
      }
    }
    slot.body.setLinearDamping(entity.linearDamping ?? 0);
    slot.body.setAngularDamping(entity.angularDamping ?? 0);
    if (entity.ccd === true) {
      slot.body.enableCcd(true);
      slot.ccdAuto = false;
    } else if (entity.ccd === false) {
      slot.body.enableCcd(false);
      slot.ccdAuto = false;
    }
  }

  updateDocument(doc: SceneDocument, command?: SimCommand): void {
    if (!this.world) {
      this.doc = doc;
      return;
    }
    this.doc = doc;
    if (command?.type === 'addEntity') {
      this.rebuildSlotOrder(doc);
      for (const slot of this.slots) {
        if (slot.id === command.entity.id) {
          this.syncEntityParams(slot, command.entity);
        }
      }
      return;
    }
    if (command?.type === 'removeEntity') {
      const slot = this.slotById.get(command.id);
      for (const jointSlot of [...this.joints]) {
        if (jointSlot.a === command.id || jointSlot.b === command.id) {
          this.removeJointSlot(jointSlot.id);
        }
      }
      if (slot?.body) {
        try {
          this.world.removeRigidBody(slot.body);
        } catch {
          // already removed
        }
      }
      this.rebuildSlotOrder(doc);
      return;
    }
    if (command?.type === 'addConstraint') {
      if (this.jointById.has(command.constraint.id)) {
        this.removeJointSlot(command.constraint.id);
      }
      this.brokenJoints.delete(command.constraint.id);
      this.createJointSlot(command.constraint);
      return;
    }
    if (command?.type === 'removeConstraint') {
      this.removeJointSlot(command.id);
      this.brokenJoints.delete(command.id);
      return;
    }
    if (command?.type === 'moveEntity') {
      const slot = this.slotById.get(command.id);
      if (slot?.body) {
        if (command.position) {
          slot.body.setTranslation(
            { x: command.position[0], y: command.position[1], z: command.position[2] },
            true,
          );
        }
        if (command.velocity) {
          slot.body.setLinvel(
            { x: command.velocity[0], y: command.velocity[1], z: command.velocity[2] },
            true,
          );
        }
        this.syncStateFromWorld();
        this.prev.set(this.curr);
      }
      return;
    }
    if (command?.type === 'rotateEntity') {
      const slot = this.slotById.get(command.id);
      if (slot?.body) {
        slot.body.setRotation(normalizeQuaternion(command.orientation), true);
        if (command.angularVelocity) {
          slot.body.setAngvel(
            {
              x: command.angularVelocity[0],
              y: command.angularVelocity[1],
              z: command.angularVelocity[2],
            },
            true,
          );
        }
        this.syncStateFromWorld();
        this.prev.set(this.curr);
      }
      return;
    }
    if (command?.type === 'setEnvironment') {
      this.world.gravity = {
        x: doc.environment.gravity[0],
        y: doc.environment.gravity[1],
        z: doc.environment.gravity[2],
      };
      return;
    }
    if (
      command?.type === 'impulse' ||
      command?.type === 'grab' ||
      command?.type === 'frozen' ||
      command?.type === 'explode'
    ) {
      return;
    }
    this.rebuildSlotOrder(doc);
    for (const slot of this.slots) {
      const entity = doc.entities.find((item) => item.id === slot.id);
      if (entity) {
        this.syncEntityParams(slot, entity);
      }
    }
  }

  applyTransientCommand(
    command: SimCommand,
    doc: SceneDocument,
  ): { readonly ok: boolean; readonly messageKey: string | null } {
    this.doc = doc;
    const R = getRapier();
    if (command.type === 'impulse') {
      const slot = this.slotById.get(command.entityId);
      if (!slot?.body) {
        return { ok: false, messageKey: 'sim.error.missingEntity' };
      }
      const impulse = clampVec(command.impulse, MECHANICS_CONFIG.solver.bodyLimits.massMax);
      const before = kineticTotal(slot.body);
      if (command.point) {
        slot.body.applyImpulseAtPoint(
          { x: impulse[0], y: impulse[1], z: impulse[2] },
          { x: command.point[0], y: command.point[1], z: command.point[2] },
          true,
        );
      } else {
        slot.body.applyImpulse({ x: impulse[0], y: impulse[1], z: impulse[2] }, true);
      }
      const after = kineticTotal(slot.body);
      if (after > before) {
        this.inputEnergyJ += after - before;
      }
      this.syncStateFromWorld();
      return { ok: true, messageKey: null };
    }
    if (command.type === 'grab') {
      const slot = this.slotById.get(command.entityId);
      if (!slot?.body) {
        return { ok: false, messageKey: 'sim.error.missingEntity' };
      }
      if (command.target === null) {
        this.grab = null;
      } else {
        const target: Vec3 = [command.target[0], command.target[1], command.target[2]];
        if (target.some((value) => !Number.isFinite(value))) {
          return { ok: false, messageKey: 'sim.error.invalidPosition' };
        }
        if (this.grab && this.grab.entityId === command.entityId) {
          const dtSec =
            Math.max(1, this.stepIndex - this.grab.lastStep) /
            (doc.environment.dtHz || MECHANICS_CONFIG.solver.dtHzDefault);
          const raw: Vec3 = [
            (target[0] - this.grab.lastTarget[0]) / dtSec,
            (target[1] - this.grab.lastTarget[1]) / dtSec,
            (target[2] - this.grab.lastTarget[2]) / dtSec,
          ];
          const capped = clampVec(raw, MECHANICS_CONFIG.grab.maxSpeed);
          this.grab.targetVel = [
            this.grab.targetVel[0] * 0.55 + capped[0] * 0.45,
            this.grab.targetVel[1] * 0.55 + capped[1] * 0.45,
            this.grab.targetVel[2] * 0.55 + capped[2] * 0.45,
          ];
          this.grab.target = target;
          this.grab.lastTarget = target;
          this.grab.lastStep = this.stepIndex;
        } else {
          this.grab = {
            entityId: command.entityId,
            target,
            vertical: command.vertical === true,
            lastTarget: target,
            targetVel: [0, 0, 0],
            lastStep: this.stepIndex,
          };
        }
        slot.body.wakeUp();
      }
      return { ok: true, messageKey: null };
    }
    if (command.type === 'frozen') {
      const slot = this.slotById.get(command.entityId);
      if (!slot?.body) {
        return { ok: false, messageKey: 'sim.error.missingEntity' };
      }
      if (command.frozen) {
        this.frozen.add(command.entityId);
        slot.frozen = true;
        slot.body.setBodyType(R.RigidBodyType.Fixed, true);
        slot.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        slot.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      } else {
        this.frozen.delete(command.entityId);
        slot.frozen = false;
        const entity = doc.entities.find((item) => item.id === command.entityId);
        const bodyType = entity?.bodyType ?? 'dynamic';
        slot.body.setBodyType(
          bodyType === 'fixed'
            ? R.RigidBodyType.Fixed
            : bodyType === 'kinematic'
              ? R.RigidBodyType.KinematicVelocityBased
              : R.RigidBodyType.Dynamic,
          true,
        );
      }
      return { ok: true, messageKey: null };
    }
    if (command.type === 'explode') {
      const now =
        (this.stepIndex + 1) / (doc.environment.dtHz || MECHANICS_CONFIG.solver.dtHzDefault);
      if (now - this.lastExplosionTime < MECHANICS_CONFIG.explosive.cooldownMs / 1000) {
        return { ok: false, messageKey: 'mech.error.explosionCooldown' };
      }
      const radius = clampNumber(
        command.radius,
        MECHANICS_CONFIG.explosive.radiusMin,
        MECHANICS_CONFIG.explosive.radiusMax,
        MECHANICS_CONFIG.explosive.radiusDefault,
      );
      const maxDeltaV = Math.min(command.impulseMax, MECHANICS_CONFIG.explosive.impulseMax);
      let applied = false;
      for (const slot of this.slots) {
        if (!slot.body || slot.frozen) {
          continue;
        }
        const entity = slot.entity;
        if ((entity.bodyType ?? 'dynamic') !== 'dynamic') {
          continue;
        }
        const pos = slot.body.translation();
        const dx = pos.x - command.origin[0];
        const dy = pos.y - command.origin[1];
        const dz = pos.z - command.origin[2];
        const distance = Math.hypot(dx, dy, dz);
        if (distance > radius) {
          continue;
        }
        const clampedDistance = Math.max(1, distance);
        const deltaV = Math.min(
          maxDeltaV,
          maxDeltaV / clampedDistance ** MECHANICS_CONFIG.explosive.falloffPower,
        );
        const dirX = distance > 1e-6 ? dx / distance : 0;
        const dirY = distance > 1e-6 ? dy / distance : 1;
        const dirZ = distance > 1e-6 ? dz / distance : 0;
        const mass = slot.body.mass();
        const before = kineticTotal(slot.body);
        slot.body.applyImpulse(
          { x: dirX * deltaV * mass, y: dirY * deltaV * mass, z: dirZ * deltaV * mass },
          true,
        );
        const after = kineticTotal(slot.body);
        if (after > before) {
          this.inputEnergyJ += after - before;
        }
        applied = true;
      }
      this.lastExplosionTime = now;
      if (applied) {
        this.syncStateFromWorld();
      }
      return { ok: true, messageKey: null };
    }
    return { ok: true, messageKey: null };
  }

  private applyGrab(dt: number): void {
    if (!this.grab || !this.world) {
      return;
    }
    const slot = this.slotById.get(this.grab.entityId);
    if (!slot?.body) {
      this.grab = null;
      return;
    }
    const body = slot.body;
    if (!body.isDynamic()) {
      return;
    }
    const pos = body.translation();
    const vel = body.linvel();
    const dx = this.grab.target[0] - pos.x;
    const dy = this.grab.target[1] - pos.y;
    const dz = this.grab.target[2] - pos.z;
    const mass = Math.max(0.01, body.mass());
    const k = MECHANICS_CONFIG.grab.stiffnessPerKg * mass;
    const c = 2 * Math.sqrt(k * mass) * MECHANICS_CONFIG.grab.dampingFactor;
    const gravity = this.world.gravity;
    const ff = this.grab.targetVel;
    const fx = k * dx - c * (vel.x - ff[0]) - mass * gravity.x;
    const fy = k * dy - c * (vel.y - ff[1]) - mass * gravity.y;
    const fz = k * dz - c * (vel.z - ff[2]) - mass * gravity.z;
    const clamped = clampVec([fx, fy, fz], MECHANICS_CONFIG.grab.maxForceN);
    const grabWork = (clamped[0] * vel.x + clamped[1] * vel.y + clamped[2] * vel.z) * dt;
    if (grabWork > 0) {
      this.inputEnergyJ += grabWork;
    }
    body.applyImpulse({ x: clamped[0] * dt, y: clamped[1] * dt, z: clamped[2] * dt }, true);
    body.wakeUp();
  }

  private applySprings(dt: number, jointBreaks: { constraintId: string; force: number }[]): void {
    if (!this.world) {
      return;
    }
    for (const joint of this.joints) {
      if (joint.broken || joint.type !== 'spring') {
        continue;
      }
      const slotA = this.slotById.get(joint.a);
      const slotB = this.slotById.get(joint.b);
      if (!slotA?.body || !slotB?.body) {
        continue;
      }
      const bodyA = slotA.body;
      const bodyB = slotB.body;
      const anchorA = anchorOrDefault(joint.constraint.anchorA);
      const anchorB = anchorOrDefault(joint.constraint.anchorB);
      const worldA = this.anchorWorld(bodyA, anchorA);
      const worldB = this.anchorWorld(bodyB, anchorB);
      const dx = worldB[0] - worldA[0];
      const dy = worldB[1] - worldA[1];
      const dz = worldB[2] - worldA[2];
      const distance = Math.hypot(dx, dy, dz) || 1e-6;
      const dir: Vec3 = [dx / distance, dy / distance, dz / distance];
      const rest =
        joint.constraint.restLength ??
        Math.max(
          0,
          Math.hypot(
            slotB.entity.position[0] - slotA.entity.position[0],
            slotB.entity.position[1] - slotA.entity.position[1],
            slotB.entity.position[2] - slotA.entity.position[2],
          ),
        );
      const requestedK = joint.constraint.stiffness ?? 50;
      const requestedDamping = joint.constraint.damping ?? 0;
      const massA = bodyA.isDynamic() ? bodyA.mass() : Number.POSITIVE_INFINITY;
      const massB = bodyB.isDynamic() ? bodyB.mass() : Number.POSITIVE_INFINITY;
      const minMass = Math.min(massA, massB);
      const stabilityLimit = Number.isFinite(minMass)
        ? ((4 * minMass) / (dt * dt)) * 0.8
        : MECHANICS_CONFIG.solver.jointLimits.springKMax;
      const stiffness = clampNumber(
        requestedK,
        MECHANICS_CONFIG.solver.jointLimits.springKMin,
        Math.min(MECHANICS_CONFIG.solver.jointLimits.springKMax, stabilityLimit),
        requestedK,
      );
      const velA = this.pointVelocity(bodyA, worldA);
      const velB = this.pointVelocity(bodyB, worldB);
      const relV =
        (velB[0] - velA[0]) * dir[0] + (velB[1] - velA[1]) * dir[1] + (velB[2] - velA[2]) * dir[2];
      const forceMagnitude = stiffness * (distance - rest) + requestedDamping * relV;
      if (joint.constraint.breakForce && Math.abs(forceMagnitude) > joint.constraint.breakForce) {
        joint.broken = true;
        this.brokenJoints.add(joint.id);
        jointBreaks.push({ constraintId: joint.id, force: Math.abs(forceMagnitude) });
        continue;
      }
      const impulse = forceMagnitude * dt;
      if (bodyB.isDynamic()) {
        bodyB.applyImpulse(
          { x: -dir[0] * impulse, y: -dir[1] * impulse, z: -dir[2] * impulse },
          true,
        );
      }
      if (bodyA.isDynamic()) {
        bodyA.applyImpulse({ x: dir[0] * impulse, y: dir[1] * impulse, z: dir[2] * impulse }, true);
      }
    }
  }

  private applyDrag(dt: number): void {
    for (const slot of this.slots) {
      if (!slot.body || !slot.body.isDynamic()) continue;
      const dragK = slot.entity.params.dragK ?? 0;
      if (!(dragK > 0)) continue;
      const v = slot.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      if (speed < 1e-6) continue;
      const factor = -dragK * speed;
      slot.body.applyImpulse(
        { x: v.x * factor * dt, y: v.y * factor * dt, z: v.z * factor * dt },
        true,
      );
    }
  }

  private applyRadialJ(origin: Vec3, radius: number, J0: number, linear = true): void {
    for (const slot of this.slots) {
      if (!slot.body || !slot.body.isDynamic() || slot.frozen) continue;
      const pos = slot.body.translation();
      const dx = pos.x - origin[0];
      const dy = pos.y - origin[1];
      const dz = pos.z - origin[2];
      const distance = Math.hypot(dx, dy, dz);
      if (distance > radius) continue;
      const falloff = linear ? Math.max(0, 1 - distance / radius) : 1 / (1 + distance * distance);
      if (falloff <= 0) continue;
      const dirX = distance > 1e-6 ? dx / distance : 0;
      const dirY = distance > 1e-6 ? dy / distance : 1;
      const dirZ = distance > 1e-6 ? dz / distance : 0;
      const impulse = J0 * falloff;
      const mass = slot.body.mass();
      const before = kineticTotal(slot.body);
      slot.body.applyImpulse({ x: dirX * impulse, y: dirY * impulse, z: dirZ * impulse }, true);
      const after = kineticTotal(slot.body);
      if (after > before) this.inputEnergyJ += after - before;
      void mass;
    }
  }

  triggerEmitter(entityId: string): boolean {
    const slot = this.slotById.get(entityId);
    if (!slot || !slot.body || slot.entity.toolId !== 'mech.impulse') return false;
    const options = slot.entity.options ?? {};
    const J0 = Math.min(
      MECHANICS_CONFIG.explosive.impulseMax,
      Math.max(0, Number(options.J0 ?? 5)),
    );
    const R = Math.min(
      MECHANICS_CONFIG.explosive.radiusMax,
      Math.max(0.1, Number(options.R ?? 2.5)),
    );
    const pos = slot.body.translation();
    this.triggeredEmitters.add(entityId);
    this.applyRadialJ([pos.x, pos.y, pos.z], R, J0, true);
    this.syncStateFromWorld();
    return true;
  }

  setMotorForEntity(entityId: string, speed: number): boolean {
    const worldEntity = this.slotById.get(entityId);
    for (const joint of this.joints) {
      if (joint.type !== 'hinge' && joint.type !== 'slider') continue;
      const matches =
        joint.a === entityId ||
        joint.b === entityId ||
        (joint.constraint.motor && (joint.a === entityId || joint.b === entityId));
      if (!matches || !joint.joint) {
        if (matches && joint.a === entityId) continue;
      }
      const slotA = this.slotById.get(joint.a);
      const slotB = this.slotById.get(joint.b);
      if (!slotA || !slotB) continue;
      if (joint.a !== entityId && joint.b !== entityId) continue;
      if (joint.joint && 'configureMotorVelocity' in joint.joint) {
        try {
          (joint.joint as RapierNS.RevoluteImpulseJoint).configureMotorVelocity(speed, 1);
          slotA.body?.wakeUp();
          slotB.body?.wakeUp();
          void worldEntity;
          return true;
        } catch {
          // ignore unsupported joint
        }
      }
    }
    return false;
  }

  private applyFieldTools(dt: number): void {
    if (!this.world) return;
    const airDensity = this.doc?.environment.airDensity ?? 1.225;
    const currentStep = this.stepIndex;
    for (const field of this.slots) {
      if (!field.body) continue;
      const options = field.entity.options ?? {};
      const toolId = field.entity.toolId;
      const center = field.body.translation();
      if (toolId === 'mech.gravityZone') {
        const size = Number(options.size ?? field.entity.appearance.size[0]);
        const gZone = Number(options.gravityY ?? this.world.gravity.y);
        const deltaG = gZone - this.world.gravity.y;
        for (const slot of this.slots) {
          if (!slot.body || !slot.body.isDynamic()) continue;
          const p = slot.body.translation();
          if (
            Math.abs(p.x - center.x) <= size / 2 &&
            Math.abs(p.y - center.y) <= size / 2 &&
            Math.abs(p.z - center.z) <= size / 2
          ) {
            slot.body.applyImpulse({ x: 0, y: deltaG * slot.body.mass() * dt, z: 0 }, true);
          }
        }
      } else if (toolId === 'mech.fan') {
        const speed = Number(options.windSpeed ?? 4);
        const dirKey = String(options.direction ?? 'x');
        const dir: Vec3 = dirKey === 'y' ? [0, 1, 0] : dirKey === 'z' ? [0, 0, 1] : [1, 0, 0];
        const air: Vec3 = [dir[0] * speed, dir[1] * speed, dir[2] * speed];
        const volume = String(options.volume ?? '4,3,4')
          .split(',')
          .map(Number);
        const vx = volume[0] ?? 4;
        const vy = volume[1] ?? 3;
        const vz = volume[2] ?? 4;
        const sx = Number.isFinite(vx) ? vx : 4;
        const sy = Number.isFinite(vy) ? vy : 3;
        const sz = Number.isFinite(vz) ? vz : 4;
        const area = Number(options.area ?? 1.5);
        const cd = SANDBOX_CONFIG.limits.fanDragCoeff;
        for (const slot of this.slots) {
          if (!slot.body || !slot.body.isDynamic()) continue;
          const p = slot.body.translation();
          if (
            Math.abs(p.x - center.x) > sx / 2 ||
            Math.abs(p.y - center.y) > sy / 2 ||
            Math.abs(p.z - center.z) > sz / 2
          )
            continue;
          const v = slot.body.linvel();
          const rel = [air[0] - v.x, air[1] - v.y, air[2] - v.z] as Vec3;
          const relSpeed = Math.hypot(rel[0], rel[1], rel[2]);
          const k = 0.5 * airDensity * cd * area * relSpeed;
          slot.body.applyImpulse(
            { x: rel[0] * k * dt, y: rel[1] * k * dt, z: rel[2] * k * dt },
            true,
          );
        }
      } else if (toolId === 'mech.magnet') {
        const strength = Number(options.strength ?? 8);
        const range = Number(options.range ?? 4);
        const polarity = String(options.polarity ?? 'repel');
        const sign = polarity === 'attract' ? -1 : 1;
        const rMin = SANDBOX_CONFIG.limits.magneticMinRadius;
        for (const slot of this.slots) {
          if (!slot.body || !slot.body.isDynamic()) continue;
          const p = slot.body.translation();
          const dx = p.x - center.x;
          const dy = p.y - center.y;
          const dz = p.z - center.z;
          const distance = Math.hypot(dx, dy, dz);
          if (distance > range || distance < 1e-4) continue;
          const magnitude = Math.min(
            SANDBOX_CONFIG.limits.magneticMaxForce,
            strength / (distance * distance + rMin * rMin),
          );
          const f = sign * magnitude;
          slot.body.applyImpulse(
            {
              x: (dx / distance) * f * dt,
              y: (dy / distance) * f * dt,
              z: (dz / distance) * f * dt,
            },
            true,
          );
        }
      } else if (toolId === 'mech.impulse') {
        const triggerStep = Number(options.triggerStep ?? 12);
        if (currentStep === triggerStep && !this.triggeredEmitters.has(field.id)) {
          const J0 = Math.min(
            MECHANICS_CONFIG.explosive.impulseMax,
            Math.max(0, Number(options.J0 ?? 5)),
          );
          const R = Math.min(
            MECHANICS_CONFIG.explosive.radiusMax,
            Math.max(0.1, Number(options.R ?? 2.5)),
          );
          this.triggeredEmitters.add(field.id);
          this.applyRadialJ([center.x, center.y, center.z], R, J0, true);
        }
      } else if (toolId === 'mech.launcher') {
        if (currentStep === 0) {
          const boundId =
            typeof options.boundObjectId === 'string' ? options.boundObjectId : undefined;
          const target = boundId
            ? this.slotById.get(boundId)
            : this.slots.find((s) => s.body?.isDynamic());
          if (target?.body) {
            const speed = Math.min(
              SANDBOX_CONFIG.limits.launcherMaxSpeed,
              Number(options.speed ?? 8),
            );
            const angle = (Number(options.angleDeg ?? 35) * Math.PI) / 180;
            target.body.setLinvel(
              { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed, z: 0 },
              true,
            );
          }
        }
      }
    }
  }

  private applyPointMassGravity(dt: number): void {
    const attractors: {
      readonly x: number;
      readonly y: number;
      readonly z: number;
      readonly massKg: number;
    }[] = [];
    for (const slot of this.slots) {
      const toolId = slot.entity.toolId ?? '';
      if (!toolId.startsWith('grav.')) continue;
      if (
        toolId === 'grav.testParticle' ||
        toolId === 'grav.burnMarker' ||
        toolId === 'grav.lagrangeMarker'
      )
        continue;
      const massKg = slot.entity.params.massKg ?? 0;
      if (!(massKg > 0)) continue;
      const pos = slot.body
        ? slot.body.translation()
        : { x: slot.entity.position[0], y: slot.entity.position[1], z: slot.entity.position[2] };
      attractors.push({ x: pos.x, y: pos.y, z: pos.z, massKg });
    }
    if (attractors.length === 0) return;
    const G = 6.6743e-11;
    const soft2 = 0.05 * 0.05;
    for (const slot of this.slots) {
      if (!slot.body || !slot.body.isDynamic() || slot.frozen) continue;
      const tid = slot.entity.toolId ?? '';
      if (tid.startsWith('grav.') && tid !== 'grav.testParticle') continue;
      const pos = slot.body.translation();
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (const a of attractors) {
        const dx = a.x - pos.x;
        const dy = a.y - pos.y;
        const dz = a.z - pos.z;
        const d2 = dx * dx + dy * dy + dz * dz + soft2;
        const inv = 1 / (d2 * Math.sqrt(d2));
        const f = G * a.massKg * inv;
        ax += dx * f;
        ay += dy * f;
        az += dz * f;
      }
      if (!Number.isFinite(ax + ay + az)) continue;
      const m = slot.body.mass();
      const imp = { x: ax * m * dt, y: ay * m * dt, z: az * m * dt };
      slot.body.applyImpulse(imp, true);
      const before = kineticTotal(slot.body);
      const after = before;
      void after;
    }
  }

  private applyPulleyConstraints(dt: number): void {
    const world = this.world;
    if (!world) return;
    for (const joint of this.joints) {
      if (joint.broken || joint.type !== 'pulley') continue;
      const wheel = this.slotById.get(joint.a);
      const mA = this.slotById.get(joint.b);
      const mB = joint.constraint.c ? this.slotById.get(joint.constraint.c) : undefined;
      const bodyA = mA?.body;
      const bodyB = mB?.body;
      const wheelBody = wheel?.body;
      if (!wheelBody || !bodyA || !bodyB) continue;
      if (!bodyA.isDynamic() || !bodyB.isDynamic()) continue;
      const wheelPos = wheelBody.translation();
      const L = joint.constraint.maxLength ?? 2;
      const gy = world.gravity.y;
      bodyA.applyImpulse({ x: 0, y: gy * bodyA.mass() * dt, z: 0 }, true);
      bodyB.applyImpulse({ x: 0, y: gy * bodyB.mass() * dt, z: 0 }, true);
      for (let iter = 0; iter < 2; iter += 1) {
        const pA = bodyA.translation();
        const pB = bodyB.translation();
        const lenA = wheelPos.y - pA.y;
        const lenB = wheelPos.y - pB.y;
        const C = lenA + lenB - L;
        const vA = bodyA.linvel();
        const vB = bodyB.linvel();
        const Cdot = -vA.y - vB.y;
        const invMass = 1 / Math.max(1e-4, bodyA.mass()) + 1 / Math.max(1e-4, bodyB.mass());
        const lambda = (Cdot + C / Math.max(dt, 1e-4)) / invMass;
        if (lambda <= 0) continue;
        if (joint.constraint.breakForce && lambda / dt > joint.constraint.breakForce) {
          joint.broken = true;
          this.brokenJoints.add(joint.id);
          break;
        }
        bodyA.applyImpulse({ x: 0, y: lambda, z: 0 }, true);
        bodyB.applyImpulse({ x: 0, y: lambda, z: 0 }, true);
      }
    }
  }

  private applyConveyors(dt: number): void {
    if (!this.world) {
      return;
    }
    const g = Math.abs(this.world.gravity.y);
    for (const belt of this.slots) {
      if (!belt.body || belt.surfaceVelocity === 0) {
        continue;
      }
      if ((belt.entity.bodyType ?? 'fixed') !== 'fixed') {
        continue;
      }
      const size = belt.entity.appearance.size;
      const halfW = (size[0] ?? 1) / 2;
      const halfH = (size[1] ?? 1) / 2;
      const halfD = (size[2] ?? 1) / 2;
      const beltPos = belt.body.translation();
      const topY = beltPos.y + halfH;
      for (const slot of this.slots) {
        if (!slot.body || slot.id === belt.id || slot.frozen) {
          continue;
        }
        if (!slot.body.isDynamic()) {
          continue;
        }
        const pos = slot.body.translation();
        const bodyHalfHeight = Math.min(...resolveColliders(slot.entity).map((c) => c.size[1])) / 2;
        if (Math.abs(pos.y - bodyHalfHeight - topY) > 0.08) {
          continue;
        }
        if (
          Math.abs(pos.x - beltPos.x) > halfW + 0.5 ||
          Math.abs(pos.z - beltPos.z) > halfD + 0.5
        ) {
          continue;
        }
        const vel = slot.body.linvel();
        const relative = vel.x - belt.surfaceVelocity;
        if (Math.abs(relative) < 0.01) {
          continue;
        }
        const mass = slot.body.mass();
        const combinedFriction = (belt.material.friction + slot.material.friction) / 2;
        const maxImpulse = combinedFriction * mass * g * dt;
        const deltaV = Math.sign(relative) * Math.min(Math.abs(relative), maxImpulse / mass);
        slot.body.applyImpulse({ x: -deltaV * mass, y: 0, z: 0 }, true);
      }
    }
  }

  private anchorWorld(
    body: RapierRigidBody,
    anchor: { readonly x: number; readonly y: number; readonly z: number },
  ): Vec3 {
    const pos = body.translation();
    const rot = body.rotation();
    const rotated = rotateByQuaternion([anchor.x, anchor.y, anchor.z], rot);
    return [pos.x + rotated[0], pos.y + rotated[1], pos.z + rotated[2]];
  }

  private pointVelocity(body: RapierRigidBody, point: Vec3): Vec3 {
    if (!body.isDynamic()) {
      return [0, 0, 0];
    }
    const v = body.velocityAtPoint({ x: point[0], y: point[1], z: point[2] });
    return [v.x, v.y, v.z];
  }

  private updateCcd(dt: number): void {
    const factor = MECHANICS_CONFIG.solver.ccdSpeedFactor;
    for (const slot of this.slots) {
      if (!slot.body || !slot.body.isDynamic()) {
        continue;
      }
      const entity = slot.entity;
      if (entity.ccd === true) {
        slot.body.enableCcd(true);
        slot.ccdAuto = false;
        continue;
      }
      if (entity.ccd === false) {
        slot.body.enableCcd(false);
        slot.ccdAuto = false;
        continue;
      }
      const vel = slot.body.linvel();
      const speed = Math.hypot(vel.x, vel.y, vel.z);
      const minDim = slot.minDimension;
      const shouldCcd =
        speed > MECHANICS_CONFIG.solver.ccdAutoMinSpeed && speed * dt > factor * minDim;
      if (shouldCcd !== slot.ccdAuto || slot.body.isCcdEnabled() !== shouldCcd) {
        slot.body.enableCcd(shouldCcd);
      }
      slot.ccdAuto = shouldCcd;
    }
  }

  private drainContacts(dt: number, contacts: ContactDraft[]): void {
    if (!this.eventQueue || !this.world) {
      return;
    }
    const world = this.world;
    const cap = MECHANICS_CONFIG.impact.maxEventsPerStep;
    this.eventQueue.drainContactForceEvents((event) => {
      if (contacts.length >= cap) {
        return;
      }
      const handle1 = event.collider1();
      const handle2 = event.collider2();
      const entityA = this.colliderEntity.get(handle1);
      const entityB = this.colliderEntity.get(handle2);
      const impulse = event.totalForceMagnitude() * dt;
      if (impulse < MECHANICS_CONFIG.impact.minImpulse) {
        return;
      }
      const direction = event.maxForceDirection();
      const collider1 = world.getCollider(handle1);
      const collider2 = world.getCollider(handle2);
      const p1 = collider1?.translation() ?? { x: 0, y: 0, z: 0 };
      const p2 = collider2?.translation() ?? { x: 0, y: 0, z: 0 };
      const slotA = entityA ? this.slotById.get(entityA) : undefined;
      const slotB = entityB ? this.slotById.get(entityB) : undefined;
      const idxA = entityA ? this.slotIndexById.get(entityA) : undefined;
      const idxB = entityB ? this.slotIndexById.get(entityB) : undefined;
      const stateOf = (idx: number | undefined) => {
        if (idx === undefined) {
          return { pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3, ang: [0, 0, 0] as Vec3 };
        }
        const base = idx * STATE_STRIDE;
        return {
          pos: [this.prev[base] ?? 0, this.prev[base + 1] ?? 0, this.prev[base + 2] ?? 0] as Vec3,
          vel: [
            this.prev[base + 7] ?? 0,
            this.prev[base + 8] ?? 0,
            this.prev[base + 9] ?? 0,
          ] as Vec3,
          ang: [
            this.prev[base + 10] ?? 0,
            this.prev[base + 11] ?? 0,
            this.prev[base + 12] ?? 0,
          ] as Vec3,
        };
      };
      const sA = stateOf(idxA);
      const sB = stateOf(idxB);
      const fixedA = !slotA || (slotA.entity.bodyType ?? 'dynamic') === 'fixed';
      const fixedB = !slotB || (slotB.entity.bodyType ?? 'dynamic') === 'fixed';
      let nx = direction.x;
      let ny = direction.y;
      let nz = direction.z;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
      if (fixedA && !fixedB) {
        const dx = sB.pos[0] - sA.pos[0];
        const dy = sB.pos[1] - sA.pos[1];
        const dz = sB.pos[2] - sA.pos[2];
        if (dx * nx + dy * ny + dz * nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
      } else if (!fixedA && fixedB) {
        const dx = sA.pos[0] - sB.pos[0];
        const dy = sA.pos[1] - sB.pos[1];
        const dz = sA.pos[2] - sB.pos[2];
        if (dx * nx + dy * ny + dz * nz < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
      }
      const radiusA = slotA ? slotA.minDimension / 2 : 0;
      const radiusB = slotB ? slotB.minDimension / 2 : 0;
      const rA: Vec3 = fixedA ? [0, 0, 0] : [-nx * radiusA, -ny * radiusA, -nz * radiusA];
      const rB: Vec3 = fixedB
        ? [0, 0, 0]
        : fixedA
          ? [-nx * radiusB, -ny * radiusB, -nz * radiusB]
          : [nx * radiusB, ny * radiusB, nz * radiusB];
      const cross = (w: Vec3, r: Vec3): Vec3 => [
        w[1] * r[2] - w[2] * r[1],
        w[2] * r[0] - w[0] * r[2],
        w[0] * r[1] - w[1] * r[0],
      ];
      const wA = fixedA ? ([0, 0, 0] as Vec3) : cross(sA.ang, rA);
      const wB = fixedB ? ([0, 0, 0] as Vec3) : cross(sB.ang, rB);
      const vAc: Vec3 = fixedA
        ? [0, 0, 0]
        : [sA.vel[0] + wA[0], sA.vel[1] + wA[1], sA.vel[2] + wA[2]];
      const vBc: Vec3 = fixedB
        ? [0, 0, 0]
        : [sB.vel[0] + wB[0], sB.vel[1] + wB[1], sB.vel[2] + wB[2]];
      const rel: Vec3 = [vBc[0] - vAc[0], vBc[1] - vAc[1], vBc[2] - vAc[2]];
      const normalComponent = rel[0] * nx + rel[1] * ny + rel[2] * nz;
      const normalSpeed = Math.abs(normalComponent);
      const tangentSpeed = Math.hypot(
        rel[0] - normalComponent * nx,
        rel[1] - normalComponent * ny,
        rel[2] - normalComponent * nz,
      );
      const restitutionAvg =
        ((slotA?.material.restitution ?? 0) + (slotB?.material.restitution ?? 0)) / 2;
      const frictionAvg = ((slotA?.material.friction ?? 0) + (slotB?.material.friction ?? 0)) / 2;
      const impactLoss = 0.5 * impulse * normalSpeed * Math.max(0, 1 - restitutionAvg);
      const frictionLoss = frictionAvg * impulse * tangentSpeed;
      if (Number.isFinite(impactLoss + frictionLoss)) {
        this.lostEnergyJ += impactLoss + frictionLoss;
      }
      contacts.push({
        a: entityA ?? `collider-${handle1}`,
        b: entityB ?? `collider-${handle2}`,
        impulse,
        point: [(p1.x + p2.x) / 2, (p1.y + p2.y) / 2, (p1.z + p2.z) / 2],
        normal: [direction.x, direction.y, direction.z],
      });
    });
  }

  step(dt: number, inputs?: { readonly rng?: SimRng }): StepEvents {
    if (!this.world || !this.doc || !(dt > 0)) {
      return EMPTY_EVENTS;
    }
    this.prev.set(this.curr);
    const eventsContacts: ContactDraft[] = [];
    const jointBreaks: { constraintId: string; force: number }[] = [];
    const sleeps: string[] = [];
    const wakes: string[] = [];
    const nonFinite: string[] = [];
    const substeps = MECHANICS_CONFIG.solver.substepsByHz[this.doc.environment.dtHz] ?? 1;
    const subDt = dt / substeps;
    this.world.timestep = subDt;
    for (let substep = 0; substep < substeps; substep += 1) {
      this.applyGrab(subDt);
      this.applySprings(subDt, jointBreaks);
      this.applyConveyors(subDt);
      this.applyDrag(subDt);
      this.applyFieldTools(subDt);
      this.applyPointMassGravity(subDt);
      this.applyPulleyConstraints(subDt);
      this.updateCcd(subDt);
      this.world.step(this.eventQueue ?? undefined);
      this.drainContacts(subDt, eventsContacts);
      this.checkJointBreaks(jointBreaks);
    }
    // Sleeping/wake transitions.
    for (const slot of this.slots) {
      if (!slot.body || !slot.body.isDynamic()) {
        continue;
      }
      const sleeping = slot.body.isSleeping();
      if (sleeping !== slot.sleeping) {
        if (sleeping) {
          sleeps.push(slot.id);
        } else {
          wakes.push(slot.id);
        }
        slot.sleeping = sleeping;
      }
    }
    this.stepIndex += 1;
    this.syncStateFromWorld();
    this.detectNaNAndTunneling(nonFinite);
    void inputs;
    if (
      eventsContacts.length === 0 &&
      jointBreaks.length === 0 &&
      sleeps.length === 0 &&
      wakes.length === 0 &&
      nonFinite.length === 0
    ) {
      return EMPTY_EVENTS;
    }
    return {
      contacts: eventsContacts,
      jointBreaks,
      sleeps,
      wakes,
      missionSignals: {},
      nonFinite,
    };
  }

  private checkJointBreaks(jointBreaks: { constraintId: string; force: number }[]): void {
    if (!this.world) {
      return;
    }
    for (const joint of this.joints) {
      if (joint.broken || joint.type !== 'spring') {
        continue;
      }
      if (!joint.constraint.breakForce) {
        continue;
      }
      const slotA = this.slotById.get(joint.a);
      const slotB = this.slotById.get(joint.b);
      if (!slotA?.body || !slotB?.body) {
        continue;
      }
      const anchorA = anchorOrDefault(joint.constraint.anchorA);
      const anchorB = anchorOrDefault(joint.constraint.anchorB);
      const a = this.anchorWorld(slotA.body, anchorA);
      const b = this.anchorWorld(slotB.body, anchorB);
      const distance = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const rest = joint.constraint.restLength ?? distance;
      const stiffness = joint.constraint.stiffness ?? 50;
      const force = Math.abs(stiffness * (distance - rest));
      if (force > joint.constraint.breakForce && !joint.broken) {
        joint.broken = true;
        this.brokenJoints.add(joint.id);
        jointBreaks.push({ constraintId: joint.id, force });
        if (joint.joint) {
          try {
            this.world.removeImpulseJoint(joint.joint, true);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  private detectNaNAndTunneling(nonFinite: string[]): void {
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot) {
        continue;
      }
      const base = i * STATE_STRIDE;
      let finite = true;
      for (let k = 0; k < STATE_STRIDE; k += 1) {
        if (!Number.isFinite(this.curr[base + k] ?? 0)) {
          finite = false;
          break;
        }
      }
      if (!finite && slot.body) {
        nonFinite.push(slot.id);
        slot.body.setTranslation({ x: 0, y: 0, z: 0 }, true);
        slot.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        slot.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        slot.body.setBodyType(getRapier().RigidBodyType.Fixed, true);
      }
    }
    // Tunneling detector: check fast dynamic paths crossing thin fixed colliders.
    const suspects: string[] = [];
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      if (!slot?.body || !slot.body.isDynamic()) {
        continue;
      }
      const base = i * STATE_STRIDE;
      const prevX = this.prev[base] ?? 0;
      const prevY = this.prev[base + 1] ?? 0;
      const prevZ = this.prev[base + 2] ?? 0;
      const currX = this.curr[base] ?? 0;
      const currY = this.curr[base + 1] ?? 0;
      const currZ = this.curr[base + 2] ?? 0;
      if (Math.hypot(currX - prevX, currY - prevY, currZ - prevZ) < 0.4) {
        continue;
      }
      for (const wall of this.slots) {
        if (!wall.body || wall.body.isDynamic() || wall.id === slot.id) {
          continue;
        }
        const minDim = minColliderDimension(wall.entity);
        if (minDim > 0.25) {
          continue;
        }
        const wallPos = wall.body.translation();
        const size = wall.entity.appearance.size;
        const minAxis = size[0] <= size[1] && size[0] <= size[2] ? 0 : size[1] <= size[2] ? 1 : 2;
        const half = [size[0] / 2 + 0.05, size[1] / 2 + 0.05, size[2] / 2 + 0.05];
        const prevCoord = [prevX, prevY, prevZ][minAxis] ?? 0;
        const currCoord = [currX, currY, currZ][minAxis] ?? 0;
        const wallCoord = [wallPos.x, wallPos.y, wallPos.z][minAxis] ?? 0;
        const crossed = (prevCoord - wallCoord) * (currCoord - wallCoord) <= 0;
        if (!crossed) {
          continue;
        }
        const otherAxes = [0, 1, 2].filter((axis) => axis !== minAxis);
        const otherInside = otherAxes.every((axis) => {
          const point = [currX, currY, currZ][axis] ?? 0;
          const center = [wallPos.x, wallPos.y, wallPos.z][axis] ?? 0;
          return Math.abs(point - center) <= (half[axis] ?? 0);
        });
        if (otherInside) {
          suspects.push(slot.id);
          break;
        }
      }
    }
    this.tunnelingSuspects = suspects;
  }

  private syncStateFromWorld(): void {
    if (this.curr.length !== this.slots.length * STATE_STRIDE) {
      this.curr = new Float64Array(this.slots.length * STATE_STRIDE);
      this.prev = new Float64Array(this.slots.length * STATE_STRIDE);
      this.prev.set(this.curr);
    }
    for (let i = 0; i < this.slots.length; i += 1) {
      const slot = this.slots[i];
      const base = i * STATE_STRIDE;
      if (!slot?.body) {
        for (let k = 0; k < STATE_STRIDE; k += 1) {
          this.curr[base + k] = 0;
        }
        this.curr[base + 6] = 1;
        continue;
      }
      const pos = slot.body.translation(this.scratchVec);
      this.curr[base] = pos.x;
      this.curr[base + 1] = pos.y;
      this.curr[base + 2] = pos.z;
      const rot = slot.body.rotation(this.scratchRot);
      this.curr[base + 3] = rot.x;
      this.curr[base + 4] = rot.y;
      this.curr[base + 5] = rot.z;
      this.curr[base + 6] = rot.w;
      const vel = slot.body.linvel(this.scratchVel);
      this.curr[base + 7] = vel.x;
      this.curr[base + 8] = vel.y;
      this.curr[base + 9] = vel.z;
      const ang = slot.body.angvel(this.scratchVec);
      this.curr[base + 10] = ang.x;
      this.curr[base + 11] = ang.y;
      this.curr[base + 12] = ang.z;
    }
  }

  readState(out: Float64Array): void {
    out.set(this.curr);
  }

  readPreviousState(out: Float64Array): void {
    out.set(this.prev);
  }

  stepIndexNow(): number {
    return this.stepIndex;
  }

  rngState(): number {
    return this.rng.state();
  }

  snapshot(): Uint8Array {
    if (!this.world) {
      return new Uint8Array(0);
    }
    const engineBytes = this.world.takeSnapshot();
    const meta: SnapshotMeta = {
      stepIndex: this.stepIndex,
      rngState: this.rng.state(),
      frozen: [...this.frozen].sort(),
      broken: [...this.brokenJoints].sort(),
      lastExplosionTime: Number.isFinite(this.lastExplosionTime) ? this.lastExplosionTime : -1,
      lostEnergyJ: this.lostEnergyJ,
      inputEnergyJ: this.inputEnergyJ,
      bodies: this.slots.map((slot) => ({
        id: slot.id,
        bodyHandle: slot.body ? slot.body.handle : -1,
        colliderHandles: [...slot.colliderHandles],
      })),
      joints: this.joints.map((joint) => ({ id: joint.id, handle: joint.handle })),
    };
    const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
    const buffer = new ArrayBuffer(HEADER_BYTES + metaBytes.byteLength + engineBytes.byteLength);
    const view = new DataView(buffer);
    view.setUint32(0, SNAPSHOT_MAGIC, true);
    view.setUint32(4, SNAPSHOT_VERSION, true);
    view.setUint32(8, metaBytes.byteLength, true);
    view.setUint32(12, engineBytes.byteLength, true);
    view.setFloat64(16, this.stepIndex, true);
    view.setUint32(24, this.rng.state(), true);
    new Uint8Array(buffer, HEADER_BYTES, metaBytes.byteLength).set(metaBytes);
    new Uint8Array(buffer, HEADER_BYTES + metaBytes.byteLength).set(engineBytes);
    return new Uint8Array(buffer);
  }

  restore(bytes: Uint8Array): void {
    if (bytes.byteLength < HEADER_BYTES) {
      return;
    }
    const R = getRapier();
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== SNAPSHOT_MAGIC) {
      return;
    }
    const metaLength = view.getUint32(8, true);
    const engineLength = view.getUint32(12, true);
    if (HEADER_BYTES + metaLength + engineLength > buffer.byteLength) {
      return;
    }
    const metaText = new TextDecoder().decode(new Uint8Array(buffer, HEADER_BYTES, metaLength));
    let meta: SnapshotMeta;
    try {
      meta = JSON.parse(metaText) as SnapshotMeta;
    } catch {
      return;
    }
    const engineBytes = new Uint8Array(buffer, HEADER_BYTES + metaLength, engineLength);
    let restoredWorld: RapierWorld;
    try {
      restoredWorld = R.World.restoreSnapshot(engineBytes);
    } catch {
      return;
    }
    this.world?.free();
    this.eventQueue?.free();
    this.world = restoredWorld;
    this.eventQueue = new R.EventQueue(true);
    this.stepIndex = Math.round(meta.stepIndex);
    view.getUint32(24, true);
    this.rng.setState(view.getUint32(24, true));
    this.frozen = new Set(meta.frozen);
    this.brokenJoints = new Set(meta.broken);
    this.lastExplosionTime =
      meta.lastExplosionTime >= 0 ? meta.lastExplosionTime : Number.NEGATIVE_INFINITY;
    this.lostEnergyJ = Number.isFinite(meta.lostEnergyJ) ? meta.lostEnergyJ : 0;
    this.inputEnergyJ = Number.isFinite(meta.inputEnergyJ) ? meta.inputEnergyJ : 0;
    this.grab = null;
    const doc = this.doc;
    if (!doc) {
      return;
    }
    this.world.timestep = 1 / doc.environment.dtHz;
    this.world.gravity = {
      x: doc.environment.gravity[0],
      y: doc.environment.gravity[1],
      z: doc.environment.gravity[2],
    };
    this.world.numSolverIterations = MECHANICS_CONFIG.solver.iterationsByTier.medium;
    const bodyMeta = new Map(meta.bodies.map((item) => [item.id, item]));
    this.slots = [];
    this.slotById.clear();
    this.slotIndexById.clear();
    this.colliderEntity.clear();
    const entities = [...doc.entities].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const entity of entities) {
      const material = materialForEntity(entity);
      const info = bodyMeta.get(entity.id);
      let body: RapierRigidBody | null = null;
      const colliderHandles: number[] = [];
      if (entity.kind === 'rigid-body' && info && info.bodyHandle >= 0) {
        try {
          body = this.world.getRigidBody(info.bodyHandle);
        } catch {
          body = null;
        }
        for (const handle of info.colliderHandles) {
          colliderHandles.push(handle);
          this.colliderEntity.set(handle, entity.id);
        }
      }
      const inertia = body ? body.principalInertia() : { x: 0, y: 0, z: 0 };
      const slot: BodySlot = {
        id: entity.id,
        body,
        colliderHandles,
        entity,
        material,
        mass: body ? body.mass() : 1,
        inertia: [inertia.x, inertia.y, inertia.z],
        sleeping: body ? body.isSleeping() : false,
        ccdAuto: body ? body.isCcdEnabled() : false,
        frozen: this.frozen.has(entity.id),
        surfaceVelocity: entity.surfaceVelocity ?? 0,
        minDimension: minColliderDimension(entity),
        colliderSignature: colliderSignature(entity),
      };
      this.slotIndexById.set(slot.id, this.slots.length);
      this.slots.push(slot);
      this.slotById.set(slot.id, slot);
    }
    const jointMeta = new Map(meta.joints.map((item) => [item.id, item.handle]));
    this.joints = [];
    this.jointById.clear();
    const constraints = [...doc.constraints].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    for (const constraint of constraints) {
      const slotA = this.slotById.get(constraint.a);
      const slotB = this.slotById.get(constraint.b);
      if (!slotA?.body || !slotB?.body) {
        continue;
      }
      const handle = jointMeta.get(constraint.id) ?? -1;
      let joint: RapierImpulseJoint | null = null;
      const broken = this.brokenJoints.has(constraint.id);
      if (!broken && constraint.type !== 'spring' && handle >= 0) {
        try {
          joint = this.world.impulseJoints.get(handle);
        } catch {
          joint = null;
        }
      }
      const slot: JointSlot = {
        id: constraint.id,
        type: constraint.type,
        a: constraint.a,
        b: constraint.b,
        constraint,
        joint,
        handle,
        broken,
      };
      this.joints.push(slot);
      this.jointById.set(slot.id, slot);
    }
    this.curr = new Float64Array(this.slots.length * STATE_STRIDE);
    this.prev = new Float64Array(this.slots.length * STATE_STRIDE);
    this.syncStateFromWorld();
    this.prev.set(this.curr);
  }

  hash(): string {
    return hashState(this.curr, this.stepIndex);
  }

  readDiagnostics(): MechanicsDiagnostics {
    const bodies: SolverDiagnostics[] = [];
    for (const slot of this.slots) {
      if (!slot.body) {
        continue;
      }
      const body = slot.body;
      const vel = body.linvel();
      const ang = body.angvel();
      const keTrans = 0.5 * slot.mass * (vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
      let keRot = 0;
      try {
        const inertia = body.effectiveAngularInertia();
        keRot =
          0.5 *
          (ang.x * (inertia.m11 * ang.x + inertia.m12 * ang.y + inertia.m13 * ang.z) +
            ang.y * (inertia.m21 * ang.x + inertia.m22 * ang.y + inertia.m23 * ang.z) +
            ang.z * (inertia.m31 * ang.x + inertia.m32 * ang.y + inertia.m33 * ang.z));
      } catch {
        keRot = 0;
      }
      const bodyType = body.isFixed() ? 'fixed' : body.isKinematic() ? 'kinematic' : 'dynamic';
      bodies.push({
        entityId: slot.id,
        mass: slot.mass,
        inertia: [...slot.inertia] as [number, number, number],
        sleeping: body.isSleeping(),
        ccd: body.isCcdEnabled(),
        bodyType,
        friction: slot.material.friction,
        restitution: slot.material.restitution,
        density: slot.material.density,
        keTrans,
        keRot,
      });
    }
    return {
      bodies,
      ccdAutoEnabled: this.slots.filter((slot) => slot.ccdAuto).map((slot) => slot.id),
      tunnelingSuspects: [...this.tunnelingSuspects],
      brokenJoints: [...this.brokenJoints],
      lostEnergyJ: this.lostEnergyJ,
      inputEnergyJ: this.inputEnergyJ,
      stepMsLast: 0,
    };
  }

  raycast(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    maxDistance: number,
  ): {
    readonly entityId: string;
    readonly point: readonly [number, number, number];
    readonly distance: number;
  } | null {
    if (!this.world) {
      return null;
    }
    const R = getRapier();
    const length = Math.hypot(direction[0], direction[1], direction[2]) || 1;
    const ray = new R.Ray(
      { x: origin[0], y: origin[1], z: origin[2] },
      { x: direction[0] / length, y: direction[1] / length, z: direction[2] / length },
    );
    const hit = this.world.castRay(ray, maxDistance, true);
    if (!hit) {
      return null;
    }
    const entityId = this.colliderEntity.get(hit.collider.handle);
    if (!entityId) {
      return null;
    }
    const distance = hit.timeOfImpact;
    return {
      entityId,
      point: [
        origin[0] + (direction[0] / length) * distance,
        origin[1] + (direction[1] / length) * distance,
        origin[2] + (direction[2] / length) * distance,
      ],
      distance,
    };
  }

  dispose(): void {
    this.world?.free();
    this.eventQueue?.free();
    this.world = null;
    this.eventQueue = null;
    this.doc = null;
    this.slots = [];
    this.slotById.clear();
    this.colliderEntity.clear();
    this.joints = [];
    this.jointById.clear();
    this.curr = new Float64Array(0);
    this.prev = new Float64Array(0);
    this.grab = null;
    this.frozen.clear();
    this.brokenJoints.clear();
    this.triggeredEmitters.clear();
  }
}

function kineticTotal(body: RapierRigidBody): number {
  const vel = body.linvel();
  const ang = body.angvel();
  const mass = body.mass();
  let keRot = 0;
  try {
    const inertia = body.effectiveAngularInertia();
    keRot =
      0.5 *
      (ang.x * (inertia.m11 * ang.x + inertia.m12 * ang.y + inertia.m13 * ang.z) +
        ang.y * (inertia.m21 * ang.x + inertia.m22 * ang.y + inertia.m23 * ang.z) +
        ang.z * (inertia.m31 * ang.x + inertia.m32 * ang.y + inertia.m33 * ang.z));
  } catch {
    keRot = 0;
  }
  return 0.5 * mass * (vel.x * vel.x + vel.y * vel.y + vel.z * vel.z) + keRot;
}
