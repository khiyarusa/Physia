import { FLUIDS_CONFIG } from '../config/fluids';
import { MECHANICS_CONFIG } from '../config/mechanics';
import { RQ_CONFIG, RQ_METALS, type RQMetal } from '../config/relativity-quantum';
import { SIM_CONFIG } from '../config/sim';
import {
  CYCLE_KINDS,
  GAS_SPECIES_IDS,
  MATERIAL_IDS,
  THERMO_CONFIG,
  type CycleKind,
  type GasSpeciesId,
  type MaterialId,
} from '../config/thermo';
import {
  clampParam,
  defaultComponentParams,
  normalizedParams,
  terminalNamesFor,
} from './electricity/components';
import { validateSceneDocument } from './validation';
import type {
  BodyType,
  ConstraintIR,
  EntityIR,
  EnvironmentIR,
  FieldSourceIR,
  MaterialRef,
  SceneDocument,
  ValidationIssue,
  Vec3,
} from './ir';

const ELECTRICITY_DEFAULTS: Record<string, unknown> = {
  battery: 1,
  acSource: 1,
  resistor: 1,
  capacitor: 1,
  inductor: 1,
  switch: 1,
  led: 1,
  lamp: 1,
  fuse: 1,
  motor: 1,
  generator: 1,
  ground: 1,
  voltmeter: 1,
  ammeter: 1,
};

export type SimCommand =
  | { readonly type: 'addEntity'; readonly entity: EntityIR }
  | { readonly type: 'removeEntity'; readonly id: string }
  | {
      readonly type: 'setParam';
      readonly entityId: string;
      readonly key: string;
      readonly value: number;
    }
  | {
      readonly type: 'moveEntity';
      readonly id: string;
      readonly position?: readonly [number, number, number];
      readonly velocity?: readonly [number, number, number];
    }
  | {
      readonly type: 'rotateEntity';
      readonly id: string;
      readonly orientation: readonly [number, number, number, number];
      readonly angularVelocity?: readonly [number, number, number];
    }
  | {
      readonly type: 'setEnvironment';
      readonly patch: Partial<EnvironmentIR>;
    }
  | {
      readonly type: 'impulse';
      readonly entityId: string;
      readonly impulse: Vec3;
      readonly point?: Vec3;
    }
  | {
      readonly type: 'grab';
      readonly entityId: string;
      readonly target: Vec3 | null;
      readonly vertical?: boolean;
    }
  | {
      readonly type: 'frozen';
      readonly entityId: string;
      readonly frozen: boolean;
    }
  | {
      readonly type: 'explode';
      readonly origin: Vec3;
      readonly radius: number;
      readonly impulseMax: number;
    }
  | {
      readonly type: 'fluidTool';
      readonly targetId: string;
      readonly enabled?: boolean;
      readonly ratePerSec?: number;
    }
  | {
      readonly type: 'fluidModel';
      readonly patch: {
        readonly alpha?: number;
        readonly viscosityModel?: 'morris' | 'artificial';
        readonly viscosity?: number;
        readonly surfaceTension?: number;
      };
    }
  | {
      readonly type: 'fluidPulse';
      readonly x: number;
      readonly y: number;
      readonly amplitude: number;
      readonly radiusM: number;
    }
  | {
      readonly type: 'wavePulse';
      readonly xM: number;
      readonly yM: number;
      readonly amplitude: number;
      readonly radiusM?: number;
    }
  | {
      readonly type: 'waveSource';
      readonly sourceId: string;
      readonly enabled?: boolean;
      readonly frequencyHz?: number;
      readonly amplitude?: number;
      readonly phaseRad?: number;
      readonly xM?: number;
      readonly yM?: number;
    }
  | {
      readonly type: 'waveOptics';
      readonly componentId: string;
      readonly xM?: number;
      readonly yM?: number;
      readonly angleDeg?: number;
      readonly focalM?: number;
      readonly apertureM?: number;
      readonly enabled?: boolean;
      readonly wavelengthNm?: number;
    }
  | {
      readonly type: 'waveSetting';
      readonly key: string;
      readonly value: number | boolean | string;
    }
  | {
      readonly type: 'circuitParam';
      readonly componentId: string;
      readonly key: string;
      readonly value: number;
    }
  | {
      readonly type: 'circuitSwitch';
      readonly componentId: string;
      readonly closed: boolean;
    }
  | {
      readonly type: 'circuitResetFuse';
      readonly componentId: string;
    }
  | {
      readonly type: 'circuitAddComponent';
      readonly component: {
        readonly id: string;
        readonly kind: string;
        readonly params?: Record<string, number>;
        readonly position: Vec3;
        readonly rotationY?: number;
      };
    }
  | {
      readonly type: 'circuitRemoveComponent';
      readonly componentId: string;
    }
  | {
      readonly type: 'circuitMoveComponent';
      readonly componentId: string;
      readonly position: Vec3;
      readonly rotationY?: number;
    }
  | {
      readonly type: 'circuitAddWire';
      readonly wire: {
        readonly id: string;
        readonly from: string;
        readonly to: string;
        readonly waypoints?: Vec3[];
      };
    }
  | {
      readonly type: 'circuitRemoveWire';
      readonly wireId: string;
    }
  | {
      readonly type: 'electricSetting';
      readonly key: string;
      readonly value: number | boolean | string;
    }
  | {
      readonly type: 'fieldSourceParam';
      readonly sourceId: string;
      readonly key: string;
      readonly value: number;
    }
  | {
      readonly type: 'thermoSetting';
      readonly key: string;
      readonly value: number | boolean | string;
    }
  | {
      readonly type: 'rqSetting';
      readonly key: string;
      readonly value: number | boolean | string;
    }
  | {
      readonly type: 'fluidDrop';
      readonly id: string;
      readonly name: string;
      readonly x: number;
      readonly y: number;
      readonly widthM: number;
      readonly heightM: number;
      readonly densityKgM3: number;
      readonly color: string;
      readonly shape?: 'box' | 'sphere';
    }
  | { readonly type: 'addConstraint'; readonly constraint: ConstraintIR }
  | { readonly type: 'removeConstraint'; readonly id: string }
  | {
      readonly type: 'setMaterial';
      readonly entityId: string;
      readonly material: MaterialRef;
      readonly appearance?: { readonly color?: string; readonly materialId?: string };
    }
  | {
      readonly type: 'setAppearance';
      readonly entityId: string;
      readonly color?: string;
      readonly materialId?: string;
    }
  | {
      readonly type: 'resizeEntity';
      readonly id: string;
      readonly size: Vec3;
    }
  | {
      readonly type: 'setBodyOptions';
      readonly entityId: string;
      readonly ccd?: boolean | 'auto';
      readonly bodyType?: BodyType;
      readonly linearDamping?: number;
      readonly angularDamping?: number;
    };

export interface CommandOutcome {
  readonly ok: boolean;
  readonly doc: SceneDocument | null;
  readonly error: ValidationIssue | null;
}

function cloneEntity(entity: EntityIR): EntityIR {
  return {
    ...entity,
    position: [...entity.position] as [number, number, number],
    velocity: [...entity.velocity] as [number, number, number],
    params: { ...entity.params },
    appearance: {
      ...entity.appearance,
      size: [...entity.appearance.size] as [number, number, number],
    },
    ...(entity.orientation
      ? {
          orientation: [...entity.orientation] as [number, number, number, number],
        }
      : {}),
    ...(entity.angularVelocity
      ? { angularVelocity: [...entity.angularVelocity] as [number, number, number] }
      : {}),
    ...(entity.material && typeof entity.material !== 'string'
      ? { material: { ...entity.material } }
      : {}),
    ...(entity.colliders
      ? {
          colliders: entity.colliders.map((collider) => ({
            ...collider,
            size: [...collider.size] as [number, number, number],
            ...(collider.offset
              ? { offset: [...collider.offset] as [number, number, number] }
              : {}),
            ...(collider.rotation
              ? {
                  rotation: [...collider.rotation] as [number, number, number, number],
                }
              : {}),
            ...(collider.points ? { points: [...collider.points] } : {}),
          })),
        }
      : {}),
    ...(entity.convexPoints ? { convexPoints: [...entity.convexPoints] } : {}),
  };
}

function cloneConstraint(constraint: ConstraintIR): ConstraintIR {
  return {
    ...constraint,
    params: { ...constraint.params },
    ...(constraint.anchorA ? { anchorA: [...constraint.anchorA] as [number, number, number] } : {}),
    ...(constraint.anchorB ? { anchorB: [...constraint.anchorB] as [number, number, number] } : {}),
    ...(constraint.axis ? { axis: [...constraint.axis] as [number, number, number] } : {}),
    ...(constraint.limitsDeg ? { limitsDeg: [...constraint.limitsDeg] as [number, number] } : {}),
    ...(constraint.limits ? { limits: [...constraint.limits] as [number, number] } : {}),
    ...(constraint.motor ? { motor: { ...constraint.motor } } : {}),
  };
}

function cloneDoc(doc: SceneDocument): SceneDocument {
  return {
    ...doc,
    environment: {
      ...doc.environment,
      gravity: [...doc.environment.gravity] as [number, number, number],
    },
    entities: doc.entities.map(cloneEntity),
    constraints: doc.constraints.map(cloneConstraint),
    probes: doc.probes.map((p) => ({ ...p, quantities: [...p.quantities] })),
    camera: {
      ...doc.camera,
      target: [...doc.camera.target] as [number, number, number],
    },
  };
}

function tryApply(doc: SceneDocument, command: SimCommand): CommandOutcome {
  const next = cloneDoc(doc);
  switch (command.type) {
    case 'addEntity': {
      if (next.entities.length >= MECHANICS_CONFIG.solver.maxBodies) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entities',
            code: 'too-many',
            messageKey: 'mech.error.maxBodies',
          },
        };
      }
      if (
        !Number.isFinite(
          command.entity.position[0] + command.entity.position[1] + command.entity.position[2],
        )
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entity.position',
            code: 'non-finite',
            messageKey: 'sim.error.invalidPosition',
          },
        };
      }
      next.entities.push(cloneEntity(command.entity));
      break;
    }
    case 'removeEntity': {
      next.entities = next.entities.filter((entity) => entity.id !== command.id);
      next.constraints = next.constraints.filter((c) => c.a !== command.id && c.b !== command.id);
      next.probes = next.probes.filter((p) => p.entityId !== command.id);
      break;
    }
    case 'setParam': {
      if (!Number.isFinite(command.value)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: `params.${command.key}`,
            code: 'non-finite',
            messageKey: 'sim.error.nonFiniteParam',
          },
        };
      }
      const entity = next.entities.find((item) => item.id === command.entityId);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entityId',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      entity.params = { ...entity.params, [command.key]: command.value };
      break;
    }
    case 'moveEntity': {
      const entity = next.entities.find((item) => item.id === command.id);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: { path: 'id', code: 'missing-entity', messageKey: 'sim.error.missingEntity' },
        };
      }
      if (command.position) {
        entity.position = [...command.position] as [number, number, number];
      }
      if (command.velocity) {
        entity.velocity = [...command.velocity] as [number, number, number];
      }
      break;
    }
    case 'setEnvironment': {
      next.environment = { ...next.environment, ...command.patch };
      break;
    }
    case 'rotateEntity': {
      const entity = next.entities.find((item) => item.id === command.id);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: { path: 'id', code: 'missing-entity', messageKey: 'sim.error.missingEntity' },
        };
      }
      entity.orientation = [...command.orientation] as [number, number, number, number];
      if (command.angularVelocity) {
        entity.angularVelocity = [...command.angularVelocity] as [number, number, number];
      }
      break;
    }
    case 'impulse':
    case 'grab':
    case 'frozen':
    case 'explode': {
      if (command.type === 'explode') {
        if (
          !Number.isFinite(command.radius) ||
          command.radius <= 0 ||
          !Number.isFinite(command.impulseMax) ||
          command.impulseMax <= 0 ||
          command.origin.some((value) => !Number.isFinite(value))
        ) {
          return {
            ok: false,
            doc: null,
            error: {
              path: 'explode',
              code: 'invalid-value',
              messageKey: 'mech.error.invalidExplosion',
            },
          };
        }
        // Emitted into next only when values are valid; physics effect is transient in the solver.
        // Validate on the cloned doc so schema errors still surface.
        break;
      }
      const entityId = command.type === 'impulse' ? command.entityId : command.entityId;
      const exists = next.entities.some((item) => item.id === entityId);
      if (!exists) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entityId',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      break;
    }
    case 'fluidTool': {
      if (
        command.ratePerSec !== undefined &&
        (!Number.isFinite(command.ratePerSec) || command.ratePerSec < 0)
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'ratePerSec',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      break;
    }
    case 'fluidModel': {
      const env = next.fluid;
      if (!env) {
        return {
          ok: false,
          doc: null,
          error: { path: 'fluidModel', code: 'missing', messageKey: 'sim.error.commandFailed' },
        };
      }
      const p = command.patch;
      const ranges = FLUIDS_CONFIG.sph.modelRanges;
      const bad =
        (p.alpha !== undefined &&
          (!Number.isFinite(p.alpha) || p.alpha < ranges.alphaMin || p.alpha > ranges.alphaMax)) ||
        (p.viscosity !== undefined &&
          (!Number.isFinite(p.viscosity) ||
            p.viscosity < ranges.viscosityMin ||
            p.viscosity > ranges.viscosityMax)) ||
        (p.surfaceTension !== undefined &&
          (!Number.isFinite(p.surfaceTension) ||
            p.surfaceTension < ranges.surfaceTensionMin ||
            p.surfaceTension > ranges.surfaceTensionMax)) ||
        (p.viscosityModel !== undefined &&
          p.viscosityModel !== 'morris' &&
          p.viscosityModel !== 'artificial');
      if (bad) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'fluidModel',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      next.fluid = {
        ...env,
        ...(p.viscosityModel !== undefined ? { viscosityModel: p.viscosityModel } : {}),
        ...(p.viscosity !== undefined ? { viscosity: p.viscosity } : {}),
        ...(env.tank
          ? {
              tank: {
                ...env.tank,
                ...(p.alpha !== undefined ? { alpha: p.alpha } : {}),
                ...(p.surfaceTension !== undefined ? { surfaceTension: p.surfaceTension } : {}),
              },
            }
          : {}),
      };
      break;
    }
    case 'fluidPulse': {
      if (
        ![command.x, command.y, command.amplitude, command.radiusM].every(Number.isFinite) ||
        command.radiusM <= 0
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'fluidPulse',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      break;
    }
    case 'circuitParam': {
      const env = next.electricity;
      const circuit = env?.circuit;
      if (!env || !circuit) {
        return {
          ok: false,
          doc: null,
          error: { path: 'circuitParam', code: 'missing', messageKey: 'sim.error.commandFailed' },
        };
      }
      const comp = circuit.components.find((c) => c.id === command.componentId);
      if (!comp || !Number.isFinite(command.value)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitParam',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const value =
        command.key === 'color'
          ? Math.max(0, Math.min(2, Math.round(command.value)))
          : clampParam(comp.kind, command.key, command.value);
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          components: circuit.components.map((c) =>
            c.id === command.componentId
              ? { ...c, params: { ...c.params, [command.key]: value } }
              : c,
          ),
        },
      };
      break;
    }
    case 'circuitSwitch': {
      const env = next.electricity;
      const circuit = env?.circuit;
      const comp = circuit?.components.find((c) => c.id === command.componentId);
      if (!env || !circuit || !comp || comp.kind !== 'switch') {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitSwitch',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          components: circuit.components.map((c) =>
            c.id === command.componentId
              ? { ...c, params: { ...c.params, closed: command.closed ? 1 : 0 } }
              : c,
          ),
        },
      };
      break;
    }
    case 'circuitResetFuse': {
      break;
    }
    case 'circuitAddComponent': {
      const env = next.electricity;
      const circuit = env?.circuit ?? { components: [], wires: [] };
      if (!env) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitAddComponent',
            code: 'missing',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const { component } = command;
      if (
        circuit.components.length >= 200 ||
        !component.id ||
        circuit.components.some((c) => c.id === component.id) ||
        !Object.prototype.hasOwnProperty.call(ELECTRICITY_DEFAULTS, component.kind) ||
        !Number.isFinite(component.position[0] + component.position[1] + component.position[2])
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitAddComponent',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      if (component.params && Object.values(component.params).some((v) => !Number.isFinite(v))) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitAddComponent',
            code: 'non-finite',
            messageKey: 'sim.error.nonFiniteParam',
          },
        };
      }
      const params = normalizedParams(
        component.kind,
        component.params ?? defaultComponentParams(component.kind),
      );
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          components: [
            ...circuit.components,
            {
              id: component.id,
              kind: component.kind,
              params,
              position: [...component.position] as Vec3,
              rotationY: component.rotationY ?? 0,
            },
          ],
        },
      };
      break;
    }
    case 'circuitRemoveComponent': {
      const env = next.electricity;
      const circuit = env?.circuit;
      if (!env || !circuit || !circuit.components.some((c) => c.id === command.componentId)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitRemoveComponent',
            code: 'missing',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const removed = new Set(
        circuit.components
          .filter((c) => c.id === command.componentId)
          .flatMap((c) => terminalNamesFor(c.kind).map((t) => `${c.id}:${t}`)),
      );
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          components: circuit.components.filter((c) => c.id !== command.componentId),
          wires: circuit.wires.filter((w) => !removed.has(w.from) && !removed.has(w.to)),
        },
      };
      break;
    }
    case 'circuitMoveComponent': {
      const env = next.electricity;
      const circuit = env?.circuit;
      if (
        !env ||
        !circuit ||
        !circuit.components.some((c) => c.id === command.componentId) ||
        !Number.isFinite(command.position[0] + command.position[1] + command.position[2]) ||
        (command.rotationY !== undefined && !Number.isFinite(command.rotationY))
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitMoveComponent',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          components: circuit.components.map((c) =>
            c.id === command.componentId
              ? {
                  ...c,
                  position: [...command.position] as Vec3,
                  rotationY: command.rotationY ?? c.rotationY,
                }
              : c,
          ),
        },
      };
      break;
    }
    case 'circuitAddWire': {
      const env = next.electricity;
      const circuit = env?.circuit;
      if (!env || !circuit) {
        return {
          ok: false,
          doc: null,
          error: { path: 'circuitAddWire', code: 'missing', messageKey: 'sim.error.commandFailed' },
        };
      }
      const endValid = (end: string): boolean => {
        const [cid, term] = end.split(':');
        const comp = circuit.components.find((c) => c.id === cid);
        if (!comp || !term) return false;
        return terminalNamesFor(comp.kind).includes(term);
      };
      if (
        !command.wire.id ||
        circuit.wires.some((w) => w.id === command.wire.id) ||
        command.wire.from === command.wire.to ||
        !endValid(command.wire.from) ||
        !endValid(command.wire.to) ||
        circuit.wires.length >= 400
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitAddWire',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          wires: [
            ...circuit.wires,
            {
              id: command.wire.id,
              from: command.wire.from,
              to: command.wire.to,
              waypoints: (command.wire.waypoints ?? []).map((p) => [...p] as Vec3),
            },
          ],
        },
      };
      break;
    }
    case 'circuitRemoveWire': {
      const env = next.electricity;
      const circuit = env?.circuit;
      if (!env || !circuit || !circuit.wires.some((w) => w.id === command.wireId)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'circuitRemoveWire',
            code: 'missing',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      next.electricity = {
        ...env,
        circuit: {
          ...circuit,
          wires: circuit.wires.filter((w) => w.id !== command.wireId),
        },
      };
      break;
    }
    case 'fieldSourceParam': {
      if (!Number.isFinite(command.value)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'fieldSourceParam',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const env = next.electricity;
      if (!env) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'fieldSourceParam',
            code: 'missing',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const updateSources = (sources: readonly FieldSourceIR[] | undefined) =>
        sources?.map((src) =>
          src.id === command.sourceId
            ? { ...src, params: { ...src.params, [command.key]: command.value } }
            : src,
        );
      if (env.fields) {
        next.electricity = {
          ...env,
          fields: {
            ...env.fields,
            sources: updateSources(env.fields.sources) ?? env.fields.sources,
          },
        };
      } else if (env.magnet?.sources) {
        next.electricity = {
          ...env,
          magnet: { ...env.magnet, sources: updateSources(env.magnet.sources) ?? [] },
        };
      } else {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'fieldSourceParam',
            code: 'missing',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      break;
    }
    case 'electricSetting': {
      const env = next.electricity;
      if (!env) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'electricSetting',
            code: 'missing',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const num = typeof command.value === 'number' && Number.isFinite(command.value);
      const key = command.key;
      if (key === 'wireResistance' && env.circuit) {
        next.electricity = {
          ...env,
          circuit: {
            ...env.circuit,
            wireResistance: command.value === true || command.value === 1,
          },
        };
      } else if (env.fields && (key === 'fieldProbeX' || key === 'fieldProbeY')) {
        const probe = env.fields.probe ?? { xM: 0.04, yM: 0.03 };
        next.electricity = {
          ...env,
          fields: {
            ...env.fields,
            probe: {
              xM: key === 'fieldProbeX' && num ? (command.value as number) : probe.xM,
              yM: key === 'fieldProbeY' && num ? (command.value as number) : probe.yM,
            },
          },
        };
      } else if (env.fields && key === 'fieldTestCharge' && num) {
        next.electricity = {
          ...env,
          fields: { ...env.fields, testChargeC: command.value as number },
        };
      } else if (env.fields && key === 'fieldShowEquipotentials') {
        next.electricity = {
          ...env,
          fields: { ...env.fields, showEquipotentials: command.value === true },
        };
      } else if (env.fields && key === 'fieldShowLines') {
        next.electricity = { ...env, fields: { ...env.fields, showLines: command.value === true } };
      } else if (env.fields && key === 'fieldShowVectors') {
        next.electricity = {
          ...env,
          fields: { ...env.fields, showVectors: command.value === true },
        };
      } else if (env.magnet && key.startsWith('lorentz')) {
        const l = env.magnet.lorentz ?? {
          particle: 'proton' as const,
          speedMps: 1e6,
          magneticField: [0, 0, 0.1] as [number, number, number],
          electricField: [0, 0, 0] as [number, number, number],
        };
        let updated = { ...l };
        if (
          key === 'lorentzParticle' &&
          (command.value === 'proton' || command.value === 'electron')
        ) {
          updated = { ...updated, particle: command.value };
        } else if (
          key === 'lorentzPreset' &&
          (command.value === 'cyclotron' ||
            command.value === 'selector' ||
            command.value === 'helix')
        ) {
          const preset = command.value;
          updated = {
            particle: updated.particle,
            speedMps: updated.speedMps,
            ...(preset === 'helix' ? { angleDeg: 30 } : { angleDeg: 0 }),
            ...(preset === 'selector'
              ? {
                  magneticField: [0, 0, 0.01] as [number, number, number],
                  electricField: [0, 10000, 0] as [number, number, number],
                }
              : {}),
            ...(preset === 'helix'
              ? {
                  magneticField: [0.1, 0, 0] as [number, number, number],
                  electricField: [0, 0, 0] as [number, number, number],
                }
              : {}),
            ...(preset === 'cyclotron'
              ? {
                  magneticField: [0, 0, 0.1] as [number, number, number],
                  electricField: [0, 0, 0] as [number, number, number],
                }
              : {}),
            preset,
          };
        } else if (key === 'lorentzSpeed' && num) {
          updated = { ...updated, speedMps: Math.max(1, command.value as number) };
        } else if (key === 'lorentzAngle' && num) {
          updated = { ...updated, angleDeg: Math.max(5, Math.min(85, command.value as number)) };
        } else if (key === 'lorentzMagneticZ' && num) {
          updated = { ...updated, magneticField: [0, 0, command.value as number] };
        } else if (key === 'lorentzMagneticX' && num) {
          updated = { ...updated, magneticField: [command.value as number, 0, 0] };
        } else if (key === 'lorentzElectricY' && num) {
          updated = { ...updated, electricField: [0, command.value as number, 0] };
        } else if (key === 'lorentzMagneticMag' && num) {
          const mf = updated.magneticField ?? [0, 0, 0.1];
          const mag = Math.hypot(mf[0], mf[1], mf[2]) || 1;
          const target = Math.max(0, command.value as number);
          updated = {
            ...updated,
            magneticField: [(mf[0] / mag) * target, (mf[1] / mag) * target, (mf[2] / mag) * target],
          };
        } else if (key === 'lorentzElectricMag' && num) {
          updated = { ...updated, electricField: [0, Math.max(0, command.value as number), 0] };
        } else {
          return {
            ok: false,
            doc: null,
            error: {
              path: 'electricSetting',
              code: 'invalid-value',
              messageKey: 'sim.error.commandFailed',
            },
          };
        }
        next.electricity = { ...env, magnet: { ...env.magnet, lorentz: updated } };
      } else if (env.magnet && key.startsWith('hall') && num) {
        const h = env.magnet.hall ?? {
          currentA: 1,
          magneticFieldT: 0.1,
          density: 8.5e28,
          thicknessM: 0.0001,
        };
        const updated = {
          ...h,
          ...(key === 'hallCurrent' ? { currentA: Math.max(0, command.value as number) } : {}),
          ...(key === 'hallB' ? { magneticFieldT: command.value as number } : {}),
          ...(key === 'hallDensity' ? { density: Math.max(1e20, command.value as number) } : {}),
          ...(key === 'hallThickness'
            ? { thicknessM: Math.max(1e-6, command.value as number) }
            : {}),
        };
        next.electricity = { ...env, magnet: { ...env.magnet, hall: updated } };
      } else if (env.induction) {
        const ind = env.induction;
        let updated = { ...ind };
        if (key === 'inductionReset') {
          // handled by solver
        } else if (key === 'inductionSpeed' && num) {
          updated = { ...updated, speedMps: Math.max(0, command.value as number) };
        } else if (key === 'inductionTurns' && num) {
          updated = { ...updated, turns: Math.max(1, Math.round(command.value as number)) };
        } else if (key === 'inductionArea' && num) {
          updated = { ...updated, areaM2: Math.max(1e-5, command.value as number) };
        } else if (key === 'inductionLoad' && num) {
          updated = { ...updated, loadOhm: Math.max(0.01, command.value as number) };
        } else if (key === 'inductionOpen') {
          updated = { ...updated, circuitOpen: command.value === true };
        } else if (key === 'transformerPrimaryTurns' && num) {
          updated = { ...updated, primaryTurns: Math.max(1, Math.round(command.value as number)) };
        } else if (key === 'transformerSecondaryTurns' && num) {
          updated = {
            ...updated,
            secondaryTurns: Math.max(1, Math.round(command.value as number)),
          };
        } else if (key === 'transformerVoltage' && num) {
          updated = { ...updated, primaryVoltageV: Math.max(0, command.value as number) };
        } else if (key === 'transformerPrimaryR' && num) {
          updated = { ...updated, primaryResistanceOhm: Math.max(0.01, command.value as number) };
        } else if (key === 'transformerSecondaryR' && num) {
          updated = { ...updated, secondaryResistanceOhm: Math.max(0.01, command.value as number) };
        } else if (key === 'transformerCoreLoss' && num) {
          updated = { ...updated, coreLossW: Math.max(0, command.value as number) };
        } else if (key === 'transformerLossy') {
          updated = { ...updated, lossy: command.value === true };
        } else if (
          key === 'transformerSource' &&
          (command.value === 'ac' || command.value === 'dc')
        ) {
          updated = { ...updated, sourceType: command.value };
        } else {
          return {
            ok: false,
            doc: null,
            error: {
              path: 'electricSetting',
              code: 'invalid-value',
              messageKey: 'sim.error.commandFailed',
            },
          };
        }
        next.electricity = { ...env, induction: updated };
      } else if (env.machine && key.startsWith('machine') && (num || key === 'machineReset')) {
        const m = env.machine;
        const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
        let updated = { ...m };
        if (key === 'machineVoltage' && num)
          updated = { ...updated, voltageV: clampNum(command.value as number, -48, 48) };
        else if (key === 'machineDriveSpeed' && num)
          updated = { ...updated, driveSpeed: clampNum(command.value as number, -5000, 5000) };
        else if (key === 'machineLoadTorque' && num)
          updated = { ...updated, loadTorque: clampNum(command.value as number, -10, 10) };
        else if (key === 'machineLoadResistance' && num)
          updated = { ...updated, loadResistanceOhm: Math.max(0.01, command.value as number) };
        else if (key === 'machineKe' && num)
          updated = {
            ...updated,
            ke: clampNum(command.value as number, 0.001, 2),
            kt: clampNum(command.value as number, 0.001, 2),
          };
        else if (key === 'machineArmatureResistance' && num)
          updated = {
            ...updated,
            armatureResistance: clampNum(command.value as number, 0.05, 100),
          };
        else if (key === 'machineInertia' && num)
          updated = { ...updated, inertiaKgM2: clampNum(command.value as number, 1e-6, 1) };
        else if (key === 'machineReset') {
          // handled by solver
        } else {
          return {
            ok: false,
            doc: null,
            error: {
              path: 'electricSetting',
              code: 'invalid-value',
              messageKey: 'sim.error.commandFailed',
            },
          };
        }
        next.electricity = { ...env, machine: updated };
      } else {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'electricSetting',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      break;
    }
    case 'thermoSetting': {
      const env = next.thermo;
      if (!env) {
        return {
          ok: false,
          doc: null,
          error: { path: 'thermoSetting', code: 'missing', messageKey: 'sim.error.commandFailed' },
        };
      }
      const key = command.key;
      const val = command.value;
      const num = typeof val === 'number' && Number.isFinite(val);
      const bad = (): CommandOutcome => ({
        ok: false,
        doc: null,
        error: {
          path: 'thermoSetting',
          code: 'invalid-value',
          messageKey: 'sim.error.commandFailed',
        },
      });
      if (env.mode === 'gas') {
        const g = env.gas ?? {};
        let nextGas = { ...g };
        if (key === 'gasSpecies' && typeof val === 'string') {
          if (!GAS_SPECIES_IDS.includes(val as GasSpeciesId)) return bad();
          nextGas = { ...nextGas, species: val };
        } else if (key === 'gasParticles' && num) {
          nextGas = {
            ...nextGas,
            particleCount: Math.max(
              THERMO_CONFIG.gas.minParticles,
              Math.min(THERMO_CONFIG.gas.maxParticles, Math.round(val as number)),
            ),
          };
        } else if (key === 'gasTemperature' && num) {
          const t = Math.max(
            THERMO_CONFIG.gas.minTemperatureK,
            Math.min(THERMO_CONFIG.gas.maxTemperatureK, val as number),
          );
          nextGas = { ...nextGas, temperatureK: t, targetTemperatureK: t };
        } else if (key === 'gasTargetTemperature' && num) {
          nextGas = {
            ...nextGas,
            targetTemperatureK: Math.max(
              THERMO_CONFIG.gas.minTemperatureK,
              Math.min(THERMO_CONFIG.gas.maxTemperatureK, val as number),
            ),
          };
        } else if (key === 'gasMoles' && num) {
          nextGas = {
            ...nextGas,
            moles: Math.max(
              THERMO_CONFIG.gas.minMoles,
              Math.min(THERMO_CONFIG.gas.maxMoles, val as number),
            ),
          };
        } else if (key === 'gasVolume' && num) {
          nextGas = {
            ...nextGas,
            volumeM3: Math.max(1e-4, Math.min(0.5, val as number)),
          };
        } else if (key === 'gasPistonSpeed' && num) {
          nextGas = {
            ...nextGas,
            pistonSpeedMps: Math.max(
              -THERMO_CONFIG.gas.maxPistonSpeedMps,
              Math.min(THERMO_CONFIG.gas.maxPistonSpeedMps, val as number),
            ),
          };
        } else if (key === 'gasPistonMode' && typeof val === 'string') {
          if (!['locked', 'free', 'driven'].includes(val)) return bad();
          nextGas = { ...nextGas, pistonMode: val as 'locked' | 'free' | 'driven' };
        } else if (key === 'gasWallMode' && typeof val === 'string') {
          if (!['adiabatic', 'isothermal', 'heated'].includes(val)) return bad();
          nextGas = { ...nextGas, wallMode: val as 'adiabatic' | 'isothermal' | 'heated' };
        } else if (key === 'gasCollisions') {
          nextGas = { ...nextGas, collisions: val === true };
        } else if (key === 'gasFreeExpansion') {
          // handled by solver transient
        } else if (key === 'gasReset') {
          // handled by solver
        } else {
          return bad();
        }
        next.thermo = { ...env, gas: nextGas };
      } else if (env.mode === 'cycles') {
        const c = env.cycle ?? { kind: 'carnot' as CycleKind };
        let nextCycle = { ...c };
        if (key === 'cycleKind' && typeof val === 'string') {
          if (!CYCLE_KINDS.includes(val as CycleKind)) return bad();
          nextCycle = { ...nextCycle, kind: val as CycleKind };
        } else if (key === 'cycleThK' && num) {
          const th = Math.max(20, Math.min(3000, val as number));
          const tc = Math.min(
            (nextCycle.tcK ?? THERMO_CONFIG.cycles.defaultTcK) || THERMO_CONFIG.cycles.defaultTcK,
            th - 1,
          );
          nextCycle = { ...nextCycle, thK: th, tcK: tc };
        } else if (key === 'cycleTcK' && num) {
          const th = nextCycle.thK ?? THERMO_CONFIG.cycles.defaultThK;
          nextCycle = { ...nextCycle, tcK: Math.max(10, Math.min(th - 1, val as number)) };
        } else if (key === 'cycleRatio' && num) {
          nextCycle = {
            ...nextCycle,
            compressionRatio: Math.max(1.2, Math.min(20, val as number)),
          };
        } else if (key === 'cycleCutoff' && num) {
          nextCycle = { ...nextCycle, cutoffRatio: Math.max(1.05, Math.min(6, val as number)) };
        } else if (key === 'cycleGamma' && num) {
          nextCycle = { ...nextCycle, gamma: Math.max(1.05, Math.min(1.8, val as number)) };
        } else if (key === 'cycleMoles' && num) {
          nextCycle = { ...nextCycle, moles: Math.max(0.05, Math.min(20, val as number)) };
        } else if (key === 'cycleHeatInput' && num) {
          nextCycle = { ...nextCycle, heatInputJ: Math.max(10, Math.min(1e6, val as number)) };
        } else if (key === 'cycleRegenerator' && num) {
          nextCycle = { ...nextCycle, regenerator: Math.max(0, Math.min(1, val as number)) };
        } else {
          return bad();
        }
        next.thermo = { ...env, cycle: nextCycle };
      } else if (env.mode === 'conduction') {
        const cd = env.conduction ?? {};
        let nextCd = { ...cd };
        if (key === 'conductionMaterial' && typeof val === 'string') {
          if (!MATERIAL_IDS.includes(val as MaterialId)) return bad();
          nextCd = { ...nextCd, material: val };
        } else if (key === 'conductionNodes' && num) {
          nextCd = {
            ...nextCd,
            nodes: Math.max(
              3,
              Math.min(THERMO_CONFIG.conduction.maxNodes, Math.round(val as number)),
            ),
          };
        } else if (key === 'conductionHotK' && num) {
          nextCd = { ...nextCd, hotK: Math.max(20, Math.min(2000, val as number)) };
        } else if (key === 'conductionColdK' && num) {
          nextCd = { ...nextCd, coldK: Math.max(10, Math.min(1990, val as number)) };
        } else if (key === 'conductionLength' && num) {
          nextCd = { ...nextCd, lengthM: Math.max(0.02, Math.min(5, val as number)) };
        } else if (key === 'conductionArea' && num) {
          nextCd = { ...nextCd, areaM2: Math.max(1e-6, Math.min(1, val as number)) };
        } else if (key === 'conductionReset') {
          // handled by solver
        } else {
          return bad();
        }
        next.thermo = { ...env, conduction: nextCd };
      } else if (env.mode === 'radiation') {
        const r = env.radiation ?? {};
        let nextR = { ...r };
        if (key === 'radiationMode' && typeof val === 'string') {
          if (!['stefan', 'cooling'].includes(val)) return bad();
          nextR = { ...nextR, mode: val as 'stefan' | 'cooling' };
        } else if (key === 'radiationEmissivity' && num) {
          nextR = { ...nextR, emissivity: Math.max(0, Math.min(1, val as number)) };
        } else if (key === 'radiationArea' && num) {
          nextR = { ...nextR, areaM2: Math.max(1e-4, Math.min(10, val as number)) };
        } else if (key === 'radiationTempK' && num) {
          nextR = { ...nextR, tempK: Math.max(1, Math.min(2000, val as number)) };
        } else if (key === 'radiationEnvK' && num) {
          nextR = { ...nextR, envK: Math.max(1, Math.min(2000, val as number)) };
        } else if (key === 'radiationCoolingK' && num) {
          nextR = { ...nextR, coolingK: Math.max(0.0001, Math.min(1, val as number)) };
        } else {
          return bad();
        }
        next.thermo = { ...env, radiation: nextR };
      } else if (env.mode === 'phase') {
        const ph = env.phase ?? {};
        let nextPh = { ...ph };
        if (key === 'phaseMassKg' && num) {
          nextPh = { ...nextPh, massKg: Math.max(0.01, Math.min(10, val as number)) };
        } else if (key === 'phasePowerW' && num) {
          nextPh = { ...nextPh, heaterPowerW: Math.max(1000, Math.min(2e6, val as number)) };
        } else if (key === 'phaseEnergyJ' && num) {
          nextPh = { ...nextPh, energyJ: Math.max(0, val as number) };
        } else if (key === 'phaseReset') {
          // handled by solver
        } else {
          return bad();
        }
        next.thermo = { ...env, phase: nextPh };
      } else {
        return bad();
      }
      break;
    }
    case 'rqSetting': {
      const key = command.key;
      const val = command.value;
      const num = typeof val === 'number' && Number.isFinite(val);
      const bad = (): CommandOutcome => ({
        ok: false,
        doc: null,
        error: {
          path: 'rqSetting',
          code: 'invalid-value',
          messageKey: 'sim.error.commandFailed',
        },
      });
      if (next.relativity) {
        const rel = { ...next.relativity };
        let nextRel = rel;
        if (key === 'relBeta' && num) {
          const b = Math.max(
            -RQ_CONFIG.relativity.maxBeta,
            Math.min(RQ_CONFIG.relativity.maxBeta, val as number),
          );
          nextRel = { ...nextRel, beta: b };
        } else if (key === 'relProbeBeta' && num) {
          const b = Math.max(
            -RQ_CONFIG.relativity.maxBeta,
            Math.min(RQ_CONFIG.relativity.maxBeta, val as number),
          );
          nextRel = { ...nextRel, probeBeta: b };
        } else if (key === 'relDistanceLy' && num) {
          nextRel = { ...nextRel, distanceLy: Math.max(0.1, Math.min(40, val as number)) };
        } else if (key === 'relApproach') {
          nextRel = { ...nextRel, approach: val === true };
        } else if (key === 'relMassKg' && num) {
          nextRel = { ...nextRel, massKg: Math.max(1e-31, Math.min(1000, val as number)) };
        } else if (key === 'relSmoothTurn') {
          nextRel = { ...nextRel, smoothTurnaround: val === true };
        } else if (key === 'relPhase' && num) {
          nextRel = { ...nextRel, phase: Math.max(0, Math.min(1, val as number)) };
        } else if (key === 'relPhaseAuto') {
          const { phase: _phase, ...rest } = nextRel;
          void _phase;
          nextRel = rest;
        } else {
          return bad();
        }
        next.relativity = nextRel;
        break;
      }
      if (next.quantum) {
        const q = { ...next.quantum };
        if (key.startsWith('slit')) {
          const sl = { ...(q.slit ?? {}) };
          if (key === 'slitLambdaNm' && num)
            sl.lambdaNm = Math.max(300, Math.min(800, val as number));
          else if (key === 'slitDmm' && num) sl.dMm = Math.max(0.0002, Math.min(2, val as number));
          else if (key === 'slitLm' && num) sl.Lm = Math.max(0.2, Math.min(4, val as number));
          else if (key === 'slitWidthUm' && num)
            sl.slitWidthUm = Math.max(2, Math.min(300, val as number));
          else if (key === 'slitDetector') sl.detector = val === true;
          else if (key === 'slitVisibility' && num)
            sl.visibility = Math.max(0, Math.min(1, val as number));
          else if (key === 'slitSpeedHz' && num)
            sl.speedHz = Math.max(1, Math.min(2000, val as number));
          else if (key === 'slitSeed' && num) sl.seed = Math.round(val as number);
          else if (key === 'slitReset' || key === 'slitClear') {
            // handled by solver
          } else return bad();
          next.quantum = { ...q, slit: sl };
        } else if (key.startsWith('box')) {
          const b = { ...(q.box ?? {}) };
          if (key === 'boxLengthNm' && num) b.lengthNm = Math.max(0.3, Math.min(5, val as number));
          else if (key === 'boxN' && num) b.n = Math.max(1, Math.min(8, Math.round(val as number)));
          else if (key === 'boxSuperpose') b.superpose = val === true;
          else if (key === 'boxPhase' && num)
            b.phase = Math.max(0, Math.min(Math.PI * 2, val as number));
          else return bad();
          next.quantum = { ...q, box: b };
        } else if (key.startsWith('tunnel')) {
          const t = { ...(q.tunneling ?? {}) };
          if (key === 'tunnelEnergyEv' && num)
            t.energyEv = Math.max(0.1, Math.min(4, val as number));
          else if (key === 'tunnelBarrierEv' && num)
            t.barrierEv = Math.max(0.5, Math.min(6, val as number));
          else if (key === 'tunnelWidthNm' && num)
            t.widthNm = Math.max(0.05, Math.min(2, val as number));
          else return bad();
          next.quantum = { ...q, tunneling: t };
        } else if (key.startsWith('orbital')) {
          const o = { ...(q.orbital ?? {}) };
          if (key === 'orbitalState' && typeof val === 'string') {
            const [nS, lS, mS] = val.split(':');
            const n = Number(nS);
            const l = Number(lS);
            const m = Number(mS);
            if (
              ![n, l, m].every(Number.isInteger) ||
              n < 1 ||
              n > 3 ||
              l < 0 ||
              l >= n ||
              Math.abs(m) > l
            )
              return bad();
            next.quantum = { ...q, orbital: { ...o, n, l, m } };
            break;
          } else if (key === 'orbitalSeed' && num) o.seed = Math.round(val as number);
          else return bad();
          next.quantum = { ...q, orbital: o };
        } else if (key.startsWith('photo')) {
          const ph = { ...(q.photoelectric ?? {}) };
          if (key === 'photoMetal' && typeof val === 'string') {
            if (!RQ_METALS.includes(val as RQMetal)) return bad();
            ph.metal = val as RQMetal;
          } else if (key === 'photoLambdaNm' && num)
            ph.lambdaNm = Math.max(150, Math.min(700, val as number));
          else if (key === 'photoIntensity' && num)
            ph.intensity = Math.max(0, Math.min(1, val as number));
          else return bad();
          next.quantum = { ...q, photoelectric: ph };
        } else if (key === 'uncSigmaXPm' && num) {
          const u = { ...(q.uncertainty ?? {}) };
          u.sigmaXPm = Math.max(20, Math.min(2000, val as number));
          next.quantum = { ...q, uncertainty: u };
        } else if (key.startsWith('balmer')) {
          const b = { ...(q.balmer ?? {}) };
          if (key === 'balmerUpper' && num)
            b.nUpper = Math.max(3, Math.min(12, Math.round(val as number)));
          else if (key === 'balmerLower' && num)
            b.nLower = Math.max(1, Math.min(2, Math.round(val as number)));
          else return bad();
          next.quantum = { ...q, balmer: b };
        } else {
          return bad();
        }
        break;
      }
      return bad();
    }
    case 'fluidDrop': {
      if (
        ![command.x, command.y, command.widthM, command.heightM, command.densityKgM3].every(
          Number.isFinite,
        ) ||
        command.widthM <= 0 ||
        command.heightM <= 0 ||
        command.densityKgM3 <= 0
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'fluidDrop',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      break;
    }
    case 'wavePulse': {
      if (
        ![command.xM, command.yM, command.amplitude].every(Number.isFinite) ||
        (command.radiusM !== undefined &&
          (!Number.isFinite(command.radiusM) || command.radiusM <= 0))
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'wavePulse',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      break;
    }
    case 'waveSource': {
      const wave = next.wave;
      const sources = wave?.tank?.sources;
      if (!wave || !sources) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'waveSource',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      const idx = sources.findIndex((src) => src.id === command.sourceId);
      if (idx < 0) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'waveSource',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      for (const field of ['frequencyHz', 'amplitude', 'phaseRad', 'xM', 'yM'] as const) {
        const v = command[field];
        if (v !== undefined && !Number.isFinite(v)) {
          return {
            ok: false,
            doc: null,
            error: {
              path: `waveSource.${field}`,
              code: 'non-finite',
              messageKey: 'sim.error.nonFiniteParam',
            },
          };
        }
      }
      const current = sources[idx]!;
      const updated = {
        ...current,
        ...(command.enabled !== undefined ? { enabled: command.enabled } : {}),
        ...(command.frequencyHz !== undefined ? { frequencyHz: command.frequencyHz } : {}),
        ...(command.amplitude !== undefined ? { amplitude: command.amplitude } : {}),
        ...(command.phaseRad !== undefined ? { phaseRad: command.phaseRad } : {}),
        ...(command.xM !== undefined ? { xM: command.xM } : {}),
        ...(command.yM !== undefined ? { yM: command.yM } : {}),
      };
      next.wave = {
        ...wave,
        tank: {
          ...wave.tank!,
          sources: sources.map((src, i) => (i === idx ? updated : src)),
        },
      };
      break;
    }
    case 'waveOptics': {
      const wave = next.wave;
      const components = wave?.optics?.components;
      if (!wave || !components) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'waveOptics',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      const idx = components.findIndex((c) => c.id === command.componentId);
      if (idx < 0) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'waveOptics',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      for (const field of [
        'xM',
        'yM',
        'angleDeg',
        'focalM',
        'apertureM',
        'wavelengthNm',
      ] as const) {
        const v = command[field];
        if (v !== undefined && !Number.isFinite(v)) {
          return {
            ok: false,
            doc: null,
            error: {
              path: `waveOptics.${field}`,
              code: 'non-finite',
              messageKey: 'sim.error.nonFiniteParam',
            },
          };
        }
      }
      const current = components[idx]!;
      const updated = {
        ...current,
        ...(command.xM !== undefined ? { xM: command.xM } : {}),
        ...(command.yM !== undefined ? { yM: command.yM } : {}),
        ...(command.angleDeg !== undefined ? { angleDeg: command.angleDeg } : {}),
        ...(command.focalM !== undefined ? { focalM: command.focalM } : {}),
        ...(command.apertureM !== undefined ? { apertureM: command.apertureM } : {}),
        ...(command.enabled !== undefined ? { enabled: command.enabled } : {}),
        ...(command.wavelengthNm !== undefined ? { wavelengthNm: command.wavelengthNm } : {}),
      };
      next.wave = {
        ...wave,
        optics: {
          ...wave.optics!,
          components: components.map((c, i) => (i === idx ? updated : c)),
        },
      };
      break;
    }
    case 'waveSetting': {
      const wave = next.wave;
      if (!wave) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'waveSetting',
            code: 'invalid-value',
            messageKey: 'sim.error.commandFailed',
          },
        };
      }
      const numVal = typeof command.value === 'number' && Number.isFinite(command.value);
      switch (command.key) {
        case 'harmonic':
          if (!numVal || (command.value as number) < 1) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'harmonic',
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            string: {
              ...(wave.string ?? { lengthM: 1, tensionN: 100, densityKgM: 0.01 }),
              harmonic: Math.round(command.value as number),
            },
          };
          break;
        case 'pluck':
          break;
        case 'stringFrequency':
          if (!numVal || (command.value as number) <= 0) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'stringFrequency',
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            string: {
              ...(wave.string ?? { lengthM: 1, tensionN: 100, densityKgM: 0.01 }),
              driveFrequencyHz: command.value as number,
            },
          };
          break;
        case 'modeM':
        case 'modeN':
          if (!numVal || (command.value as number) < 1) {
            return {
              ok: false,
              doc: null,
              error: {
                path: command.key,
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            membrane: {
              ...(wave.membrane ?? { sizeM: 1, waveSpeedMps: 120, modeM: 1, modeN: 1 }),
              ...(command.key === 'modeM'
                ? { modeM: Math.round(command.value as number) }
                : { modeN: Math.round(command.value as number) }),
            },
          };
          break;
        case 'soundFrequency':
          if (!numVal || (command.value as number) <= 0) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'soundFrequency',
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'doppler', frequencyHz: 440 }),
              frequencyHz: command.value as number,
            },
          };
          break;
        case 'soundSecondFrequency':
          if (!numVal || (command.value as number) <= 0) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'soundSecondFrequency',
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'beats', frequencyHz: 440 }),
              secondFrequencyHz: command.value as number,
            },
          };
          break;
        case 'soundMode':
          if (!['doppler', 'beats', 'resonance'].includes(String(command.value))) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'soundMode',
                code: 'invalid-value',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'doppler', frequencyHz: 440 }),
              mode: command.value as 'doppler' | 'beats' | 'resonance',
            },
          };
          break;
        case 'waveSourceSpeed':
        case 'waveObserverSpeed':
          if (!numVal) {
            return {
              ok: false,
              doc: null,
              error: {
                path: command.key,
                code: 'non-finite',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'doppler', frequencyHz: 440 }),
              ...(command.key === 'waveSourceSpeed'
                ? { sourceSpeedMps: command.value as number }
                : { observerSpeedMps: command.value as number }),
            },
          };
          break;
        case 'damping':
          if (!numVal || (command.value as number) < 0 || (command.value as number) > 0.5) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'damping',
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            tank: {
              ...(wave.tank ?? { sizeM: 4, waveSpeedMps: 0.4 }),
              damping: command.value as number,
            },
          };
          break;
        case 'tubeLengthM':
        case 'temperatureC':
          if (!numVal) {
            return {
              ok: false,
              doc: null,
              error: {
                path: command.key,
                code: 'non-finite',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'resonance', frequencyHz: 440 }),
              ...(command.key === 'tubeLengthM'
                ? { tubeLengthM: command.value as number }
                : { temperatureC: command.value as number }),
            },
          };
          break;
        case 'soundWaveform':
          if (!['sine', 'square', 'sawtooth'].includes(String(command.value))) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'soundWaveform',
                code: 'invalid-value',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'doppler', frequencyHz: 440 }),
              waveform: command.value as 'sine' | 'square' | 'sawtooth',
            },
          };
          break;
        case 'autoMove':
          next.wave = {
            ...wave,
            sound: {
              ...(wave.sound ?? { mode: 'doppler', frequencyHz: 440 }),
              autoMove: Boolean(command.value),
            },
          };
          break;
        case 'fresnelSplit':
          next.wave = {
            ...wave,
            optics: {
              ...(wave.optics ?? { components: [] }),
              fresnelSplit: Boolean(command.value),
            },
          };
          break;
        case 'waveSpeed':
        case 'tankSize':
          if (!numVal || (command.value as number) <= 0) {
            return {
              ok: false,
              doc: null,
              error: {
                path: command.key,
                code: 'out-of-range',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            tank: {
              ...(wave.tank ?? { sizeM: 4, waveSpeedMps: 0.3 }),
              ...(command.key === 'waveSpeed' ? { waveSpeedMps: command.value as number } : {}),
              ...(command.key === 'tankSize' ? { sizeM: command.value as number } : {}),
            },
          };
          break;
        case 'gridSize':
          if (!numVal || ![64, 128, 160, 256, 512].includes(command.value as number)) {
            return {
              ok: false,
              doc: null,
              error: {
                path: 'gridSize',
                code: 'invalid-value',
                messageKey: 'sim.error.commandFailed',
              },
            };
          }
          next.wave = {
            ...wave,
            tank: {
              ...(wave.tank ?? { sizeM: 4, waveSpeedMps: 0.3 }),
              gridSize: command.value as number,
            },
          };
          break;
        default:
          return {
            ok: false,
            doc: null,
            error: {
              path: 'waveSetting',
              code: 'invalid-value',
              messageKey: 'sim.error.commandFailed',
            },
          };
      }
      break;
    }
    case 'addConstraint': {
      if (next.constraints.some((item) => item.id === command.constraint.id)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'constraint.id',
            code: 'duplicate-id',
            messageKey: 'sim.error.duplicateId',
          },
        };
      }
      if (
        !next.entities.some((item) => item.id === command.constraint.a) ||
        !next.entities.some((item) => item.id === command.constraint.b)
      ) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'constraint',
            code: 'missing-endpoint',
            messageKey: 'sim.error.constraintEndpoint',
          },
        };
      }
      next.constraints.push(cloneConstraint(command.constraint));
      break;
    }
    case 'removeConstraint': {
      next.constraints = next.constraints.filter((item) => item.id !== command.id);
      break;
    }
    case 'setMaterial': {
      const entity = next.entities.find((item) => item.id === command.entityId);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entityId',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      entity.material =
        typeof command.material === 'string' ? command.material : { ...command.material };
      if (command.appearance) {
        if (command.appearance.color) {
          entity.appearance.color = command.appearance.color;
        }
        if (command.appearance.materialId) {
          entity.appearance.materialId = command.appearance.materialId;
        }
      }
      break;
    }
    case 'setAppearance': {
      const entity = next.entities.find((item) => item.id === command.entityId);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entityId',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      if (command.color) {
        entity.appearance.color = command.color;
      }
      if (command.materialId) {
        entity.appearance.materialId = command.materialId;
      }
      break;
    }
    case 'setBodyOptions': {
      const entity = next.entities.find((item) => item.id === command.entityId);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'entityId',
            code: 'missing-entity',
            messageKey: 'sim.error.missingEntity',
          },
        };
      }
      if (command.ccd !== undefined) {
        entity.ccd = command.ccd;
      }
      if (command.bodyType !== undefined) {
        entity.bodyType = command.bodyType;
      }
      if (command.linearDamping !== undefined) {
        entity.linearDamping = command.linearDamping;
      }
      if (command.angularDamping !== undefined) {
        entity.angularDamping = command.angularDamping;
      }
      break;
    }
    case 'resizeEntity': {
      const entity = next.entities.find((item) => item.id === command.id);
      if (!entity) {
        return {
          ok: false,
          doc: null,
          error: { path: 'id', code: 'missing-entity', messageKey: 'sim.error.missingEntity' },
        };
      }
      const oldSize = entity.appearance.size;
      const nextSize = [...command.size] as Vec3;
      if (nextSize.some((value) => !Number.isFinite(value) || value <= 0)) {
        return {
          ok: false,
          doc: null,
          error: {
            path: 'size',
            code: 'out-of-range',
            messageKey: 'mech.error.colliderSize',
          },
        };
      }
      const ratios: Vec3 = [
        nextSize[0] / oldSize[0],
        nextSize[1] / oldSize[1],
        nextSize[2] / oldSize[2],
      ];
      entity.appearance.size = nextSize;
      if (entity.colliders) {
        entity.colliders = entity.colliders.map((collider) => ({
          ...collider,
          size: [
            collider.size[0] * ratios[0],
            collider.size[1] * ratios[1],
            collider.size[2] * ratios[2],
          ] as Vec3,
          ...(collider.offset
            ? {
                offset: [
                  collider.offset[0] * ratios[0],
                  collider.offset[1] * ratios[1],
                  collider.offset[2] * ratios[2],
                ] as Vec3,
              }
            : {}),
          ...(collider.rotation
            ? { rotation: [...collider.rotation] as [number, number, number, number] }
            : {}),
          ...(collider.points
            ? {
                points: collider.points.map((value, index) => value * (ratios[index % 3] ?? 1)),
              }
            : {}),
        }));
      }
      if (entity.convexPoints) {
        entity.convexPoints = entity.convexPoints.map(
          (value, index) => value * (ratios[index % 3] ?? 1),
        );
      }
      break;
    }
  }
  const validation = validateSceneDocument(next);
  if (!validation.valid) {
    return { ok: false, doc: null, error: validation.errors[0] ?? null };
  }
  return { ok: true, doc: next, error: null };
}

export function applyCommand(doc: SceneDocument, command: SimCommand): CommandOutcome {
  return tryApply(doc, command);
}

interface StackEntry {
  readonly before: SceneDocument;
  readonly after: SceneDocument;
  readonly key: string | null;
  readonly timestamp: number;
}

export interface ExecuteOptions {
  readonly coalesceKey?: string;
  readonly nowMs?: number;
}

export class CommandStack {
  private currentDoc: SceneDocument;
  private undoStack: StackEntry[] = [];
  private redoStack: StackEntry[] = [];

  constructor(initial: SceneDocument) {
    this.currentDoc = cloneDoc(initial);
  }

  document(): SceneDocument {
    return this.currentDoc;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undoDepth(): number {
    return this.undoStack.length;
  }

  redoDepth(): number {
    return this.redoStack.length;
  }

  execute(command: SimCommand, options?: ExecuteOptions): CommandOutcome {
    const outcome = tryApply(this.currentDoc, command);
    if (!outcome.ok || !outcome.doc) {
      return { ok: false, doc: null, error: outcome.error };
    }
    const now = options?.nowMs ?? 0;
    const key = options?.coalesceKey ?? null;
    const last = this.undoStack[this.undoStack.length - 1];
    if (
      last &&
      key !== null &&
      last.key === key &&
      now - last.timestamp <= SIM_CONFIG.commands.coalesceMs
    ) {
      this.undoStack[this.undoStack.length - 1] = {
        before: last.before,
        after: outcome.doc,
        key,
        timestamp: now,
      };
    } else {
      this.undoStack.push({
        before: this.currentDoc,
        after: outcome.doc,
        key,
        timestamp: now,
      });
      if (this.undoStack.length > SIM_CONFIG.commands.maxStack) {
        this.undoStack.shift();
      }
    }
    this.redoStack = [];
    this.currentDoc = outcome.doc;
    return outcome;
  }

  undo(): SceneDocument | null {
    const entry = this.undoStack.pop();
    if (!entry) {
      return null;
    }
    this.redoStack.push(entry);
    this.currentDoc = cloneDoc(entry.before);
    return this.currentDoc;
  }

  redo(): SceneDocument | null {
    const entry = this.redoStack.pop();
    if (!entry) {
      return null;
    }
    this.undoStack.push(entry);
    this.currentDoc = cloneDoc(entry.after);
    return this.currentDoc;
  }

  reset(doc: SceneDocument): void {
    this.currentDoc = cloneDoc(doc);
    this.undoStack = [];
    this.redoStack = [];
  }
}
