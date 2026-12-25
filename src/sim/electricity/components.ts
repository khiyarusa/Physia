import { ELECTRICITY_CONFIG, type CircuitComponentKind } from '../../config/electricity';
import type { CircuitComponentIR, CircuitWireIR, SceneDocument } from '../ir';

export function terminalNamesFor(kind: string): readonly string[] {
  switch (kind) {
    case 'ground':
      return ['gnd'];
    case 'battery':
    case 'acSource':
      return ['pos', 'neg'];
    default:
      return ['a', 'b'];
  }
}

export function terminalId(componentId: string, name: string): string {
  return `${componentId}:${name}`;
}

export function parseTerminalId(
  id: string,
): { readonly componentId: string; readonly name: string } | null {
  const idx = id.lastIndexOf(':');
  if (idx <= 0 || idx === id.length - 1) return null;
  return { componentId: id.slice(0, idx), name: id.slice(idx + 1) };
}

export function defaultComponentParams(kind: string): Record<string, number> {
  const defaults = ELECTRICITY_CONFIG.componentDefaults as Record<string, Record<string, number>>;
  return { ...(defaults[kind] ?? {}) };
}

export function clampRange(value: number, range: readonly [number, number]): number {
  if (!Number.isFinite(value)) return range[0];
  return Math.max(range[0], Math.min(range[1], value));
}

const RANGES = ELECTRICITY_CONFIG.componentRanges as Record<string, readonly [number, number]>;

export function paramRangeKey(kind: string, param: string): string {
  switch (kind) {
    case 'battery':
      return param === 'voltage' ? 'batteryVoltage' : 'batteryInternalResistance';
    case 'acSource':
      if (param === 'amplitude') return 'acAmplitude';
      if (param === 'frequency') return 'acFrequency';
      if (param === 'phase') return 'acPhase';
      return 'batteryInternalResistance';
    case 'resistor':
      return 'resistance';
    case 'capacitor':
      return param === 'capacitance' ? 'capacitance' : 'initialVoltage';
    case 'inductor':
      return param === 'inductance' ? 'inductance' : 'initialCurrent';
    case 'led':
      return param === 'forwardVoltage' ? 'ledForwardVoltage' : 'ledSeriesResistance';
    case 'lamp':
      return param === 'ratedVoltage' ? 'lampRatedVoltage' : 'lampRatedPower';
    case 'fuse':
      return param === 'ratingCurrent' ? 'fuseRatingCurrent' : 'fuseI2t';
    case 'motor':
    case 'generator':
      if (param === 'ke') return 'motorKe';
      if (param === 'kt') return 'motorKe';
      if (param === 'armatureResistance') return 'motorArmatureResistance';
      if (param === 'inertia') return 'motorInertia';
      if (param === 'loadTorque') return 'motorLoadTorque';
      if (param === 'driveSpeed') return 'motorDriveSpeed';
      return 'motorKe';
    default:
      return 'resistance';
  }
}

export function clampParam(kind: string, param: string, value: number): number {
  const key = paramRangeKey(kind, param);
  const range = RANGES[key];
  if (!range) return Number.isFinite(value) ? value : 0;
  return clampRange(value, range);
}

export function normalizedParams(
  kind: string,
  params: Record<string, number>,
): Record<string, number> {
  const defaults = defaultComponentParams(kind);
  const merged: Record<string, number> = { ...defaults };
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      merged[key] = key === 'color' ? value : clampParam(kind, key, value);
    }
  }
  if (kind === 'switch') merged.closed = params.closed && params.closed > 0.5 ? 1 : 0;
  return merged;
}

export function isVoltageSource(kind: string): boolean {
  return kind === 'battery' || kind === 'acSource';
}

export function isKnownComponentKind(kind: string): kind is CircuitComponentKind {
  return (
    ELECTRICITY_CONFIG.componentDefaults !== undefined &&
    Object.prototype.hasOwnProperty.call(ELECTRICITY_CONFIG.componentDefaults, kind)
  );
}

export const COMPONENT_DISPLAY_NAMES: Record<CircuitComponentKind, string> = {
  battery: 'Battery',
  acSource: 'AC source',
  resistor: 'Resistor',
  capacitor: 'Capacitor',
  inductor: 'Inductor',
  switch: 'Switch',
  led: 'LED',
  lamp: 'Lamp',
  fuse: 'Fuse',
  motor: 'DC motor',
  generator: 'Generator',
  ground: 'Ground',
  voltmeter: 'Voltmeter',
  ammeter: 'Ammeter',
};

const BAND_COLORS = [
  { name: 'black', hex: '#111827', digit: 0 },
  { name: 'brown', hex: '#7c2d12', digit: 1 },
  { name: 'red', hex: '#dc2626', digit: 2 },
  { name: 'orange', hex: '#ea580c', digit: 3 },
  { name: 'yellow', hex: '#eab308', digit: 4 },
  { name: 'green', hex: '#16a34a', digit: 5 },
  { name: 'blue', hex: '#2563eb', digit: 6 },
  { name: 'violet', hex: '#7c3aed', digit: 7 },
  { name: 'grey', hex: '#6b7280', digit: 8 },
  { name: 'white', hex: '#f8fafc', digit: 9 },
] as const;

export interface ResistorBands {
  readonly digits: readonly [number, number];
  readonly multiplier: number;
  readonly colors: readonly string[];
  readonly colorsFa: readonly string[];
  readonly text: string;
}

export function resistorColorBands(resistanceOhm: number): ResistorBands {
  const value = Number.isFinite(resistanceOhm) && resistanceOhm > 0 ? resistanceOhm : 100;
  let exponent = Math.floor(Math.log10(value)) - 1;
  const mantissa = Math.round((value / Math.pow(10, exponent)) * 10) / 10;
  let d1 = Math.floor(mantissa / 10);
  let d2 = Math.floor(mantissa - d1 * 10);
  const multiplier = Math.max(0, Math.min(9, exponent));
  if (exponent < 0) {
    exponent = 0;
    d1 = 0;
    d2 = 1;
  }
  if (d1 > 9) {
    d1 = 1;
    d2 = 0;
    exponent += 1;
  }
  const band = (d: number) => BAND_COLORS[Math.max(0, Math.min(9, d))]!;
  const mult = BAND_COLORS[Math.max(0, Math.min(9, multiplier))]!;
  const colors = [band(d1).hex, band(d2).hex, mult.hex, '#d4af37'];
  const colorsFa = [band(d1).name, band(d2).name, mult.name, 'gold'];
  return {
    digits: [d1, d2],
    multiplier,
    colors,
    colorsFa,
    text: `${d1} ${d2} × 10^${multiplier}`,
  };
}

export function componentDockLabel(kind: CircuitComponentKind): string {
  return COMPONENT_DISPLAY_NAMES[kind];
}

// ---------------------------------------------------------------------------
// Netlist construction
// ---------------------------------------------------------------------------

class UnionFind {
  private parent: Map<string, string>;
  constructor(vertices: readonly string[]) {
    this.parent = new Map(vertices.map((v) => [v, v]));
  }
  find(v: string): string {
    const p = this.parent.get(v);
    if (p === undefined) {
      this.parent.set(v, v);
      return v;
    }
    let root = v;
    while ((this.parent.get(root) ?? root) !== root) {
      root = this.parent.get(root)!;
    }
    let cur = v;
    while (cur !== root) {
      const next = this.parent.get(cur) ?? root;
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a: string, b: string): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent.set(rb, ra);
    return true;
  }
  same(a: string, b: string): boolean {
    return this.find(a) === this.find(b);
  }
  has(v: string): boolean {
    return this.parent.has(v);
  }
}

export interface NetlistComponent {
  readonly id: string;
  readonly kind: string;
  readonly params: Record<string, number>;
  readonly terminals: Readonly<Record<string, string>>; // name -> vertex id
  readonly internalNode: string | null;
  readonly positiveVertex: string | null;
  readonly negativeVertex: string | null;
  readonly seriesResistance: number;
}

export interface NetlistWire {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly resistive: boolean;
  readonly resistanceOhm: number;
}

export interface Netlist {
  readonly components: readonly NetlistComponent[];
  readonly wires: readonly NetlistWire[];
  readonly vertices: readonly string[];
  readonly netOf: (vertex: string) => string;
  readonly nets: readonly string[];
  readonly referenceNet: string;
  readonly referenceLabel: string;
  readonly floating: readonly string[];
  readonly diagnostics: readonly string[];
  readonly maxUnknowns: number;
}

function wireLength(wire: CircuitWireIR, components: readonly CircuitComponentIR[]): number {
  const positions = new Map<string, [number, number, number]>();
  for (const comp of components) {
    const names = terminalNamesFor(comp.kind);
    const spread = 0.5;
    names.forEach((name, idx) => {
      const t = names.length > 1 ? (idx === 0 ? -spread : spread) : 0;
      positions.set(terminalId(comp.id, name), [
        comp.position[0] + t,
        comp.position[1],
        comp.position[2],
      ]);
    });
  }
  const from = positions.get(wire.from);
  const to = positions.get(wire.to);
  if (!from || !to) return 0;
  const path: [number, number, number][] = [from, ...wire.waypoints, to];
  let length = 0;
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i]!;
    const b = path[i + 1]!;
    length += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return length;
}

export function buildNetlist(doc: SceneDocument): Netlist {
  const cfg = ELECTRICITY_CONFIG.solver;
  const circuit = doc.electricity?.circuit;
  const diagnostics: string[] = [];
  const components = circuit?.components ?? [];
  const wires = circuit?.wires ?? [];
  const vertices: string[] = [];
  for (const comp of components) {
    for (const name of terminalNamesFor(comp.kind)) {
      vertices.push(terminalId(comp.id, name));
    }
  }
  const uf = new UnionFind(vertices);
  const sourceComponents = components.filter((c) => isVoltageSource(c.kind));
  const resistiveWires: NetlistWire[] = [];

  const wouldShortSource = (a: string, b: string): boolean => {
    const ra = uf.find(a);
    const rb = uf.find(b);
    if (ra === rb) return false;
    for (const src of sourceComponents) {
      const p = terminalId(src.id, 'pos');
      const n = terminalId(src.id, 'neg');
      if (!uf.has(p) || !uf.has(n)) continue;
      const rp = uf.find(p);
      const rn = uf.find(n);
      const mp = rp === ra || rp === rb ? ra : rp;
      const mn = rn === ra || rn === rb ? ra : rn;
      if (mp === mn) return true;
    }
    return false;
  };

  for (const wire of wires) {
    const fromValid = uf.has(wire.from);
    const toValid = uf.has(wire.to);
    if (!fromValid || !toValid) {
      diagnostics.push(`wire-invalid:${wire.id}`);
      continue;
    }
    if (wire.from === wire.to) {
      diagnostics.push(`wire-loop:${wire.id}`);
      continue;
    }
    const resistiveMode = circuit?.wireResistance === true;
    if (resistiveMode) {
      const length = wireLength(wire, components);
      const r = Math.max(cfg.wireFloorOhm, cfg.wireResistancePerMetre * length);
      resistiveWires.push({
        id: wire.id,
        from: wire.from,
        to: wire.to,
        resistive: true,
        resistanceOhm: r,
      });
      continue;
    }
    if (wouldShortSource(wire.from, wire.to)) {
      resistiveWires.push({
        id: wire.id,
        from: wire.from,
        to: wire.to,
        resistive: true,
        resistanceOhm: cfg.wireFloorOhm,
      });
      diagnostics.push(`wire-floor:${wire.id}`);
      continue;
    }
    uf.union(wire.from, wire.to);
  }

  // Determine nets from terminals (before internal nodes).
  const netByVertex = new Map<string, string>();
  const nets: string[] = [];
  for (const vertex of vertices) {
    const root = uf.find(vertex);
    if (!netByVertex.has(root)) {
      const name = `net-${nets.length}`;
      netByVertex.set(root, name);
      nets.push(name);
    }
    netByVertex.set(vertex, netByVertex.get(root)!);
  }
  const netForVertex = (vertex: string): string => {
    const root = uf.find(vertex);
    let net = netByVertex.get(root);
    if (!net) {
      net = `net-${nets.length}`;
      netByVertex.set(root, net);
      nets.push(net);
    }
    return net;
  };

  // Detect parallel ideal voltage sources (same nets) and add floor to later ones.
  const idealPairs = new Set<string>();
  const needsSeriesFloor = new Set<string>();
  for (const src of sourceComponents) {
    const pNet = netForVertex(terminalId(src.id, 'pos'));
    const nNet = netForVertex(terminalId(src.id, 'neg'));
    const rint = src.params.internalResistance ?? 0;
    if (pNet === nNet) {
      needsSeriesFloor.add(src.id);
      diagnostics.push(`source-shorted:${src.id}`);
      continue;
    }
    if (rint <= 0) {
      const key = [pNet, nNet].sort().join('|');
      if (idealPairs.has(key)) {
        needsSeriesFloor.add(src.id);
        diagnostics.push(`source-parallel-floor:${src.id}`);
      } else {
        idealPairs.add(key);
      }
    }
  }

  const netComponents: NetlistComponent[] = components.map((comp) => {
    const names = terminalNamesFor(comp.kind);
    const terminals: Record<string, string> = {};
    for (const name of names) {
      terminals[name] = terminalId(comp.id, name);
    }
    const params = normalizedParams(comp.kind, comp.params);
    let internalNode: string | null = null;
    let positiveVertex: string | null = null;
    let negativeVertex: string | null = null;
    let seriesResistance = 0;
    if (isVoltageSource(comp.kind)) {
      const rint = Math.max(0, params.internalResistance ?? 0);
      const needsInternal = rint > 0 || needsSeriesFloor.has(comp.id);
      if (needsInternal) {
        internalNode = `${comp.id}:__int__`;
        vertices.push(internalNode);
        netForVertex(internalNode);
        seriesResistance = rint > 0 ? rint : cfg.wireFloorOhm;
      }
      positiveVertex = terminals.pos ?? null;
      negativeVertex = terminals.neg ?? null;
    }
    return {
      id: comp.id,
      kind: comp.kind,
      params,
      terminals,
      internalNode,
      positiveVertex,
      negativeVertex,
      seriesResistance,
    };
  });

  // Ground / reference selection.
  const groundComponents = netComponents.filter((c) => c.kind === 'ground');
  let referenceNet: string | null = null;
  let referenceLabel = 'node-0';
  if (groundComponents.length > 0) {
    referenceNet = netForVertex(groundComponents[0]!.terminals.gnd!);
    referenceLabel = `ground:${groundComponents[0]!.id}`;
    for (let i = 1; i < groundComponents.length; i += 1) {
      const gNet = netForVertex(groundComponents[i]!.terminals.gnd!);
      if (gNet !== referenceNet) diagnostics.push(`extra-ground:${groundComponents[i]!.id}`);
    }
  } else {
    const battery = netComponents.find((c) => c.kind === 'battery');
    if (battery) {
      referenceNet = netForVertex(battery.terminals.neg!);
      referenceLabel = `battery-:${battery.id}`;
    } else if (netComponents.length > 0) {
      const first = netComponents[0]!;
      const name = terminalNamesFor(first.kind)[0]!;
      referenceNet = netForVertex(first.terminals[name]!);
      referenceLabel = `${first.id}:${name}`;
    } else {
      referenceNet = nets[0] ?? 'net-0';
    }
  }
  if (!nets.includes(referenceNet)) {
    // Ensure reference net exists even for empty circuit.
    nets.push(referenceNet);
  }

  // Connectivity / floating detection via component branches + resistive wires.
  const adjacency = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    if (a === b) return;
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a)!.add(b);
    adjacency.get(b)!.add(a);
  };
  for (const comp of netComponents) {
    const names = terminalNamesFor(comp.kind);
    if (comp.kind === 'ground') continue;
    if (isVoltageSource(comp.kind)) {
      const nPos = netForVertex(comp.terminals.pos!);
      const nNeg = netForVertex(comp.terminals.neg!);
      if (comp.internalNode) {
        const nInt = netForVertex(comp.internalNode);
        addEdge(nPos, nInt);
        addEdge(nInt, nNeg);
      } else {
        addEdge(nPos, nNeg);
      }
    } else if (names.length >= 2) {
      const a = netForVertex(comp.terminals[names[0]!]!);
      const b = netForVertex(comp.terminals[names[1]!]!);
      addEdge(a, b);
    }
  }
  for (const w of resistiveWires) {
    addEdge(netForVertex(w.from), netForVertex(w.to));
  }
  const connected = new Set<string>();
  const queue: string[] = [referenceNet];
  connected.add(referenceNet);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of adjacency.get(current) ?? []) {
      if (!connected.has(next)) {
        connected.add(next);
        queue.push(next);
      }
    }
  }
  const floating: string[] = [];
  for (const net of nets) {
    if (net !== referenceNet && !connected.has(net)) floating.push(net);
  }

  const maxUnknowns = ELECTRICITY_CONFIG.solver.maxUnknowns;
  return {
    components: netComponents,
    wires: resistiveWires,
    vertices,
    netOf: (vertex: string) => netForVertex(vertex),
    nets,
    referenceNet,
    referenceLabel,
    floating,
    diagnostics,
    maxUnknowns,
  };
}

/** Potential at a wire endpoint; used for display. */
export function netIdOfTerminal(netlist: Netlist, terminal: string): string {
  return netlist.netOf(terminal);
}
