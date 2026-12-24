import { SANDBOX_CONFIG, type LogicKind, type PortType } from '../config/sandbox';
import type { LogicNodeIR, Vec3, WireIR } from './ir';

export interface LogicPortDef {
  readonly id: string;
  readonly type: PortType;
  readonly direction: 'in' | 'out';
}

export interface LogicPorts {
  readonly inputs: readonly LogicPortDef[];
  readonly outputs: readonly LogicPortDef[];
}

const IN = (id: string, type: PortType): LogicPortDef => ({ id, type, direction: 'in' });
const OUT = (id: string, type: PortType): LogicPortDef => ({ id, type, direction: 'out' });

const PORTS: Record<LogicKind, LogicPorts> = {
  'sensor.touch': { inputs: [], outputs: [OUT('out', 'signal')] },
  'sensor.zone': { inputs: [], outputs: [OUT('out', 'signal'), OUT('inside', 'boolean')] },
  'sensor.speed': { inputs: [], outputs: [OUT('over', 'boolean'), OUT('speed', 'number')] },
  'sensor.fluidLevel': { inputs: [], outputs: [OUT('over', 'boolean'), OUT('level', 'number')] },
  'sensor.lightScreen': { inputs: [], outputs: [OUT('over', 'boolean'), OUT('level', 'number')] },
  timer: { inputs: [], outputs: [OUT('out', 'signal')] },
  counter: {
    inputs: [IN('in', 'signal')],
    outputs: [OUT('out', 'signal'), OUT('count', 'number')],
  },
  compare: {
    inputs: [IN('a', 'number'), IN('b', 'number')],
    outputs: [OUT('out', 'boolean')],
  },
  'gate.and': {
    inputs: [IN('a', 'boolean'), IN('b', 'boolean')],
    outputs: [OUT('out', 'boolean')],
  },
  'gate.or': {
    inputs: [IN('a', 'boolean'), IN('b', 'boolean')],
    outputs: [OUT('out', 'boolean')],
  },
  'gate.not': { inputs: [IN('a', 'boolean')], outputs: [OUT('out', 'boolean')] },
  'action.impulse': { inputs: [IN('in', 'signal')], outputs: [] },
  'action.motor': {
    inputs: [IN('run', 'boolean'), IN('speed', 'number')],
    outputs: [],
  },
  'action.pump': { inputs: [IN('run', 'boolean')], outputs: [] },
  'action.drain': { inputs: [IN('open', 'boolean')], outputs: [] },
  'action.emitter': { inputs: [IN('rate', 'number')], outputs: [] },
  'action.source': { inputs: [IN('run', 'boolean')], outputs: [] },
  'action.laser': { inputs: [IN('run', 'boolean')], outputs: [] },
  'action.shutter': { inputs: [IN('open', 'boolean')], outputs: [] },
  'action.spawn': { inputs: [IN('in', 'signal')], outputs: [] },
  'action.destroy': { inputs: [IN('in', 'signal')], outputs: [] },
  'action.sound': { inputs: [IN('in', 'signal')], outputs: [] },
  'action.camera': { inputs: [IN('in', 'signal')], outputs: [] },
  delay: { inputs: [IN('in', 'signal')], outputs: [OUT('out', 'signal')] },
};

export const LOGIC_KINDS = Object.keys(PORTS) as readonly LogicKind[];

export function isLogicKind(kind: string): kind is LogicKind {
  return (LOGIC_KINDS as readonly string[]).includes(kind);
}

export function portsForKind(kind: string): LogicPorts | null {
  return isLogicKind(kind) ? PORTS[kind] : null;
}

export function isCycleBreaker(kind: string): boolean {
  return kind === 'delay' || kind === 'timer';
}

export function isPortCompatible(fromType: PortType, toType: PortType): boolean {
  if (fromType === toType) return true;
  if (fromType === 'signal' && (toType === 'signal' || toType === 'boolean')) return true;
  if (fromType === 'boolean' && toType === 'signal') return true;
  return false;
}

export interface LogicValidationIssue {
  readonly code:
    | 'unknown-kind'
    | 'missing-port'
    | 'type-mismatch'
    | 'cycle'
    | 'duplicate-id'
    | 'missing-node';
  readonly nodeIds: readonly string[];
  readonly wireId?: string;
  readonly message: string;
}

export interface LogicValidationResult {
  readonly valid: boolean;
  readonly issues: readonly LogicValidationIssue[];
  readonly order: readonly string[];
}

export function findLogicCycle(
  nodes: readonly LogicNodeIR[],
  wires: readonly WireIR[],
): readonly string[] | null {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const adjacency = new Map<string, string[]>();
  for (const node of nodes) adjacency.set(node.id, []);
  for (const wire of wires) {
    adjacency.get(wire.from.nodeId)?.push(wire.to.nodeId);
  }
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  let cycle: string[] | null = null;
  const visit = (id: string): boolean => {
    color.set(id, 1);
    stack.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const c = color.get(next) ?? 0;
      if (c === 1) {
        const start = stack.indexOf(next);
        const loop = stack.slice(start >= 0 ? start : 0);
        if (!loop.some((nodeId) => isCycleBreaker(byId.get(nodeId)?.kind ?? ''))) {
          cycle = [...loop, next];
          return true;
        }
      } else if (c === 0 && visit(next)) {
        return true;
      }
    }
    stack.pop();
    color.set(id, 2);
    return false;
  };
  for (const node of nodes) {
    if ((color.get(node.id) ?? 0) === 0 && visit(node.id)) break;
  }
  return cycle;
}

export function topologicalOrder(
  nodes: readonly LogicNodeIR[],
  wires: readonly WireIR[],
): { readonly order: readonly string[]; readonly cycle: readonly string[] | null } {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const cycle = findLogicCycle(nodes, wires);
  if (cycle) return { order: [], cycle };
  const indegree = new Map<string, number>();
  const edges = new Map<string, string[]>();
  for (const node of nodes) {
    indegree.set(node.id, 0);
    edges.set(node.id, []);
  }
  for (const wire of wires) {
    const source = byId.get(wire.from.nodeId);
    if (!source || !byId.has(wire.to.nodeId)) continue;
    // Delay/timer outputs are read from the previous tick, breaking feedback cycles.
    if (isCycleBreaker(source.kind)) continue;
    edges.get(wire.from.nodeId)?.push(wire.to.nodeId);
    indegree.set(wire.to.nodeId, (indegree.get(wire.to.nodeId) ?? 0) + 1);
  }
  const queue = nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id)
    .sort();
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    order.push(id);
    for (const next of edges.get(id) ?? []) {
      const deg = (indegree.get(next) ?? 1) - 1;
      indegree.set(next, deg);
      if (deg === 0) {
        queue.push(next);
        queue.sort();
      }
    }
  }
  return { order, cycle: order.length === nodes.length ? null : ['unknown'] };
}

export function validateLogic(document: {
  readonly logic?: readonly LogicNodeIR[];
  readonly wires?: readonly WireIR[];
}): LogicValidationResult {
  const nodes = document.logic ?? [];
  const wires = document.wires ?? [];
  const issues: LogicValidationIssue[] = [];
  const byId = new Map<string, LogicNodeIR>();
  for (const node of nodes) {
    if (byId.has(node.id)) {
      issues.push({
        code: 'duplicate-id',
        nodeIds: [node.id],
        message: `Duplicate logic node id ${node.id}`,
      });
    }
    byId.set(node.id, node);
    if (!isLogicKind(node.kind)) {
      issues.push({
        code: 'unknown-kind',
        nodeIds: [node.id],
        message: `Unknown logic node kind ${node.kind}`,
      });
    }
  }
  for (const wire of wires) {
    const fromNode = byId.get(wire.from.nodeId);
    const toNode = byId.get(wire.to.nodeId);
    if (!fromNode || !toNode) {
      issues.push({
        code: 'missing-node',
        nodeIds: [wire.from.nodeId, wire.to.nodeId],
        wireId: wire.id,
        message: `Wire ${wire.id} points at a missing node`,
      });
      continue;
    }
    const fromPorts = portsForKind(fromNode.kind);
    const toPorts = portsForKind(toNode.kind);
    const outPort = fromPorts?.outputs.find((port) => port.id === wire.from.port);
    const inPort = toPorts?.inputs.find((port) => port.id === wire.to.port);
    if (!outPort || !inPort) {
      issues.push({
        code: 'missing-port',
        nodeIds: [fromNode.id, toNode.id],
        wireId: wire.id,
        message: `Wire ${wire.id} uses a missing port`,
      });
      continue;
    }
    if (!isPortCompatible(outPort.type, inPort.type)) {
      issues.push({
        code: 'type-mismatch',
        nodeIds: [fromNode.id, toNode.id],
        wireId: wire.id,
        message: `Cannot connect ${outPort.type} to ${inPort.type}`,
      });
    }
  }
  const cycle = findLogicCycle(nodes, wires);
  if (cycle) {
    issues.push({
      code: 'cycle',
      nodeIds: cycle,
      message: `Wire loop without a delay/timer: ${cycle.join(' → ')}`,
    });
  }
  const { order } = topologicalOrder(nodes, wires);
  return { valid: issues.length === 0, issues, order };
}

export interface LogicBodyState {
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly speed: number;
}

export interface LogicFrameInput {
  readonly tick: number;
  readonly time: number;
  readonly dt: number;
  readonly bodies: ReadonlyMap<string, LogicBodyState>;
  readonly touched: ReadonlySet<string>;
  readonly fluid?: {
    readonly levelM: number;
    readonly fillFraction: number;
    readonly particleCount: number;
  };
  readonly wave?: {
    readonly lightLevel: number;
  };
}

export interface LogicAction {
  readonly type:
    | 'impulse'
    | 'motor'
    | 'pump'
    | 'drain'
    | 'emitter'
    | 'source'
    | 'laser'
    | 'shutter'
    | 'spawn'
    | 'destroy'
    | 'sound'
    | 'camera';
  readonly nodeId: string;
  readonly boundObjectId?: string;
  readonly params: Readonly<Record<string, number | string | boolean>>;
  readonly value?: number;
}

export interface LogicStepResult {
  readonly actions: readonly LogicAction[];
  readonly pulses: readonly string[];
  readonly outputs: Readonly<Record<string, Readonly<Record<string, number | boolean>>>>;
}

type LogicValue = number | boolean;

/**
 * Deterministic fixed-tick logic evaluator. Evaluation order is the compiled
 * topological order; timers count ticks exactly (no wall clock).
 */
export class LogicRuntime {
  private readonly nodes: readonly LogicNodeIR[];
  private readonly wires: readonly WireIR[];
  private readonly order: readonly string[];
  private readonly nodeById: Map<string, LogicNodeIR>;
  private readonly incoming: Map<
    string,
    Map<string, { nodeId: string; port: string; wireId: string }[]>
  >;
  private readonly outgoingWires = new Map<string, WireIR[]>();
  private outputs = new Map<string, Map<string, LogicValue>>();
  private prevInputs = new Map<string, Map<string, LogicValue>>();
  private counters = new Map<string, number>();
  private speedState = new Map<string, boolean>();
  private zoneState = new Map<string, boolean>();
  private fluidLevelState = new Map<string, boolean>();
  private lightScreenState = new Map<string, boolean>();
  private delayMemory = new Map<string, boolean>();

  constructor(document: {
    readonly logic?: readonly LogicNodeIR[];
    readonly wires?: readonly WireIR[];
  }) {
    this.nodes = [...(document.logic ?? [])].filter((node) => isLogicKind(node.kind));
    this.wires = [...(document.wires ?? [])];
    const sorted = topologicalOrder(this.nodes, this.wires);
    this.order = sorted.order;
    this.nodeById = new Map(this.nodes.map((node) => [node.id, node]));
    this.incoming = new Map();
    for (const node of this.nodes) this.incoming.set(node.id, new Map());
    for (const wire of this.wires) {
      const outList = this.outgoingWires.get(wire.from.nodeId) ?? [];
      outList.push(wire);
      this.outgoingWires.set(wire.from.nodeId, outList);
      const ports = portsForKind(this.nodeById.get(wire.to.nodeId)?.kind ?? '');
      if (!ports?.inputs.some((port) => port.id === wire.to.port)) continue;
      const map = this.incoming.get(wire.to.nodeId);
      if (!map) continue;
      const list = map.get(wire.to.port) ?? [];
      list.push({ nodeId: wire.from.nodeId, port: wire.from.port, wireId: wire.id });
      map.set(wire.to.port, list);
    }
    this.reset();
  }

  reset(): void {
    this.outputs = new Map();
    this.prevInputs = new Map();
    this.counters = new Map();
    this.speedState = new Map();
    this.zoneState = new Map();
    this.fluidLevelState = new Map();
    this.lightScreenState = new Map();
    this.delayMemory = new Map();
    for (const node of this.nodes) {
      this.outputs.set(node.id, new Map());
      this.prevInputs.set(node.id, new Map());
    }
  }

  private readInput(
    nodeId: string,
    portId: string,
    current: Map<string, Map<string, LogicValue>>,
  ): LogicValue {
    const node = this.nodeById.get(nodeId);
    const sources = this.incoming.get(nodeId)?.get(portId) ?? [];
    if (sources.length === 0) {
      const fallback = node?.params[`${portId}Value`] ?? node?.params[portId];
      if (typeof fallback === 'number' || typeof fallback === 'boolean') return fallback;
      return 0;
    }
    const source = sources[0];
    if (!source) return 0;
    const nextMap = current.get(source.nodeId);
    if (nextMap?.has(source.port)) return nextMap.get(source.port) ?? 0;
    return this.outputs.get(source.nodeId)?.get(source.port) ?? 0;
  }

  step(frame: LogicFrameInput): LogicStepResult {
    const actions: LogicAction[] = [];
    const pulses: string[] = [];
    const nextOutputs = new Map<string, Map<string, LogicValue>>();
    for (const node of this.nodes) nextOutputs.set(node.id, new Map());
    for (const node of this.nodes) {
      const out = nextOutputs.get(node.id) as Map<string, LogicValue>;
      if (node.kind === 'delay') out.set('out', this.delayMemory.get(node.id) ?? false);
      if (node.kind === 'timer') {
        const periodSec = Math.max(
          SANDBOX_CONFIG.logic.timerMinSec,
          Number(node.params.periodSec ?? SANDBOX_CONFIG.logic.timerDefaultSec),
        );
        const periodTicks = Math.max(1, Math.round(periodSec / Math.max(frame.dt, 1e-6)));
        out.set('out', frame.tick > 0 && frame.tick % periodTicks === 0);
      }
    }
    const getBody = (id: string | undefined) => (id ? frame.bodies.get(id) : undefined);
    for (const id of this.order) {
      const node = this.nodeById.get(id);
      if (!node) continue;
      const out = nextOutputs.get(id) as Map<string, LogicValue>;
      const params = node.params;
      switch (node.kind) {
        case 'sensor.touch': {
          const touched = node.boundObjectId ? frame.touched.has(node.boundObjectId) : false;
          out.set('out', touched);
          break;
        }
        case 'sensor.zone': {
          const body = getBody(node.boundObjectId);
          const cx = Number(params.x ?? 0);
          const cy = Number(params.y ?? 1);
          const cz = Number(params.z ?? 0);
          const wx = Number(params.width ?? SANDBOX_CONFIG.logic.defaultZoneSize[0]) / 2;
          const wy = Number(params.height ?? SANDBOX_CONFIG.logic.defaultZoneSize[1]) / 2;
          const wz = Number(params.depth ?? SANDBOX_CONFIG.logic.defaultZoneSize[2]) / 2;
          const inside =
            body !== undefined &&
            Math.abs(body.position[0] - cx) <= wx &&
            Math.abs(body.position[1] - cy) <= wy &&
            Math.abs(body.position[2] - cz) <= wz;
          const was = this.zoneState.get(id) ?? false;
          out.set('inside', inside);
          out.set('out', inside && !was);
          this.zoneState.set(id, inside);
          break;
        }
        case 'sensor.speed': {
          const body = getBody(node.boundObjectId);
          const threshold = Number(params.threshold ?? 1);
          const hyst = Number(params.hysteresis ?? SANDBOX_CONFIG.logic.compareHysteresis);
          const speed = body?.speed ?? 0;
          const was = this.speedState.get(id) ?? false;
          const over = was ? speed > threshold - hyst : speed > threshold + hyst;
          this.speedState.set(id, over);
          out.set('speed', speed);
          out.set('over', over);
          break;
        }
        case 'sensor.fluidLevel': {
          const threshold = Number(params.threshold ?? 0.5);
          const hyst = Number(params.hysteresis ?? SANDBOX_CONFIG.logic.compareHysteresis);
          const level = frame.fluid?.levelM ?? 0;
          const was = this.fluidLevelState.get(id) ?? false;
          const over = was ? level > threshold - hyst : level > threshold + hyst;
          this.fluidLevelState.set(id, over);
          out.set('level', level);
          out.set('over', over);
          break;
        }
        case 'sensor.lightScreen': {
          const threshold = Number(params.threshold ?? 0.5);
          const hyst = Number(params.hysteresis ?? SANDBOX_CONFIG.logic.compareHysteresis);
          const level = frame.wave?.lightLevel ?? 0;
          const was = this.lightScreenState.get(id) ?? false;
          const over = was ? level > threshold - hyst : level > threshold + hyst;
          this.lightScreenState.set(id, over);
          out.set('level', level);
          out.set('over', over);
          break;
        }
        case 'timer':
          break;
        case 'counter': {
          const input = Boolean(this.readInput(id, 'in', nextOutputs));
          const prev = Boolean(this.prevInputs.get(id)?.get('in') ?? false);
          let count = this.counters.get(id) ?? 0;
          let fired = false;
          if (input && !prev) {
            count += 1;
            const target = Math.max(
              1,
              Math.round(Number(params.target ?? SANDBOX_CONFIG.logic.counterDefaultTarget)),
            );
            if (count >= target) {
              fired = true;
              count = 0;
            }
          }
          this.counters.set(id, count);
          out.set('out', fired);
          out.set('count', count);
          break;
        }
        case 'compare': {
          const a = Number(this.readInput(id, 'a', nextOutputs));
          const b = Number(this.readInput(id, 'b', nextOutputs));
          const hyst = Number(params.hysteresis ?? SANDBOX_CONFIG.logic.compareHysteresis);
          const prev = Boolean(this.outputs.get(id)?.get('out') ?? false);
          const op = String(params.op ?? '>=');
          let result: boolean;
          if (prev) {
            result =
              op === '<'
                ? a < b - hyst
                : op === '<='
                  ? a <= b - hyst
                  : op === '='
                    ? Math.abs(a - b) <= hyst
                    : op === '>'
                      ? a > b + hyst
                      : a >= b + hyst;
          } else {
            result =
              op === '<'
                ? a < b + hyst
                : op === '<='
                  ? a <= b + hyst
                  : op === '='
                    ? Math.abs(a - b) <= hyst
                    : op === '>'
                      ? a > b - hyst
                      : a >= b - hyst;
          }
          out.set('out', result);
          break;
        }
        case 'gate.and':
          out.set(
            'out',
            Boolean(this.readInput(id, 'a', nextOutputs)) &&
              Boolean(this.readInput(id, 'b', nextOutputs)),
          );
          break;
        case 'gate.or':
          out.set(
            'out',
            Boolean(this.readInput(id, 'a', nextOutputs)) ||
              Boolean(this.readInput(id, 'b', nextOutputs)),
          );
          break;
        case 'gate.not':
          out.set('out', !this.readInput(id, 'a', nextOutputs));
          break;
        case 'delay':
          break;
        case 'action.impulse':
        case 'action.spawn':
        case 'action.destroy':
        case 'action.sound':
        case 'action.camera': {
          const signal = Boolean(this.readInput(id, 'in', nextOutputs));
          const prev = Boolean(this.prevInputs.get(id)?.get('in') ?? false);
          if (signal && !prev) {
            actions.push({
              type: node.kind.replace('action.', '') as LogicAction['type'],
              nodeId: id,
              ...(node.boundObjectId ? { boundObjectId: node.boundObjectId } : {}),
              params: { ...params },
            });
          }
          break;
        }
        case 'action.motor': {
          const run = Boolean(this.readInput(id, 'run', nextOutputs));
          const speed = Number(this.readInput(id, 'speed', nextOutputs));
          const prevRun = Boolean(this.prevInputs.get(id)?.get('run') ?? false);
          const prevSpeed = Number(this.prevInputs.get(id)?.get('speed') ?? 0);
          if (run !== prevRun || Math.abs(speed - prevSpeed) > 1e-6) {
            actions.push({
              type: 'motor',
              nodeId: id,
              ...(node.boundObjectId ? { boundObjectId: node.boundObjectId } : {}),
              params: { ...params },
              value: run ? speed : 0,
            });
          }
          break;
        }
        case 'action.source':
        case 'action.laser':
        case 'action.shutter': {
          const port = node.kind === 'action.shutter' ? 'open' : 'run';
          const on = Boolean(this.readInput(id, port, nextOutputs));
          const prev = Boolean(this.prevInputs.get(id)?.get(port) ?? false);
          if (on !== prev) {
            actions.push({
              type:
                node.kind === 'action.source'
                  ? 'source'
                  : node.kind === 'action.laser'
                    ? 'laser'
                    : 'shutter',
              nodeId: id,
              ...(node.boundObjectId ? { boundObjectId: node.boundObjectId } : {}),
              params: { ...params },
              value: on ? 1 : 0,
            });
          }
          break;
        }
        case 'action.pump':
        case 'action.drain': {
          const port = node.kind === 'action.pump' ? 'run' : 'open';
          const on = Boolean(this.readInput(id, port, nextOutputs));
          const prev = Boolean(this.prevInputs.get(id)?.get(port) ?? false);
          if (on !== prev) {
            actions.push({
              type: node.kind === 'action.pump' ? 'pump' : 'drain',
              nodeId: id,
              ...(node.boundObjectId ? { boundObjectId: node.boundObjectId } : {}),
              params: { ...params },
              value: on ? 1 : 0,
            });
          }
          break;
        }
        case 'action.emitter': {
          const rate = Number(
            this.readInput(id, 'rate', nextOutputs) || Number(params.ratePerSec ?? 120),
          );
          const prevRate = Number(this.prevInputs.get(id)?.get('rate') ?? -1);
          if (Math.abs(rate - prevRate) > 1e-6) {
            actions.push({
              type: 'emitter',
              nodeId: id,
              ...(node.boundObjectId ? { boundObjectId: node.boundObjectId } : {}),
              params: { ...params },
              value: rate,
            });
          }
          break;
        }
      }
      const previousOut = this.outputs.get(id);
      for (const wire of this.outgoingWires.get(id) ?? []) {
        const now = out.get(wire.from.port) ?? 0;
        const before = previousOut?.get(wire.from.port) ?? 0;
        if (Boolean(now) && !before) pulses.push(wire.id);
      }
    }
    const nextPrevInputs = new Map<string, Map<string, LogicValue>>();
    const nextDelayMemory = new Map<string, boolean>();
    for (const node of this.nodes) {
      const prevInputs = new Map<string, LogicValue>();
      const ports = portsForKind(node.kind);
      for (const port of ports?.inputs ?? []) {
        prevInputs.set(port.id, this.readInput(node.id, port.id, nextOutputs));
      }
      nextPrevInputs.set(node.id, prevInputs);
      if (node.kind === 'delay') {
        nextDelayMemory.set(node.id, Boolean(prevInputs.get('in') ?? false));
      }
    }
    this.prevInputs = nextPrevInputs;
    this.delayMemory = nextDelayMemory;
    this.outputs = nextOutputs;
    const outputObject: Record<string, Record<string, number | boolean>> = {};
    for (const [id, map] of nextOutputs) outputObject[id] = Object.fromEntries(map);
    return { actions, pulses, outputs: outputObject };
  }
}

export function createLogicNode(
  id: string,
  kind: LogicKind,
  options?: { boundObjectId?: string; position?: [number, number]; params?: LogicNodeIR['params'] },
): LogicNodeIR {
  return {
    id,
    kind,
    params: { ...(options?.params ?? {}) },
    ...(options?.boundObjectId ? { boundObjectId: options.boundObjectId } : {}),
    position: options?.position ?? [0, 0],
    enabled: true,
  };
}
