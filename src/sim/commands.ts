import { MECHANICS_CONFIG } from '../config/mechanics';
import { SIM_CONFIG } from '../config/sim';
import { validateSceneDocument } from './validation';
import type {
  BodyType,
  ConstraintIR,
  EntityIR,
  EnvironmentIR,
  MaterialRef,
  SceneDocument,
  ValidationIssue,
  Vec3,
} from './ir';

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
