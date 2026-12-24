import { MATERIAL_PRESETS, MECHANICS_CONFIG } from '../../config/mechanics';
import { SANDBOX_CONFIG } from '../../config/sandbox';
import {
  createConstraint,
  createRigidBodyEntity,
  type ConstraintIR,
  type EntityIR,
  type SceneDocument,
  type Vec3,
} from '../../sim/ir';

export type SandboxCategory = 'bodies' | 'structure' | 'mechanisms' | 'fields';
export type SolverBinding = 'rigid' | 'joint' | 'field' | 'logic';

export interface ToolParamSchema {
  readonly key: string;
  readonly labelKey: string;
  readonly kind: 'number' | 'boolean' | 'select';
  readonly defaultValue: number | boolean | string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly unit?: string;
  readonly options?: readonly { readonly value: string; readonly labelKey: string }[];
  readonly target?: 'option' | 'param' | 'surfaceVelocity' | 'constraint';
}

export interface SpawnContext {
  readonly id: string;
  readonly position: Vec3;
  readonly rotationDeg: number;
  readonly doc: SceneDocument;
}

export interface SpawnResult {
  readonly entities: readonly EntityIR[];
  readonly constraints: readonly ConstraintIR[];
  readonly mainId: string;
}

export interface SandboxToolDef {
  readonly toolId: string;
  readonly category: SandboxCategory;
  readonly icon: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly modelNoteKey: string;
  readonly solverBinding: SolverBinding;
  readonly defaultSize: Vec3;
  readonly defaultBodyType: 'dynamic' | 'fixed';
  readonly defaultMaterial: string;
  readonly params: readonly ToolParamSchema[];
  readonly spawn: (ctx: SpawnContext) => SpawnResult;
}

const P = (
  key: string,
  labelKey: string,
  kind: ToolParamSchema['kind'],
  defaultValue: number | boolean | string,
  extra?: Partial<ToolParamSchema>,
): ToolParamSchema => ({ key, labelKey, kind, defaultValue, ...(extra ?? {}) });

function localQuatZ(angleRad: number): [number, number, number, number] {
  return [0, 0, Math.sin(angleRad / 2), Math.cos(angleRad / 2)];
}

function uniqueId(doc: SceneDocument, base: string, suffix = ''): string {
  const used = new Set(doc.entities.map((e) => e.id));
  let candidate = `${base}${suffix}`;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${n}${suffix}`;
    n += 1;
  }
  return candidate;
}

function uniqueConstraintId(doc: SceneDocument, base: string): string {
  const used = new Set(doc.constraints.map((c) => c.id));
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  return candidate;
}

interface PrimOpts {
  readonly bodyType?: 'dynamic' | 'fixed';
  readonly material?: string;
  readonly color?: string;
  readonly visual?: string;
  readonly mass?: number;
}

function prim(
  toolId: string,
  id: string,
  name: string,
  shape: 'box' | 'sphere' | 'cylinder' | 'capsule' | 'cone',
  size: Vec3,
  position: Vec3,
  rotDeg = 0,
  opts: PrimOpts = {},
): EntityIR {
  const material = opts.material ?? 'wood';
  const preset =
    typeof material === 'string' && material in MATERIAL_PRESETS
      ? MATERIAL_PRESETS[material as keyof typeof MATERIAL_PRESETS]
      : MATERIAL_PRESETS.wood;
  const base = createRigidBodyEntity({
    id,
    name,
    shape: shape === 'cone' ? 'box' : shape,
    size,
    position,
    orientation: localQuatZ((rotDeg * Math.PI) / 180),
    bodyType: opts.bodyType ?? 'dynamic',
    material,
    color: opts.color ?? preset.color,
    visualMaterialId: opts.visual ?? preset.visual,
    ...(opts.mass !== undefined ? { mass: opts.mass } : {}),
  });
  return {
    ...base,
    ...(shape === 'cone'
      ? {
          appearance: {
            shape: 'cone',
            size,
            color: opts.color ?? '#F59E0B',
            materialId: opts.visual ?? 'wood',
          },
          colliders: [{ id: 'cone', shape: 'cone' as const, size }],
        }
      : {}),
    toolId,
    locked: false,
    visible: true,
    options: {},
  };
}

function withOptions(
  entity: EntityIR,
  options: Record<string, number | string | boolean>,
): EntityIR {
  return { ...entity, options: { ...(entity.options ?? {}), ...options } };
}

function simpleTool(
  toolId: string,
  category: SandboxCategory,
  icon: string,
  shape: 'box' | 'sphere' | 'cylinder' | 'capsule' | 'cone',
  prefix: string,
  size: Vec3,
  material: string,
  color: string,
  visual: string,
  extra?: Partial<SandboxToolDef>,
): SandboxToolDef {
  return {
    toolId,
    category,
    icon,
    nameKey: `sandbox.tool.${toolId.split('.')[1]}`,
    descriptionKey: `sandbox.tool.${toolId.split('.')[1]}Desc`,
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'rigid',
    defaultSize: size,
    defaultBodyType: 'dynamic',
    defaultMaterial: material,
    params: [],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, prefix);
      const centerY = Math.max(size[1] / 2, ctx.position[1]);
      return {
        entities: [
          prim(
            toolId,
            id,
            toolId.split('.')[1] ?? id,
            shape,
            size,
            [ctx.position[0], centerY, ctx.position[2]],
            shape === 'sphere' ? 0 : ctx.rotationDeg,
            { material, color, visual },
          ),
        ],
        constraints: [],
        mainId: id,
      };
    },
    ...(extra ?? {}),
  };
}

function mechanismTools(): SandboxToolDef[] {
  const spring: SandboxToolDef = {
    toolId: 'mech.spring',
    category: 'mechanisms',
    icon: '⌁',
    nameKey: 'sandbox.tool.spring',
    descriptionKey: 'sandbox.tool.springDesc',
    modelNoteKey: 'sandbox.model.spring',
    solverBinding: 'joint',
    defaultSize: [0.4, 0.4, 0.4],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'rubber',
    params: [
      P('stiffness', 'sandbox.param.stiffness', 'number', 50, {
        min: 0.1,
        max: 100000,
        step: 5,
        unit: 'N/m',
        target: 'constraint',
      }),
      P('damping', 'sandbox.param.damping', 'number', 0.5, {
        min: 0,
        max: 1000,
        step: 0.1,
        unit: 'N·s/m',
        target: 'constraint',
      }),
      P('restLength', 'sandbox.param.restLength', 'number', 0.8, {
        min: 0.05,
        max: 10,
        step: 0.05,
        unit: 'm',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'spring');
      const anchorId = uniqueId(ctx.doc, base, '-anchor');
      const massId = uniqueId(ctx.doc, base, '-mass');
      const x = ctx.position[0];
      const y = Math.max(0.7, ctx.position[1] + 0.5);
      const z = ctx.position[2];
      const anchor = withOptions(
        prim('mech.spring', anchorId, 'Spring anchor', 'box', [0.25, 0.25, 0.25], [x, y, z], 0, {
          bodyType: 'fixed',
          material: 'steel',
          color: '#94A3B8',
          visual: 'metal',
        }),
        { stiffness: 50, damping: 0.5, restLength: 0.8 },
      );
      const mass = withOptions(
        prim('mech.spring', massId, 'Spring mass', 'box', [0.4, 0.4, 0.4], [x + 0.8, y, z], 0, {
          mass: 1,
          material: 'rubber',
          color: '#16A34A',
          visual: 'glossy',
        }),
        { stiffness: 50, damping: 0.5, restLength: 0.8 },
      );
      return {
        entities: [anchor, mass],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-spring`),
            type: 'spring',
            a: anchorId,
            b: massId,
            restLength: 0.8,
            stiffness: 50,
            damping: 0.5,
          }),
        ],
        mainId: massId,
      };
    },
  };
  const rope: SandboxToolDef = {
    toolId: 'mech.rope',
    category: 'mechanisms',
    icon: '／',
    nameKey: 'sandbox.tool.rope',
    descriptionKey: 'sandbox.tool.ropeDesc',
    modelNoteKey: 'sandbox.model.rope',
    solverBinding: 'joint',
    defaultSize: [0.35, 0.35, 0.35],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'steel',
    params: [
      P('maxLength', 'sandbox.param.maxLength', 'number', 1, {
        min: 0.05,
        max: 30,
        step: 0.05,
        unit: 'm',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'rope');
      const anchorId = uniqueId(ctx.doc, base, '-anchor');
      const bobId = uniqueId(ctx.doc, base, '-bob');
      const x = ctx.position[0];
      const y = Math.max(1.2, ctx.position[1] + 1);
      const z = ctx.position[2];
      const anchor = withOptions(
        prim('mech.rope', anchorId, 'Rope anchor', 'box', [0.2, 0.2, 0.2], [x, y, z], 0, {
          bodyType: 'fixed',
          material: 'steel',
          color: '#94A3B8',
          visual: 'metal',
        }),
        { maxLength: 1 },
      );
      const bob = withOptions(
        prim(
          'mech.rope',
          bobId,
          'Rope bob',
          'sphere',
          [0.35, 0.35, 0.35],
          [x + 0.4, y - Math.sqrt(1 - 0.16), z],
          0,
          { mass: 0.6, material: 'steel', color: '#7C3AED', visual: 'glossy' },
        ),
        { maxLength: 1 },
      );
      return {
        entities: [anchor, bob],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-rope`),
            type: 'rope',
            a: anchorId,
            b: bobId,
            maxLength: 1,
          }),
        ],
        mainId: bobId,
      };
    },
  };
  const hinge: SandboxToolDef = {
    toolId: 'mech.hinge',
    category: 'mechanisms',
    icon: '◎',
    nameKey: 'sandbox.tool.hinge',
    descriptionKey: 'sandbox.tool.hingeDesc',
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'joint',
    defaultSize: [1.2, 0.15, 0.3],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'wood',
    params: [
      P('motorSpeed', 'sandbox.param.motorSpeed', 'number', 0, {
        min: -30,
        max: 30,
        step: 0.5,
        unit: 'rad/s',
        target: 'constraint',
      }),
      P('maxTorque', 'sandbox.param.maxTorque', 'number', 5, {
        min: 0,
        max: 1000,
        step: 1,
        unit: 'N·m',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'hinge');
      const baseId = uniqueId(ctx.doc, base, '-base');
      const armId = uniqueId(ctx.doc, base, '-arm');
      const y = Math.max(0.7, ctx.position[1]);
      const anchor = withOptions(
        prim(
          'mech.hinge',
          baseId,
          'Hinge base',
          'box',
          [0.25, 0.25, 0.25],
          [ctx.position[0], y, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#64748B', visual: 'metal' },
        ),
        { motorSpeed: 0, maxTorque: 5 },
      );
      const arm = withOptions(
        prim(
          'mech.hinge',
          armId,
          'Hinge arm',
          'box',
          [1.2, 0.15, 0.3],
          [ctx.position[0] + 0.55, y, ctx.position[2]],
          0,
          { mass: 1 },
        ),
        { motorSpeed: 0, maxTorque: 5 },
      );
      return {
        entities: [anchor, arm],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-hinge`),
            type: 'hinge',
            a: baseId,
            b: armId,
            anchorA: [0, 0, 0],
            anchorB: [-0.5, 0, 0],
            axis: [0, 0, 1],
            motor: { speed: 0, maxTorque: 5 },
          }),
        ],
        mainId: armId,
      };
    },
  };
  const slider: SandboxToolDef = {
    toolId: 'mech.slider',
    category: 'mechanisms',
    icon: '↔',
    nameKey: 'sandbox.tool.slider',
    descriptionKey: 'sandbox.tool.sliderDesc',
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'joint',
    defaultSize: [2, 0.12, 0.4],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'wood',
    params: [
      P('motorSpeed', 'sandbox.param.motorSpeed', 'number', 0, {
        min: -30,
        max: 30,
        step: 0.5,
        unit: 'rad/s',
        target: 'constraint',
      }),
      P('maxTorque', 'sandbox.param.maxTorque', 'number', 5, {
        min: 0,
        max: 1000,
        step: 1,
        unit: 'N·m',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'slider');
      const railId = uniqueId(ctx.doc, base, '-rail');
      const blockId = uniqueId(ctx.doc, base, '-block');
      const y = Math.max(0.5, ctx.position[1]);
      const rail = withOptions(
        prim(
          'mech.slider',
          railId,
          'Slider rail',
          'box',
          [2, 0.12, 0.4],
          [ctx.position[0], y, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#64748B', visual: 'metal' },
        ),
        { motorSpeed: 0, maxTorque: 5 },
      );
      const block = withOptions(
        prim(
          'mech.slider',
          blockId,
          'Slider block',
          'box',
          [0.4, 0.35, 0.4],
          [ctx.position[0], y + 0.24, ctx.position[2]],
          0,
          { mass: 1 },
        ),
        { motorSpeed: 0, maxTorque: 5 },
      );
      return {
        entities: [rail, block],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-slider`),
            type: 'slider',
            a: railId,
            b: blockId,
            axis: [1, 0, 0],
            limits: [-0.7, 0.7],
            motor: { speed: 0, maxTorque: 5 },
          }),
        ],
        mainId: blockId,
      };
    },
  };
  const fixedJoint: SandboxToolDef = {
    toolId: 'mech.fixedJoint',
    category: 'mechanisms',
    icon: '▥',
    nameKey: 'sandbox.tool.fixedJoint',
    descriptionKey: 'sandbox.tool.fixedJointDesc',
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'joint',
    defaultSize: [0.4, 0.4, 0.4],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'wood',
    params: [
      P('breakForce', 'sandbox.param.breakForce', 'number', 0, {
        min: 0,
        max: 1000000,
        step: 10,
        unit: 'N',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'weld');
      const aId = uniqueId(ctx.doc, base, '-a');
      const bId = uniqueId(ctx.doc, base, '-b');
      const y = Math.max(0.3, ctx.position[1]);
      const a = withOptions(
        prim(
          'mech.fixedJoint',
          aId,
          'Weld block A',
          'box',
          [0.4, 0.4, 0.4],
          [ctx.position[0], y, ctx.position[2]],
          0,
          { mass: 1 },
        ),
        { breakForce: 0 },
      );
      const b = withOptions(
        prim(
          'mech.fixedJoint',
          bId,
          'Weld block B',
          'box',
          [0.4, 0.4, 0.4],
          [ctx.position[0] + 0.42, y, ctx.position[2]],
          0,
          { mass: 1 },
        ),
        { breakForce: 0 },
      );
      return {
        entities: [a, b],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-weld`),
            type: 'fixed',
            a: aId,
            b: bId,
          }),
        ],
        mainId: bId,
      };
    },
  };
  const pulley: SandboxToolDef = {
    toolId: 'mech.pulley',
    category: 'mechanisms',
    icon: '◉',
    nameKey: 'sandbox.tool.pulley',
    descriptionKey: 'sandbox.tool.pulleyDesc',
    modelNoteKey: 'sandbox.model.pulley',
    solverBinding: 'joint',
    defaultSize: [0.5, 0.5, 0.5],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'steel',
    params: [
      P('wheelRadius', 'sandbox.param.radius', 'number', 0.25, {
        min: 0.08,
        max: 1,
        step: 0.01,
        unit: 'm',
        target: 'option',
      }),
      P('ropeLength', 'sandbox.param.length', 'number', 2, {
        min: 0.5,
        max: 20,
        step: 0.1,
        unit: 'm',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'pulley');
      const wheelId = uniqueId(ctx.doc, base, '-wheel');
      const aId = uniqueId(ctx.doc, base, '-a');
      const bId = uniqueId(ctx.doc, base, '-b');
      const y = Math.max(1.5, ctx.position[1] + 2.2);
      const wheel = withOptions(
        prim(
          'mech.pulley',
          wheelId,
          'Pulley wheel',
          'cylinder',
          [0.5, 0.2, 0.5],
          [ctx.position[0], y, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#94A3B8', visual: 'metal' },
        ),
        { wheelRadius: 0.25, ropeLength: 2 },
      );
      const a = withOptions(
        prim(
          'mech.pulley',
          aId,
          'Pulley mass A',
          'box',
          [0.4, 0.4, 0.4],
          [ctx.position[0] - 0.6, y - 1, ctx.position[2]],
          0,
          { mass: 3, material: 'steel', color: '#EF4444', visual: 'metal' },
        ),
        { wheelRadius: 0.25, ropeLength: 2 },
      );
      const b = withOptions(
        prim(
          'mech.pulley',
          bId,
          'Pulley mass B',
          'box',
          [0.4, 0.4, 0.4],
          [ctx.position[0] + 0.6, y - 1, ctx.position[2]],
          0,
          { mass: 2, material: 'steel', color: '#3B82F6', visual: 'metal' },
        ),
        { wheelRadius: 0.25, ropeLength: 2 },
      );
      return {
        entities: [wheel, a, b],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-rope`),
            type: 'pulley',
            a: wheelId,
            b: aId,
            c: bId,
            maxLength: 2,
          }),
        ],
        mainId: bId,
      };
    },
  };
  const motor: SandboxToolDef = {
    toolId: 'mech.motor',
    category: 'mechanisms',
    icon: '⟳',
    nameKey: 'sandbox.tool.motor',
    descriptionKey: 'sandbox.tool.motorDesc',
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'joint',
    defaultSize: [0.7, 0.25, 0.7],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'steel',
    params: [
      P('speed', 'sandbox.param.speed', 'number', 4, {
        min: -30,
        max: 30,
        step: 0.5,
        unit: 'rad/s',
        target: 'constraint',
      }),
      P('maxTorque', 'sandbox.param.maxTorque', 'number', 20, {
        min: 0,
        max: 1000,
        step: 1,
        unit: 'N·m',
        target: 'constraint',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'motor');
      const baseId = uniqueId(ctx.doc, base, '-base');
      const wheelId = uniqueId(ctx.doc, base, '-wheel');
      const y = Math.max(0.8, ctx.position[1] + 0.75);
      const baseEntity = withOptions(
        prim(
          'mech.motor',
          baseId,
          'Motor base',
          'box',
          [0.3, 0.3, 0.3],
          [ctx.position[0], y - 0.55, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#64748B', visual: 'metal' },
        ),
        { speed: 4, maxTorque: 20 },
      );
      const wheel = withOptions(
        prim(
          'mech.motor',
          wheelId,
          'Motor wheel',
          'cylinder',
          [0.7, 0.25, 0.7],
          [ctx.position[0], y, ctx.position[2]],
          90,
          { mass: 2, material: 'steel', color: '#F97316', visual: 'metal' },
        ),
        { speed: 4, maxTorque: 20 },
      );
      return {
        entities: [baseEntity, wheel],
        constraints: [
          createConstraint({
            id: uniqueConstraintId(ctx.doc, `${base}-hinge`),
            type: 'hinge',
            a: baseId,
            b: wheelId,
            anchorA: [0, 0.55, 0],
            anchorB: [0, 0, 0],
            axis: [0, 0, 1],
            motor: { speed: 4, maxTorque: 20 },
          }),
        ],
        mainId: wheelId,
      };
    },
  };
  const conveyor: SandboxToolDef = {
    toolId: 'mech.conveyor',
    category: 'mechanisms',
    icon: '⇢',
    nameKey: 'sandbox.tool.conveyor',
    descriptionKey: 'sandbox.tool.conveyorDesc',
    modelNoteKey: 'sandbox.model.conveyor',
    solverBinding: 'rigid',
    defaultSize: [3, 0.22, 1.5],
    defaultBodyType: 'fixed',
    defaultMaterial: 'rubber',
    params: [
      P('speed', 'sandbox.param.speed', 'number', 1.5, {
        min: 0,
        max: 10,
        step: 0.1,
        unit: 'm/s',
        target: 'surfaceVelocity',
      }),
      P('direction', 'sandbox.param.direction', 'select', '1', {
        options: [
          { value: '1', labelKey: 'sandbox.dir.pos' },
          { value: '-1', labelKey: 'sandbox.dir.neg' },
        ],
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'conveyor');
      const entity = withOptions(
        prim(
          'mech.conveyor',
          id,
          'Conveyor',
          'box',
          [3, 0.22, 1.5],
          [ctx.position[0], 0.12, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'rubber', color: '#334155', visual: 'rubber' },
        ),
        { speed: 1.5, direction: '1' },
      );
      return { entities: [{ ...entity, surfaceVelocity: 1.5 }], constraints: [], mainId: id };
    },
  };
  return [spring, rope, hinge, slider, fixedJoint, pulley, motor, conveyor];
}

function fieldTools(): SandboxToolDef[] {
  const impulse: SandboxToolDef = {
    toolId: 'mech.impulse',
    category: 'fields',
    icon: '✹',
    nameKey: 'sandbox.tool.impulse',
    descriptionKey: 'sandbox.tool.impulseDesc',
    modelNoteKey: 'sandbox.model.impulse',
    solverBinding: 'field',
    defaultSize: [0.4, 0.3, 0.4],
    defaultBodyType: 'fixed',
    defaultMaterial: 'steel',
    params: [
      P('J0', 'sandbox.param.J0', 'number', 5, {
        min: 0,
        max: SANDBOX_CONFIG.limits.impulseJ0Max,
        step: 0.5,
        unit: 'N·s',
        target: 'option',
      }),
      P('R', 'sandbox.param.radius', 'number', SANDBOX_CONFIG.limits.impulseRadiusMax, {
        min: 0.2,
        max: SANDBOX_CONFIG.limits.impulseRadiusMax,
        step: 0.1,
        unit: 'm',
        target: 'option',
      }),
      P('triggerStep', 'sandbox.param.triggerStep', 'number', 12, {
        min: 0,
        max: 2400,
        step: 1,
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'impulse');
      const entity = withOptions(
        prim(
          'mech.impulse',
          id,
          'Impulse emitter',
          'cylinder',
          [0.4, 0.3, 0.4],
          [ctx.position[0], 0.15, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#F97316', visual: 'emissive' },
        ),
        { J0: 5, R: 2.5, triggerStep: 12 },
      );
      return { entities: [entity], constraints: [], mainId: id };
    },
  };
  const magnet: SandboxToolDef = {
    toolId: 'mech.magnet',
    category: 'fields',
    icon: '🧲',
    nameKey: 'sandbox.tool.magnet',
    descriptionKey: 'sandbox.tool.magnetDesc',
    modelNoteKey: 'sandbox.model.magnet',
    solverBinding: 'field',
    defaultSize: [0.4, 0.6, 0.4],
    defaultBodyType: 'fixed',
    defaultMaterial: 'steel',
    params: [
      P('strength', 'sandbox.param.strength', 'number', 8, {
        min: 0,
        max: 100,
        step: 0.5,
        target: 'option',
      }),
      P('range', 'sandbox.param.range', 'number', 4, {
        min: 0.5,
        max: 12,
        step: 0.1,
        unit: 'm',
        target: 'option',
      }),
      P('polarity', 'sandbox.param.polarity', 'select', 'repel', {
        options: [
          { value: 'repel', labelKey: 'sandbox.polarity.repel' },
          { value: 'attract', labelKey: 'sandbox.polarity.attract' },
        ],
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'magnet');
      const entity = withOptions(
        prim(
          'mech.magnet',
          id,
          'Magnet',
          'box',
          [0.4, 0.6, 0.4],
          [ctx.position[0], 0.3, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#DC2626', visual: 'metal' },
        ),
        { strength: 8, range: 4, polarity: 'repel' },
      );
      return { entities: [entity], constraints: [], mainId: id };
    },
  };
  const fan: SandboxToolDef = {
    toolId: 'mech.fan',
    category: 'fields',
    icon: '≋',
    nameKey: 'sandbox.tool.fan',
    descriptionKey: 'sandbox.tool.fanDesc',
    modelNoteKey: 'sandbox.model.fan',
    solverBinding: 'field',
    defaultSize: [0.5, 0.6, 0.3],
    defaultBodyType: 'fixed',
    defaultMaterial: 'steel',
    params: [
      P('windSpeed', 'sandbox.param.windSpeed', 'number', 4, {
        min: 0,
        max: 30,
        step: 0.5,
        unit: 'm/s',
        target: 'option',
      }),
      P('direction', 'sandbox.param.direction', 'select', 'x', {
        options: [
          { value: 'x', labelKey: 'sandbox.dir.x' },
          { value: 'y', labelKey: 'sandbox.dir.y' },
          { value: 'z', labelKey: 'sandbox.dir.z' },
        ],
        target: 'option',
      }),
      P('area', 'sandbox.param.area', 'number', 1.5, {
        min: 0.1,
        max: 10,
        step: 0.1,
        unit: 'm²',
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'fan');
      const entity = withOptions(
        prim(
          'mech.fan',
          id,
          'Fan zone',
          'box',
          [0.5, 0.6, 0.3],
          [ctx.position[0], 0.5, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#0EA5E9', visual: 'metal' },
        ),
        { windSpeed: 4, direction: 'x', area: 1.5, volume: '4,3,4' },
      );
      return { entities: [entity], constraints: [], mainId: id };
    },
  };
  const gravityZone: SandboxToolDef = {
    toolId: 'mech.gravityZone',
    category: 'fields',
    icon: '⇣',
    nameKey: 'sandbox.tool.gravityZone',
    descriptionKey: 'sandbox.tool.gravityZoneDesc',
    modelNoteKey: 'sandbox.model.gravityZone',
    solverBinding: 'field',
    defaultSize: [3, 3, 3],
    defaultBodyType: 'fixed',
    defaultMaterial: 'glass',
    params: [
      P('gravityY', 'sandbox.param.gravityY', 'number', -1.62, {
        min: -100,
        max: 100,
        step: 0.1,
        unit: 'm/s²',
        target: 'option',
      }),
      P('size', 'sandbox.param.size', 'number', 3, {
        min: 0.5,
        max: 10,
        step: 0.1,
        unit: 'm',
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'gravity-zone');
      const entity = withOptions(
        prim(
          'mech.gravityZone',
          id,
          'Gravity zone',
          'box',
          [3, 3, 3],
          [ctx.position[0], 1.7, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'glass', color: '#7C3AED', visual: 'glass' },
        ),
        { gravityY: -1.62, size: 3 },
      );
      return { entities: [entity], constraints: [], mainId: id };
    },
  };
  const launcher: SandboxToolDef = {
    toolId: 'mech.launcher',
    category: 'fields',
    icon: '➤',
    nameKey: 'sandbox.tool.launcher',
    descriptionKey: 'sandbox.tool.launcherDesc',
    modelNoteKey: 'sandbox.model.launcher',
    solverBinding: 'field',
    defaultSize: [0.5, 0.5, 0.5],
    defaultBodyType: 'fixed',
    defaultMaterial: 'steel',
    params: [
      P('speed', 'sandbox.param.speed', 'number', 8, {
        min: 0,
        max: SANDBOX_CONFIG.limits.launcherMaxSpeed,
        step: 0.5,
        unit: 'm/s',
        target: 'option',
      }),
      P('angleDeg', 'sandbox.param.angle', 'number', 35, {
        min: 0,
        max: 85,
        step: 1,
        unit: '°',
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const base = uniqueId(ctx.doc, 'launcher');
      const ballId = uniqueId(ctx.doc, base, '-ball');
      const baseEntity = withOptions(
        prim(
          'mech.launcher',
          base,
          'Launcher',
          'box',
          [0.5, 0.5, 0.5],
          [ctx.position[0], 0.25, ctx.position[2]],
          0,
          { bodyType: 'fixed', material: 'steel', color: '#0F766E', visual: 'metal' },
        ),
        { speed: 8, angleDeg: 35, boundObjectId: ballId },
      );
      const ball = prim(
        'mech.sphere',
        ballId,
        'Launched ball',
        'sphere',
        [0.36, 0.36, 0.36],
        [ctx.position[0] + 0.55, 0.6, ctx.position[2]],
        0,
        { mass: 0.4, material: 'rubber', color: '#F97316', visual: 'glossy' },
      );
      return { entities: [baseEntity, ball], constraints: [], mainId: base };
    },
  };
  return [impulse, magnet, fan, gravityZone, launcher];
}

function gravityTools(): SandboxToolDef[] {
  const attractor = (
    toolId: string,
    prefix: string,
    massKg: number,
    displayRadiusM: number,
    color: string,
    visual: string,
    bodyKind: string,
    hidden = false,
    dynamic = false,
  ): SandboxToolDef => ({
    toolId,
    category: 'fields',
    icon:
      bodyKind === 'star'
        ? '★'
        : bodyKind === 'planet'
          ? '🪐'
          : bodyKind === 'moon'
            ? '●'
            : bodyKind === 'asteroid'
              ? '⬟'
              : bodyKind === 'blackhole'
                ? '◉'
                : bodyKind === 'comet'
                  ? '☄'
                  : '✧',
    nameKey: `sandbox.tool.${toolId.split('.')[1]}`,
    descriptionKey: `sandbox.tool.${toolId.split('.')[1]}Desc`,
    modelNoteKey: 'sandbox.model.gravAttractor',
    solverBinding: 'field',
    defaultSize: [displayRadiusM * 2, displayRadiusM * 2, displayRadiusM * 2],
    defaultBodyType: dynamic ? 'dynamic' : 'fixed',
    defaultMaterial: 'steel',
    params: [],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, prefix);
      const y = Math.max(displayRadiusM, ctx.position[1]);
      const entity = prim(
        toolId,
        id,
        bodyKind,
        'sphere',
        [displayRadiusM * 2, displayRadiusM * 2, displayRadiusM * 2],
        [ctx.position[0], y, ctx.position[2]],
        0,
        {
          bodyType: dynamic ? 'dynamic' : 'fixed',
          material: 'steel',
          color,
          visual,
        },
      );
      return {
        entities: [
          {
            ...entity,
            params: { ...entity.params, massKg },
            options: { bodyKind, trail: false, ...(hidden ? { hidden: true } : {}), massKg },
          },
        ],
        constraints: [],
        mainId: id,
      };
    },
  });
  const marker = (toolId: string, prefix: string, color: string): SandboxToolDef => ({
    toolId,
    category: 'fields',
    icon: toolId === 'grav.burnMarker' ? 'Δv' : 'L',
    nameKey: `sandbox.tool.${toolId.split('.')[1]}`,
    descriptionKey: `sandbox.tool.${toolId.split('.')[1]}Desc`,
    modelNoteKey: 'sandbox.model.gravMarker',
    solverBinding: 'field',
    defaultSize: [0.3, 0.3, 0.3],
    defaultBodyType: 'fixed',
    defaultMaterial: 'glass',
    params: [],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, prefix);
      const entity = prim(
        toolId,
        id,
        prefix,
        'sphere',
        [0.3, 0.3, 0.3],
        [ctx.position[0], Math.max(0.3, ctx.position[1]), ctx.position[2]],
        0,
        {
          bodyType: 'fixed',
          material: 'glass',
          color,
          visual: 'glass',
        },
      );
      return {
        entities: [{ ...entity, options: { bodyKind: 'marker', hidden: true, trail: false } }],
        constraints: [],
        mainId: id,
      };
    },
  });
  return [
    attractor('grav.star', 'gravity-star', 1.98847e30, 0.5, '#F59E0B', 'emissive', 'star'),
    attractor('grav.planet', 'gravity-planet', 5.9722e24, 0.34, '#3B82F6', 'glossy', 'planet'),
    attractor('grav.moon', 'gravity-moon', 7.342e22, 0.2, '#CBD5E1', 'matte', 'moon'),
    attractor('grav.asteroid', 'gravity-asteroid', 1e18, 0.16, '#A8A29E', 'matte', 'asteroid'),
    attractor(
      'grav.blackhole',
      'gravity-blackhole',
      1.98847e31,
      0.36,
      '#111827',
      'emissive',
      'blackhole',
    ),
    attractor('grav.comet', 'gravity-comet', 1e15, 0.18, '#BAE6FD', 'emissive', 'comet'),
    attractor(
      'grav.testParticle',
      'gravity-test-particle',
      1e12,
      0.12,
      '#F97316',
      'glossy',
      'testParticle',
      false,
      true,
    ),
    marker('grav.burnMarker', 'gravity-burn', '#F97316'),
    marker('grav.lagrangeMarker', 'gravity-lagrange', '#38BDF8'),
  ];
}

function fluidToolEntity(
  toolId: string,
  id: string,
  name: string,
  shape: 'box' | 'sphere' | 'cylinder',
  size: Vec3,
  position: Vec3,
  params: Record<string, number>,
  color: string,
  visual: string,
  bodyKind: 'fluid-tool' | 'fluid-body',
  bodyType: 'fixed' | 'dynamic',
  material: string,
  options: Record<string, number | string | boolean> = {},
): EntityIR {
  const base = prim(toolId, id, name, shape, size, position, 0, {
    bodyType,
    material,
    color,
    visual,
  });
  return {
    ...base,
    kind: bodyKind,
    params: { ...params },
    options: { ...options },
  };
}

function fluidTools(): SandboxToolDef[] {
  const mk = (
    toolId: string,
    icon: string,
    prefix: string,
    shape: 'box' | 'sphere' | 'cylinder',
    size: Vec3,
    color: string,
    visual: string,
    material: string,
    params: readonly ToolParamSchema[],
    schemaParams: Record<string, number>,
    modelKey: string,
    bodyKind: 'fluid-tool' | 'fluid-body' = 'fluid-tool',
    bodyType: 'fixed' | 'dynamic' = 'fixed',
    extraOptions: Record<string, number | string | boolean> = {},
  ): SandboxToolDef => ({
    toolId,
    category: 'fields',
    icon,
    nameKey: `sandbox.tool.${toolId.split('.')[1]}`,
    descriptionKey: `sandbox.tool.${toolId.split('.')[1]}Desc`,
    modelNoteKey: modelKey,
    solverBinding: 'field',
    defaultSize: size,
    defaultBodyType: bodyType,
    defaultMaterial: material,
    params,
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, prefix);
      const pos: Vec3 = [ctx.position[0], Math.max(size[1] / 2, ctx.position[1]), ctx.position[2]];
      const built = fluidToolEntity(
        toolId,
        id,
        toolId.split('.')[1] ?? id,
        shape,
        size,
        pos,
        schemaParams,
        color,
        visual,
        bodyKind,
        bodyType,
        material,
        extraOptions,
      );
      // If the placed entity carries its own params, override defaults from schema values.
      const params: Record<string, number> = { ...built.params };
      for (const [key, value] of Object.entries(params)) {
        void key;
        void value;
      }
      return { entities: [built], constraints: [], mainId: id };
    },
  });
  return [
    mk(
      'fluid.tank',
      '▭',
      'fluid-tank',
      'box',
      [1.2, 0.9, 1.0],
      '#38BDF8',
      'glass',
      'glass',
      [
        P('widthM', 'sandbox.param.widthM', 'number', 1.2, { min: 0.2, max: 6, step: 0.1 }),
        P('heightM', 'sandbox.param.heightM', 'number', 0.9, { min: 0.2, max: 4, step: 0.1 }),
        P('initialFillM', 'sandbox.param.initialFillM', 'number', 0.4, {
          min: 0,
          max: 4,
          step: 0.05,
        }),
        P('spacingM', 'sandbox.param.spacingM', 'number', 0.06, {
          min: 0.02,
          max: 0.2,
          step: 0.01,
        }),
      ],
      { widthM: 1.2, heightM: 0.9, initialFillM: 0.4, spacingM: 0.06, c0: 20 },
      'sandbox.model.fluidTool',
    ),
    mk(
      'fluid.emitter',
      '💧',
      'fluid-emitter',
      'cylinder',
      [0.14, 0.14, 0.14],
      '#0EA5E9',
      'matte',
      'wood',
      [
        P('ratePerSec', 'sandbox.param.ratePerSec', 'number', 200, { min: 0, max: 3000, step: 10 }),
        P('speed', 'sandbox.param.speed', 'number', 1.0, { min: 0, max: 10, step: 0.1 }),
        P('dye', 'sandbox.param.dye', 'number', 0.1, { min: 0, max: 1, step: 0.05 }),
      ],
      { ratePerSec: 200, speed: 1.0, dirX: 0, dirY: -1, spreadDeg: 15, dye: 0.1 },
      'sandbox.model.fluidTool',
    ),
    mk(
      'fluid.drain',
      '⌄',
      'fluid-drain',
      'cylinder',
      [0.2, 0.12, 0.2],
      '#64748B',
      'metal',
      'steel',
      [
        P('ratePerSec', 'sandbox.param.ratePerSec', 'number', 120, { min: 0, max: 3000, step: 10 }),
        P('radiusM', 'sandbox.param.radiusM', 'number', 0.15, { min: 0.03, max: 1, step: 0.01 }),
      ],
      { ratePerSec: 120, radiusM: 0.15 },
      'sandbox.model.fluidTool',
    ),
    mk(
      'fluid.pump',
      '⇅',
      'fluid-pump',
      'box',
      [0.16, 0.16, 0.16],
      '#F59E0B',
      'metal',
      'steel',
      [
        P('ratePerSec', 'sandbox.param.ratePerSec', 'number', 80, { min: 0, max: 3000, step: 10 }),
        P('radiusM', 'sandbox.param.radiusM', 'number', 0.16, { min: 0.03, max: 1, step: 0.01 }),
      ],
      { ratePerSec: 80, radiusM: 0.16, outletDX: 0.4, outletDY: 0.4, outletVx: 0.6, outletVy: 0.8 },
      'sandbox.model.fluidTool',
      'fluid-tool',
      'fixed',
      { enabled: true },
    ),
    mk(
      'fluid.stirrer',
      '↻',
      'fluid-stirrer',
      'cylinder',
      [0.24, 0.16, 0.24],
      '#A855F7',
      'metal',
      'steel',
      [
        P('omega', 'sandbox.param.omega', 'number', 2, { min: -20, max: 20, step: 0.5 }),
        P('radiusM', 'sandbox.param.radiusM', 'number', 0.25, { min: 0.05, max: 1, step: 0.01 }),
      ],
      { omega: 2, radiusM: 0.25 },
      'sandbox.model.fluidTool',
      'fluid-tool',
      'fixed',
      { enabled: true },
    ),
    mk(
      'fluid.rain',
      '🌧',
      'fluid-rain',
      'cylinder',
      [0.3, 0.1, 0.3],
      '#60A5FA',
      'glass',
      'glass',
      [
        P('ratePerSec', 'sandbox.param.ratePerSec', 'number', 160, { min: 0, max: 3000, step: 10 }),
        P('dropSpeed', 'sandbox.param.speed', 'number', 2.2, { min: 0, max: 10, step: 0.1 }),
      ],
      { ratePerSec: 160, dropSpeed: 2.2, dye: 0.1 },
      'sandbox.model.fluidTool',
      'fluid-tool',
      'fixed',
      { enabled: true },
    ),
    mk(
      'fluid.waveMaker',
      '≈',
      'fluid-wave',
      'box',
      [0.16, 0.4, 0.4],
      '#0EA5E9',
      'glass',
      'glass',
      [
        P('amplitudeM', 'sandbox.param.amplitudeM', 'number', 0.02, {
          min: 0,
          max: 0.2,
          step: 0.005,
        }),
        P('frequencyHz', 'sandbox.param.frequencyHz', 'number', 0.8, {
          min: 0.1,
          max: 5,
          step: 0.1,
        }),
      ],
      { amplitudeM: 0.02, frequencyHz: 0.8 },
      'sandbox.model.fluidHeightfield',
      'fluid-tool',
      'fixed',
      { enabled: true },
    ),
    mk(
      'fluid.dye',
      '🎨',
      'fluid-dye',
      'cylinder',
      [0.12, 0.12, 0.12],
      '#C084FC',
      'matte',
      'wood',
      [
        P('ratePerSec', 'sandbox.param.ratePerSec', 'number', 60, { min: 0, max: 1000, step: 5 }),
        P('dye', 'sandbox.param.dye', 'number', 0.9, { min: 0, max: 1, step: 0.05 }),
      ],
      { ratePerSec: 60, speed: 0.6, dirX: 0, dirY: -1, spreadDeg: 4, dye: 0.9 },
      'sandbox.model.fluidDye',
      'fluid-tool',
      'fixed',
      { enabled: true },
    ),
    mk(
      'fluid.pool',
      '🌊',
      'fluid-pool',
      'box',
      [4, 0.12, 4],
      '#38BDF8',
      'glass',
      'glass',
      [
        P('sizeM', 'sandbox.param.sizeM', 'number', 4, { min: 0.5, max: 12, step: 0.5 }),
        P('depthM', 'sandbox.param.depthM', 'number', 0.5, { min: 0.05, max: 10, step: 0.05 }),
      ],
      { sizeM: 4, depthM: 0.5, damping: 0.02, reflectiveWalls: 0 },
      'sandbox.model.fluidPool',
      'fluid-tool',
      'fixed',
      { reflectiveWalls: false },
    ),
    mk(
      'fluid.pipe',
      '▬',
      'fluid-pipe',
      'cylinder',
      [0.16, 0.16, 1.0],
      '#94A3B8',
      'glass',
      'glass',
      [
        P('radiusM', 'sandbox.param.radiusM', 'number', 0.005, {
          min: 0.001,
          max: 0.1,
          step: 0.001,
        }),
        P('deltaPressurePa', 'sandbox.param.pressure', 'number', 1000, {
          min: 1,
          max: 100000,
          step: 10,
        }),
      ],
      { radiusM: 0.005, lengthM: 1, deltaPressurePa: 1000, viscosityPaS: 0.001 },
      'sandbox.model.fluidPipe',
    ),
    mk(
      'fluid.venturi',
      '⧗',
      'fluid-venturi',
      'cylinder',
      [0.16, 0.16, 1.2],
      '#38BDF8',
      'glass',
      'glass',
      [
        P('inletVelocityMps', 'sandbox.param.speed', 'number', 1, {
          min: 0.05,
          max: 10,
          step: 0.05,
        }),
        P('inletAreaM2', 'sandbox.param.area', 'number', 0.002, {
          min: 0.0001,
          max: 0.05,
          step: 0.0001,
        }),
      ],
      { inletAreaM2: 0.002, throatAreaM2: 0.001, inletVelocityMps: 1, lengthM: 1.2 },
      'sandbox.model.fluidVenturi',
    ),
    mk(
      'fluid.float',
      '▣',
      'fluid-float',
      'box',
      [0.24, 0.24, 0.24],
      '#B45309',
      'wood',
      'wood',
      [P('densityKgM3', 'sandbox.param.density', 'number', 600, { min: 50, max: 10000, step: 10 })],
      { densityKgM3: 600, material: 0 },
      'sandbox.model.fluidFloat',
      'fluid-body',
      'dynamic',
      { densityKgM3: 600 },
    ),
  ];
}

function waveEntityTool(
  toolId: string,
  icon: string,
  prefix: string,
  shape: 'box' | 'sphere' | 'cylinder',
  size: Vec3,
  color: string,
  visual: string,
  material: string,
  schemaParams: Record<string, number>,
  options: Record<string, number | string | boolean>,
  modelKey: string,
): SandboxToolDef {
  return {
    toolId,
    category: 'fields',
    icon,
    nameKey: `sandbox.tool.${toolId.split('.')[1]}`,
    descriptionKey: `sandbox.tool.${toolId.split('.')[1]}Desc`,
    modelNoteKey: modelKey,
    solverBinding: 'field',
    defaultSize: size,
    defaultBodyType: 'fixed',
    defaultMaterial: material,
    params: [],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, prefix);
      const pos: Vec3 = [ctx.position[0], Math.max(0.1, ctx.position[1]), ctx.position[2]];
      const base = prim(toolId, id, toolId.split('.')[1] ?? id, shape, size, pos, 0, {
        bodyType: 'fixed',
        material,
        color,
        visual,
      });
      return {
        entities: [
          { ...base, kind: 'wave-tool', params: { ...schemaParams }, options: { ...options } },
        ],
        constraints: [],
        mainId: id,
      };
    },
  };
}

function waveTools(): SandboxToolDef[] {
  return [
    waveEntityTool(
      'wave.pointSource',
      '◉',
      'wave-source',
      'sphere',
      [0.16, 0.16, 0.16],
      '#0EA5E9',
      'emissive',
      'glass',
      { frequencyHz: 2, amplitude: 0.08, phaseRad: 0 },
      { enabled: true },
      'sandbox.model.waveTool',
    ),
    waveEntityTool(
      'wave.lineSource',
      '▬',
      'wave-line',
      'box',
      [0.1, 0.1, 1.2],
      '#38BDF8',
      'emissive',
      'glass',
      { frequencyHz: 2, amplitude: 0.1, lengthM: 1.2, angleDeg: 90 },
      { enabled: true },
      'sandbox.model.waveTool',
    ),
    waveEntityTool(
      'wave.barrier',
      '▥',
      'wave-barrier',
      'box',
      [0.08, 0.1, 1.4],
      '#64748B',
      'matte',
      'steel',
      { slitCount: 2, slitWidthM: 0.08, slitSpacingM: 0.4, xM: 2 },
      {},
      'sandbox.model.waveTool',
    ),
    waveEntityTool(
      'wave.string',
      '〰',
      'wave-string',
      'cylinder',
      [0.06, 0.06, 1.0],
      '#F59E0B',
      'matte',
      'wood',
      { lengthM: 1, tensionN: 100, densityKgM: 0.01, harmonic: 1 },
      { endMode: 'fixed-fixed' },
      'sandbox.model.waveTool',
    ),
    waveEntityTool(
      'wave.membrane',
      '▦',
      'wave-membrane',
      'box',
      [0.8, 0.05, 0.8],
      '#A855F7',
      'matte',
      'glass',
      { sizeM: 1, waveSpeedMps: 120, modeM: 2, modeN: 2 },
      {},
      'sandbox.model.waveTool',
    ),
    waveEntityTool(
      'optics.laser',
      '→',
      'optics-laser',
      'cylinder',
      [0.16, 0.1, 0.1],
      '#EF4444',
      'emissive',
      'metal',
      { wavelengthNm: 532, rayCount: 1, angleDeg: 0 },
      { enabled: true },
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.source',
      '✦',
      'optics-source',
      'sphere',
      [0.14, 0.14, 0.14],
      '#FDE68A',
      'emissive',
      'glass',
      { wavelengthNm: 532, rayCount: 21, angleDeg: 0 },
      { enabled: true },
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.lensConvex',
      '◖',
      'optics-lens-convex',
      'cylinder',
      [0.12, 0.16, 0.16],
      '#93C5FD',
      'glass',
      'glass',
      { focalM: 0.1, heightM: 0.08, apertureM: 0.06 },
      {},
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.lensConcave',
      '◗',
      'optics-lens-concave',
      'cylinder',
      [0.1, 0.16, 0.16],
      '#60A5FA',
      'glass',
      'glass',
      { focalM: -0.1, heightM: 0.08, apertureM: 0.06 },
      {},
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.mirrorPlane',
      '│',
      'optics-mirror-plane',
      'box',
      [0.04, 0.3, 0.04],
      '#CBD5E1',
      'metal',
      'steel',
      { angleDeg: 45, heightM: 0.3 },
      {},
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.mirrorCurved',
      '❨',
      'optics-mirror-curved',
      'box',
      [0.08, 0.3, 0.08],
      '#94A3B8',
      'metal',
      'steel',
      { focalM: 0.1, heightM: 0.3, angleDeg: 90 },
      {},
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.prism',
      '△',
      'optics-prism',
      'cylinder',
      [0.22, 0.14, 0.22],
      '#A5F3FC',
      'glass',
      'glass',
      { apexDeg: 45, heightM: 0.12 },
      { material: 'crown' },
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.slab',
      '▭',
      'optics-slab',
      'box',
      [0.3, 0.15, 0.2],
      '#BAE6FD',
      'glass',
      'glass',
      { widthM: 0.3, heightM: 0.15, angleDeg: 0 },
      { material: 'crown' },
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.aperture',
      '◯',
      'optics-aperture',
      'box',
      [0.1, 0.25, 0.08],
      '#64748B',
      'matte',
      'steel',
      { apertureM: 0.02, heightM: 0.25, angleDeg: 90 },
      {},
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'optics.screen',
      '▮',
      'optics-screen',
      'box',
      [0.04, 0.3, 0.2],
      '#E2E8F0',
      'matte',
      'glass',
      { heightM: 0.3, widthM: 0.2, angleDeg: 90 },
      {},
      'sandbox.model.opticsTool',
    ),
    waveEntityTool(
      'sound.speaker',
      '🔊',
      'sound-speaker',
      'cylinder',
      [0.18, 0.18, 0.18],
      '#F97316',
      'metal',
      'wood',
      { frequencyHz: 440, sourceSpeedMps: 20 },
      { enabled: true },
      'sandbox.model.soundTool',
    ),
    waveEntityTool(
      'sound.tube',
      '▯',
      'sound-tube',
      'cylinder',
      [0.1, 0.2, 0.1],
      '#22D3EE',
      'glass',
      'glass',
      { lengthM: 0.195, frequencyHz: 440 },
      {},
      'sandbox.model.soundTool',
    ),
  ];
}

export const SANDBOX_TOOLS: readonly SandboxToolDef[] = [
  simpleTool('mech.box', 'bodies', '▢', 'box', 'box', [0.5, 0.5, 0.5], 'wood', '#B45309', 'wood'),
  simpleTool(
    'mech.sphere',
    'bodies',
    '●',
    'sphere',
    'ball',
    [0.5, 0.5, 0.5],
    'rubber',
    '#F97316',
    'glossy',
  ),
  simpleTool(
    'mech.cylinder',
    'bodies',
    '⬭',
    'cylinder',
    'cylinder',
    [0.5, 0.9, 0.5],
    'steel',
    '#94A3B8',
    'metal',
  ),
  simpleTool(
    'mech.capsule',
    'bodies',
    '▮',
    'capsule',
    'capsule',
    [0.5, 1.1, 0.5],
    'rubber',
    '#7C3AED',
    'rubber',
  ),
  simpleTool(
    'mech.cone',
    'bodies',
    '▲',
    'cone',
    'cone',
    [0.6, 0.8, 0.6],
    'wood',
    '#F59E0B',
    'wood',
  ),
  {
    toolId: 'mech.compound',
    category: 'bodies',
    icon: '▣',
    nameKey: 'sandbox.tool.compound',
    descriptionKey: 'sandbox.tool.compoundDesc',
    modelNoteKey: 'sandbox.model.compound',
    solverBinding: 'rigid',
    defaultSize: [1.1, 0.4, 0.6],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'wood',
    params: [],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'compound');
      const entity = prim(
        'mech.compound',
        id,
        'Compound body',
        'box',
        [1.1, 0.4, 0.6],
        [ctx.position[0], Math.max(0.21, ctx.position[1]), ctx.position[2]],
        ctx.rotationDeg,
      );
      return {
        entities: [
          {
            ...entity,
            colliders: [
              { id: 'left', shape: 'box', size: [0.7, 0.4, 0.6], offset: [-0.35, 0, 0] },
              { id: 'right', shape: 'box', size: [0.4, 0.4, 0.4], offset: [0.35, 0, 0] },
            ],
          },
        ],
        constraints: [],
        mainId: id,
      };
    },
  },
  {
    toolId: 'mech.container',
    category: 'bodies',
    icon: '▤',
    nameKey: 'sandbox.tool.container',
    descriptionKey: 'sandbox.tool.containerDesc',
    modelNoteKey: 'sandbox.model.container',
    solverBinding: 'rigid',
    defaultSize: [1.4, 0.9, 1.4],
    defaultBodyType: 'dynamic',
    defaultMaterial: 'wood',
    params: [],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'bin');
      const entity = prim(
        'mech.container',
        id,
        'Open bin',
        'box',
        [1.4, 0.9, 1.4],
        [ctx.position[0], Math.max(0.46, ctx.position[1]), ctx.position[2]],
        ctx.rotationDeg,
        { mass: 2 },
      );
      return {
        entities: [
          {
            ...entity,
            colliders: [
              { id: 'floor', shape: 'box', size: [1.4, 0.12, 1.4], offset: [0, -0.39, 0] },
              { id: 'wall-l', shape: 'box', size: [0.12, 0.9, 1.4], offset: [-0.64, 0, 0] },
              { id: 'wall-r', shape: 'box', size: [0.12, 0.9, 1.4], offset: [0.64, 0, 0] },
              { id: 'wall-f', shape: 'box', size: [1.4, 0.9, 0.12], offset: [0, 0, -0.64] },
              { id: 'wall-b', shape: 'box', size: [1.4, 0.9, 0.12], offset: [0, 0, 0.64] },
            ],
          },
        ],
        constraints: [],
        mainId: id,
      };
    },
  },
  {
    toolId: 'mech.ramp',
    category: 'structure',
    icon: '◢',
    nameKey: 'sandbox.tool.ramp',
    descriptionKey: 'sandbox.tool.rampDesc',
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'rigid',
    defaultSize: [2.6, 0.16, 1.5],
    defaultBodyType: 'fixed',
    defaultMaterial: 'wood',
    params: [
      P('length', 'sandbox.param.length', 'number', 2.6, {
        min: 0.5,
        max: 8,
        step: 0.1,
        unit: 'm',
        target: 'option',
      }),
      P('angleDeg', 'sandbox.param.angle', 'number', 25, {
        min: 5,
        max: 70,
        step: 1,
        unit: '°',
        target: 'option',
      }),
      P('width', 'sandbox.param.width', 'number', 1.5, {
        min: 0.3,
        max: 4,
        step: 0.1,
        unit: 'm',
        target: 'option',
      }),
    ],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'ramp');
      const angleDeg = 25;
      const angle = (angleDeg * Math.PI) / 180;
      const y = 1.3 * Math.sin(angle) + 0.08 * Math.cos(angle) + 0.02;
      const entity = withOptions(
        prim(
          'mech.ramp',
          id,
          'Ramp',
          'box',
          [2.6, 0.16, 1.5],
          [ctx.position[0], y, ctx.position[2]],
          ctx.rotationDeg - angleDeg,
          { bodyType: 'fixed', material: 'wood', color: '#475569', visual: 'matte' },
        ),
        { length: 2.6, angleDeg, width: 1.5 },
      );
      return { entities: [entity], constraints: [], mainId: id };
    },
  },
  {
    toolId: 'mech.wall',
    category: 'structure',
    icon: '▌',
    nameKey: 'sandbox.tool.wall',
    descriptionKey: 'sandbox.tool.wallDesc',
    modelNoteKey: 'sandbox.model.rigid',
    solverBinding: 'rigid',
    defaultSize: [2, 1.5, 0.3],
    defaultBodyType: 'fixed',
    defaultMaterial: 'steel',
    params: [P('static', 'sandbox.param.static', 'boolean', true, { target: 'option' })],
    spawn: (ctx) => {
      const id = uniqueId(ctx.doc, 'wall');
      const entity = withOptions(
        prim(
          'mech.wall',
          id,
          'Wall',
          'box',
          [2, 1.5, 0.3],
          [ctx.position[0], 0.75, ctx.position[2]],
          ctx.rotationDeg,
          { bodyType: 'fixed', material: 'steel', color: '#64748B', visual: 'metal' },
        ),
        { static: true },
      );
      return { entities: [entity], constraints: [], mainId: id };
    },
  },
  simpleTool(
    'mech.plank',
    'structure',
    '▬',
    'box',
    'plank',
    [2.4, 0.12, 0.6],
    'wood',
    '#B45309',
    'wood',
    {
      defaultSize: [2.4, 0.12, 0.6],
      spawn: (ctx) => {
        const id = uniqueId(ctx.doc, 'plank');
        return {
          entities: [
            prim(
              'mech.plank',
              id,
              'Plank',
              'box',
              [2.4, 0.12, 0.6],
              [ctx.position[0], Math.max(0.2, ctx.position[1]), ctx.position[2]],
              ctx.rotationDeg,
              { mass: 1 },
            ),
          ],
          constraints: [],
          mainId: id,
        };
      },
    },
  ),
  ...mechanismTools(),
  ...fieldTools(),
  ...gravityTools(),
  ...fluidTools(),
  ...waveTools(),
];

export function allTools(): readonly SandboxToolDef[] {
  return SANDBOX_TOOLS;
}

export function getTool(toolId: string | undefined): SandboxToolDef | null {
  return toolId ? (SANDBOX_TOOLS.find((tool) => tool.toolId === toolId) ?? null) : null;
}

export function isKnownToolId(toolId: string | undefined): boolean {
  return getTool(toolId) !== null;
}

export function toolsByCategory(category: SandboxCategory): readonly SandboxToolDef[] {
  return SANDBOX_TOOLS.filter((tool) => tool.category === category);
}

export const SANDBOX_CATEGORIES: readonly SandboxCategory[] = [
  'bodies',
  'structure',
  'mechanisms',
  'fields',
];

export const CATEGORY_KEYS: Record<SandboxCategory, string> = {
  bodies: 'sandbox.cat.bodies',
  structure: 'sandbox.cat.structure',
  mechanisms: 'sandbox.cat.mechanisms',
  fields: 'sandbox.cat.fields',
};

export function searchTools(
  query: string,
  resolve: (key: string) => string,
): readonly SandboxToolDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return SANDBOX_TOOLS;
  return SANDBOX_TOOLS.filter((tool) => {
    const haystack =
      `${tool.toolId} ${resolve(tool.nameKey)} ${resolve(tool.descriptionKey)}`.toLowerCase();
    return haystack.includes(q);
  });
}

export { MATERIAL_PRESETS, MECHANICS_CONFIG };
