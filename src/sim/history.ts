import { SANDBOX_CONFIG } from '../config/sandbox';
import { canonicalJson } from './canonical';
import type {
  ConstraintIR,
  EntityIR,
  GroupIR,
  LogicNodeIR,
  ProbeIR,
  SceneDocument,
  WireIR,
} from './ir';

export interface LocalizedLabel {
  readonly fa: string;
  readonly en: string;
}

interface ArrayDelta<T> {
  readonly upsert: readonly T[];
  readonly removed: readonly string[];
  readonly order: readonly string[] | null;
}

export interface SceneDelta {
  readonly scalar: Partial<
    Pick<
      SceneDocument,
      | 'id'
      | 'name'
      | 'createdAt'
      | 'modifiedAt'
      | 'environment'
      | 'camera'
      | 'lab'
      | 'schemaVersion'
      | 'meta'
    >
  >;
  readonly entities: ArrayDelta<EntityIR>;
  readonly constraints: ArrayDelta<ConstraintIR>;
  readonly groups: ArrayDelta<GroupIR>;
  readonly logic: ArrayDelta<LogicNodeIR>;
  readonly wires: ArrayDelta<WireIR>;
  readonly probes: ArrayDelta<ProbeIR>;
}

export interface HistoryNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly label: LocalizedLabel;
  readonly delta: SceneDelta;
  readonly checkpoint?: string;
  readonly createdAt: number;
  readonly coalesceKey?: string;
}

export function cloneScene(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

function idOf(item: unknown): string {
  return typeof item === 'object' && item !== null && 'id' in item
    ? String((item as { id: unknown }).id)
    : '';
}

function diffArray<T>(before: readonly T[], after: readonly T[]): ArrayDelta<T> {
  const beforeMap = new Map(before.map((item) => [idOf(item), item]));
  const afterMap = new Map(after.map((item) => [idOf(item), item]));
  const removed: string[] = [];
  for (const id of beforeMap.keys()) if (!afterMap.has(id)) removed.push(id);
  const upsert: T[] = [];
  for (const [id, item] of afterMap) {
    const old = beforeMap.get(id);
    if (!old || canonicalJson(old) !== canonicalJson(item)) upsert.push(item);
  }
  const beforeOrder = before.map(idOf);
  const afterOrder = after.map(idOf);
  const orderChanged =
    beforeOrder.length !== afterOrder.length || beforeOrder.some((id, i) => id !== afterOrder[i]);
  return { upsert, removed, order: orderChanged ? afterOrder : null };
}

function applyArray<T extends { readonly id: string }>(
  before: readonly T[],
  delta: ArrayDelta<T>,
): T[] {
  const map = new Map(before.map((item) => [item.id, item]));
  for (const id of delta.removed) map.delete(id);
  for (const item of delta.upsert) map.set(item.id, item);
  if (delta.order)
    return delta.order.map((id) => map.get(id)).filter((item): item is T => Boolean(item));
  return [...map.values()];
}

export function computeSceneDelta(before: SceneDocument, after: SceneDocument): SceneDelta {
  const scalar: SceneDelta['scalar'] = {};
  for (const key of [
    'id',
    'name',
    'createdAt',
    'modifiedAt',
    'environment',
    'camera',
    'lab',
    'schemaVersion',
    'meta',
  ] as const) {
    if (canonicalJson(before[key]) !== canonicalJson(after[key])) {
      (scalar as Record<string, unknown>)[key] = copyKey(after[key]);
    }
  }
  return {
    scalar,
    entities: diffArray(before.entities, after.entities),
    constraints: diffArray(before.constraints, after.constraints),
    groups: diffArray(before.groups ?? [], after.groups ?? []),
    logic: diffArray(before.logic ?? [], after.logic ?? []),
    wires: diffArray(before.wires ?? [], after.wires ?? []),
    probes: diffArray(before.probes, after.probes),
  };
}

function copyKey<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function applySceneDelta(base: SceneDocument, delta: SceneDelta): SceneDocument {
  const next: SceneDocument = {
    ...base,
    ...delta.scalar,
    environment: delta.scalar.environment
      ? copyKey(delta.scalar.environment)
      : copyKey(base.environment),
    camera: delta.scalar.camera ? copyKey(delta.scalar.camera) : copyKey(base.camera),
    meta: delta.scalar.meta
      ? copyKey(delta.scalar.meta)
      : base.meta
        ? copyKey(base.meta)
        : { tags: [] },
    entities: copyKey(applyArray(base.entities, delta.entities)),
    constraints: copyKey(applyArray(base.constraints, delta.constraints)),
    groups: copyKey(applyArray(base.groups ?? [], delta.groups)),
    logic: copyKey(applyArray(base.logic ?? [], delta.logic)),
    wires: copyKey(applyArray(base.wires ?? [], delta.wires)),
    probes: copyKey(applyArray(base.probes, delta.probes)),
  };
  return next;
}

export function emptyDelta(): SceneDelta {
  const empty = { upsert: [], removed: [], order: null } as const;
  return {
    scalar: {},
    entities: empty,
    constraints: empty,
    groups: empty,
    logic: empty,
    wires: empty,
    probes: empty,
  };
}

export interface CommitOptions {
  readonly coalesceKey?: string;
  readonly nowMs?: number;
  readonly checkpoint?: string;
}

/**
 * Branching history tree with delta payloads (one delta per node, not full
 * scene copies). Coalescing merges drag/typing edits into one node.
 */
export class HistoryTree {
  private readonly rootDoc: SceneDocument;
  private readonly nodes = new Map<string, HistoryNode>();
  private readonly children = new Map<string, string[]>();
  private currentId = 'root';
  private currentDoc: SceneDocument;
  private sequence = 0;
  private readonly maxNodes: number;

  constructor(initialDoc: SceneDocument, options?: { readonly maxNodes?: number }) {
    this.rootDoc = cloneScene(initialDoc);
    this.currentDoc = cloneScene(initialDoc);
    this.maxNodes = options?.maxNodes ?? SANDBOX_CONFIG.history.maxNodes;
    const root: HistoryNode = {
      id: 'root',
      parentId: null,
      label: { fa: 'صحنهٔ اولیه', en: 'Initial scene' },
      delta: emptyDelta(),
      createdAt: 0,
    };
    this.nodes.set('root', root);
    this.children.set('root', []);
  }

  document(): SceneDocument {
    return cloneScene(this.currentDoc);
  }

  currentNodeId(): string {
    return this.currentId;
  }

  currentNode(): HistoryNode {
    return this.nodes.get(this.currentId) as HistoryNode;
  }

  allNodes(): readonly HistoryNode[] {
    return [...this.nodes.values()];
  }

  childIds(id: string): readonly string[] {
    return this.children.get(id) ?? [];
  }

  pathTo(id = this.currentId): readonly HistoryNode[] {
    const path: HistoryNode[] = [];
    let cursor: string | null = id;
    while (cursor) {
      const node = this.nodes.get(cursor);
      if (!node) break;
      path.unshift(node);
      cursor = node.parentId;
    }
    return path;
  }

  docAt(id: string): SceneDocument {
    const path = this.pathTo(id);
    let doc = cloneScene(this.rootDoc);
    for (const node of path) {
      if (node.id !== 'root') doc = applySceneDelta(doc, node.delta);
    }
    return doc;
  }

  canUndo(): boolean {
    return this.currentNode().parentId !== null;
  }

  canRedo(): boolean {
    return (this.children.get(this.currentId)?.length ?? 0) > 0;
  }

  commit(label: LocalizedLabel, nextDoc: SceneDocument, options?: CommitOptions): string {
    const now = options?.nowMs ?? 0;
    const current = this.currentNode();
    if (
      options?.coalesceKey &&
      current.id !== 'root' &&
      current.coalesceKey === options.coalesceKey &&
      now - current.createdAt <= SANDBOX_CONFIG.history.coalesceMs &&
      current.checkpoint === undefined &&
      options.checkpoint === undefined
    ) {
      const parentDoc = this.docAt(current.parentId ?? 'root');
      const delta = computeSceneDelta(parentDoc, nextDoc);
      const merged: HistoryNode = {
        ...current,
        delta,
        createdAt: now,
        label,
      };
      this.nodes.set(current.id, merged);
      this.currentDoc = cloneScene(nextDoc);
      return current.id;
    }
    const parentDoc = this.docAt(this.currentId);
    const delta = computeSceneDelta(parentDoc, nextDoc);
    if (
      canonicalJson(parentDoc) === canonicalJson(nextDoc) &&
      !options?.checkpoint &&
      !label.en.startsWith('Checkpoint')
    ) {
      return this.currentId;
    }
    const id = `h${this.sequence + 1}`;
    this.sequence += 1;
    const node: HistoryNode = {
      id,
      parentId: this.currentId,
      label,
      delta,
      createdAt: now,
      ...(options?.coalesceKey ? { coalesceKey: options.coalesceKey } : {}),
      ...(options?.checkpoint ? { checkpoint: options.checkpoint } : {}),
    };
    this.nodes.set(id, node);
    const siblings = this.children.get(this.currentId) ?? [];
    siblings.push(id);
    this.children.set(this.currentId, siblings);
    this.children.set(id, []);
    this.currentId = id;
    this.currentDoc = cloneScene(nextDoc);
    this.prune();
    return id;
  }

  private prune(): void {
    while (this.nodes.size > this.maxNodes) {
      const onPath = new Set(this.pathTo(this.currentId).map((node) => node.id));
      const victim = [...this.nodes.values()].find(
        (node) =>
          node.id !== 'root' &&
          !onPath.has(node.id) &&
          (this.children.get(node.id)?.length ?? 0) === 0,
      );
      if (!victim) break;
      this.nodes.delete(victim.id);
      if (victim.parentId) {
        this.children.set(
          victim.parentId,
          (this.children.get(victim.parentId) ?? []).filter((child) => child !== victim.id),
        );
      }
      this.children.delete(victim.id);
    }
  }

  undo(): SceneDocument | null {
    const parent = this.currentNode().parentId;
    if (!parent) return null;
    this.currentId = parent;
    this.currentDoc = this.docAt(parent);
    return this.document();
  }

  redo(): SceneDocument | null {
    const kids = this.children.get(this.currentId) ?? [];
    const next = kids[kids.length - 1];
    if (!next) return null;
    this.currentId = next;
    this.currentDoc = this.docAt(next);
    return this.document();
  }

  goto(id: string): SceneDocument | null {
    if (!this.nodes.has(id)) return null;
    this.currentId = id;
    this.currentDoc = this.docAt(id);
    return this.document();
  }

  checkpoint(
    name: string,
    options?: { readonly fa?: string; readonly en?: string; readonly nowMs?: number },
  ): string {
    const label: LocalizedLabel = {
      fa: options?.fa ?? `نقطهٔ ذخیره: ${name}`,
      en: options?.en ?? `Checkpoint: ${name}`,
    };
    const copy = this.document();
    return this.commit(label, copy, {
      checkpoint: name,
      nowMs: options?.nowMs ?? 0,
    });
  }
}
