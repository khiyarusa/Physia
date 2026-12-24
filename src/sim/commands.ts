import { SIM_CONFIG } from '../config/sim';
import { validateSceneDocument } from './validation';
import type { EntityIR, EnvironmentIR, SceneDocument, ValidationIssue } from './ir';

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
      readonly type: 'setEnvironment';
      readonly patch: Partial<EnvironmentIR>;
    };

export interface CommandOutcome {
  readonly ok: boolean;
  readonly doc: SceneDocument | null;
  readonly error: ValidationIssue | null;
}

function cloneDoc(doc: SceneDocument): SceneDocument {
  return {
    ...doc,
    environment: {
      ...doc.environment,
      gravity: [...doc.environment.gravity] as [number, number, number],
    },
    entities: doc.entities.map((entity) => ({
      ...entity,
      position: [...entity.position] as [number, number, number],
      velocity: [...entity.velocity] as [number, number, number],
      params: { ...entity.params },
      appearance: {
        ...entity.appearance,
        size: [...entity.appearance.size] as [number, number, number],
      },
    })),
    constraints: doc.constraints.map((c) => ({ ...c, params: { ...c.params } })),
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
      next.entities.push({
        ...command.entity,
        position: [...command.entity.position] as [number, number, number],
        velocity: [...command.entity.velocity] as [number, number, number],
        params: { ...command.entity.params },
        appearance: {
          ...command.entity.appearance,
          size: [...command.entity.appearance.size] as [number, number, number],
        },
      });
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
