import { ELECTRICITY_CONFIG } from '../../config/electricity';
import { buildNetlist, terminalNamesFor, type Netlist, type NetlistComponent } from './components';
import type { SceneDocument } from '../ir';

export interface ComponentReading {
  readonly id: string;
  readonly kind: string;
  readonly voltageV: number;
  readonly currentA: number;
  readonly powerW: number;
  readonly storedEnergyJ: number;
  readonly resistanceOhm?: number;
  readonly brightness?: number;
  readonly lit?: boolean;
  readonly blocked?: boolean;
  readonly fuseBlown?: boolean;
  readonly i2t?: number;
  readonly lampHeat?: number;
  readonly omega?: number;
  readonly angleRad?: number;
  readonly emfV?: number;
  readonly torqueNm?: number;
  readonly deliveredCurrentA?: number;
  readonly internalHeatW?: number;
  readonly internalResistanceOhm?: number;
  readonly mechanicalPowerW?: number;
  readonly forwardVoltage?: number;
}

export interface CircuitSnapshot {
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly readings: Record<string, ComponentReading>;
  readonly netVoltages: Record<string, number>;
  readonly terminalVoltages: Record<string, number>;
  readonly floating: readonly string[];
  readonly diagnostics: readonly string[];
  readonly referenceLabel: string;
  readonly sourcePowerW: number;
  readonly dissipatedPowerW: number;
  readonly storedEnergyJ: number;
  readonly kclResidualA: number;
  readonly kvlResidualV: number;
  readonly iterations: number;
  readonly unknownCount: number;
  readonly blownFuses: readonly string[];
  readonly nonFinite: boolean;
  readonly solveMs: number;
  readonly error: string | null;
}

interface CapState {
  vPrev: number;
  iPrev: number;
  useEuler: boolean;
}
interface IndState {
  iPrev: number;
  vPrev: number;
  useEuler: boolean;
}
interface LampState {
  heat: number;
}
interface FuseState {
  i2t: number;
  blown: boolean;
}
interface MotorState {
  omega: number;
  angle: number;
}
interface LedState {
  on: boolean;
}

function safeG(r: number): number {
  return 1 / Math.max(1e-12, r);
}

export class CircuitSimulator {
  private doc: SceneDocument;
  private netlist: Netlist;
  private nodeIndex = new Map<string, number>();
  private sourceIdx = new Map<string, number>();
  private unknownCount = 0;
  private A = new Float64Array(ELECTRICITY_CONFIG.solver.maxUnknowns ** 2);
  private z = new Float64Array(ELECTRICITY_CONFIG.solver.maxUnknowns);
  private solution = new Float64Array(ELECTRICITY_CONFIG.solver.maxUnknowns);
  private netVoltages = new Map<string, number>();
  private capStates = new Map<string, CapState>();
  private indStates = new Map<string, IndState>();
  private lampStates = new Map<string, LampState>();
  private fuseStates = new Map<string, FuseState>();
  private motorStates = new Map<string, MotorState>();
  private ledStates = new Map<string, LedState>();
  private timeSec = 0;
  private stepIndex = 0;
  private forceEulerNext = true;
  private topologySignature = '';
  private lastSnapshot: CircuitSnapshot | null = null;
  private lastGoodNetVoltages = new Map<string, number>();
  private solveEvents: string[] = [];

  constructor(doc: SceneDocument) {
    this.doc = doc;
    this.netlist = buildNetlist(doc);
    this.topologySignature = this.signatureOf(doc);
    this.buildTopology();
    this.initStates();
    this.lastSnapshot = this.solveOnce(0, false);
  }

  get netlistNow(): Netlist {
    return this.netlist;
  }

  get timeNow(): number {
    return this.timeSec;
  }

  get stepNow(): number {
    return this.stepIndex;
  }

  private signatureOf(doc: SceneDocument): string {
    const c = doc.electricity?.circuit;
    if (!c) return '';
    const comps = c.components
      .map((comp) => {
        if (comp.kind === 'switch') return `${comp.id}:switch:${comp.params.closed ? 1 : 0}`;
        if (comp.kind === 'ground') return `${comp.id}:ground`;
        return `${comp.id}:${comp.kind}`;
      })
      .join('|');
    const wires = c.wires.map((w) => `${w.id}:${w.from}>${w.to}`).join('|');
    return `${comps}#${wires}#${c.wireResistance ? 1 : 0}`;
  }

  private buildTopology(): void {
    const cfg = ELECTRICITY_CONFIG.solver;
    this.nodeIndex.clear();
    this.sourceIdx.clear();
    let next = 0;
    for (const net of this.netlist.nets) {
      if (net !== this.netlist.referenceNet) {
        this.nodeIndex.set(net, next);
        next += 1;
      }
    }
    for (const comp of this.netlist.components) {
      if (comp.kind === 'battery' || comp.kind === 'acSource') {
        this.sourceIdx.set(comp.id, next);
        next += 1;
      }
    }
    this.unknownCount = next;
    void cfg;
  }

  private initStates(): void {
    const circuit = this.doc.electricity?.circuit;
    const comps = circuit?.components ?? [];
    for (const comp of comps) {
      const params = comp.params;
      if (comp.kind === 'capacitor') {
        this.capStates.set(comp.id, {
          vPrev: params.initialVoltage ?? 0,
          iPrev: 0,
          useEuler: true,
        });
      } else if (comp.kind === 'inductor') {
        this.indStates.set(comp.id, {
          iPrev: params.initialCurrent ?? 0,
          vPrev: 0,
          useEuler: true,
        });
      } else if (comp.kind === 'lamp') {
        this.lampStates.set(comp.id, { heat: 0 });
      } else if (comp.kind === 'fuse') {
        this.fuseStates.set(comp.id, { i2t: 0, blown: false });
      } else if (comp.kind === 'motor') {
        this.motorStates.set(comp.id, { omega: 0, angle: 0 });
      } else if (comp.kind === 'generator') {
        this.motorStates.set(comp.id, {
          omega: params.driveSpeed ?? 100,
          angle: 0,
        });
      } else if (comp.kind === 'led') {
        this.ledStates.set(comp.id, { on: false });
      }
    }
  }

  /** Rebuild netlist/params while preserving transient states for surviving components. */
  updateDocument(doc: SceneDocument): void {
    const before = this.topologySignature;
    this.doc = doc;
    const nextSig = this.signatureOf(doc);
    this.netlist = buildNetlist(doc);
    this.buildTopology();
    const ids = new Set((doc.electricity?.circuit?.components ?? []).map((c) => c.id));
    for (const map of [
      this.capStates,
      this.indStates,
      this.lampStates,
      this.fuseStates,
      this.motorStates,
      this.ledStates,
    ] as Map<string, unknown>[]) {
      for (const key of [...map.keys()]) {
        if (!ids.has(key)) map.delete(key);
      }
    }
    for (const comp of doc.electricity?.circuit?.components ?? []) {
      if (comp.kind === 'capacitor' && !this.capStates.has(comp.id)) {
        this.capStates.set(comp.id, {
          vPrev: comp.params.initialVoltage ?? 0,
          iPrev: 0,
          useEuler: true,
        });
      } else if (comp.kind === 'inductor' && !this.indStates.has(comp.id)) {
        this.indStates.set(comp.id, {
          iPrev: comp.params.initialCurrent ?? 0,
          vPrev: 0,
          useEuler: true,
        });
      } else if (comp.kind === 'lamp' && !this.lampStates.has(comp.id)) {
        this.lampStates.set(comp.id, { heat: 0 });
      } else if (comp.kind === 'fuse' && !this.fuseStates.has(comp.id)) {
        this.fuseStates.set(comp.id, { i2t: 0, blown: false });
      } else if (comp.kind === 'motor' && !this.motorStates.has(comp.id)) {
        this.motorStates.set(comp.id, { omega: 0, angle: 0 });
      } else if (comp.kind === 'generator' && !this.motorStates.has(comp.id)) {
        this.motorStates.set(comp.id, {
          omega: comp.params.driveSpeed ?? 100,
          angle: 0,
        });
      } else if (comp.kind === 'led' && !this.ledStates.has(comp.id)) {
        this.ledStates.set(comp.id, { on: false });
      } else if (comp.kind === 'generator') {
        const st = this.motorStates.get(comp.id);
        if (st) st.omega = comp.params.driveSpeed ?? st.omega;
      }
    }
    this.topologySignature = nextSig;
    if (before !== nextSig) {
      this.forceEulerNext = true;
    }
    this.lastSnapshot = this.solveOnce(0, false);
  }

  resetFuse(componentId: string): boolean {
    const st = this.fuseStates.get(componentId);
    if (!st) return false;
    st.blown = false;
    st.i2t = 0;
    this.forceEulerNext = true;
    this.lastSnapshot = this.solveOnce(0, false);
    return true;
  }

  private setNetVoltage(net: string, value: number): void {
    this.netVoltages.set(net, value);
  }

  private netV(net: string | undefined): number {
    if (!net) return 0;
    if (net === this.netlist.referenceNet) return 0;
    const idx = this.nodeIndex.get(net);
    if (idx === undefined) return 0;
    return this.solution[idx] ?? 0;
  }

  private vertexNet(vertex: string | undefined): string | undefined {
    if (!vertex) return undefined;
    return this.netlist.netOf(vertex);
  }

  private terminalVoltage(comp: NetlistComponent, name: string): number {
    const vertex = comp.terminals[name];
    if (!vertex) return 0;
    return this.netV(this.vertexNet(vertex));
  }

  private stampG(aNet: string | undefined, bNet: string | undefined, g: number): void {
    if (!aNet || !bNet || aNet === bNet || !Number.isFinite(g)) return;
    const n = this.unknownCount;
    const a = this.nodeIndex.get(aNet);
    const b = this.nodeIndex.get(bNet);
    if (a !== undefined) this.A[a * n + a] = (this.A[a * n + a] ?? 0) + g;
    if (b !== undefined) this.A[b * n + b] = (this.A[b * n + b] ?? 0) + g;
    if (a !== undefined && b !== undefined) {
      this.A[a * n + b] = (this.A[a * n + b] ?? 0) - g;
      this.A[b * n + a] = (this.A[b * n + a] ?? 0) - g;
    }
  }

  /** Branch current from aNet to bNet = g*(Va - Vb) + bias. */
  private stampBranch(
    aNet: string | undefined,
    bNet: string | undefined,
    g: number,
    bias: number,
  ): void {
    this.stampG(aNet, bNet, g);
    const a = aNet ? this.nodeIndex.get(aNet) : undefined;
    const b = bNet ? this.nodeIndex.get(bNet) : undefined;
    if (bias !== 0) {
      if (a !== undefined) this.z[a] = (this.z[a] ?? 0) - bias;
      if (b !== undefined) this.z[b] = (this.z[b] ?? 0) + bias;
    }
  }

  private stampVoltageSource(
    pNet: string | undefined,
    nNet: string | undefined,
    emf: number,
    sourceId: string,
  ): void {
    if (!pNet || !nNet || pNet === nNet) return;
    const n = this.unknownCount;
    const row = this.sourceIdx.get(sourceId);
    if (row === undefined) return;
    const p = this.nodeIndex.get(pNet);
    const nn = this.nodeIndex.get(nNet);
    if (p !== undefined) {
      this.A[p * n + row] = (this.A[p * n + row] ?? 0) + 1;
      this.A[row * n + p] = (this.A[row * n + p] ?? 0) + 1;
    }
    if (nn !== undefined) {
      this.A[nn * n + row] = (this.A[nn * n + row] ?? 0) - 1;
      this.A[row * n + nn] = (this.A[row * n + nn] ?? 0) - 1;
    }
    this.z[row] = emf;
  }

  private sourceEmf(comp: NetlistComponent, time: number): number {
    if (comp.kind === 'battery') return comp.params.voltage ?? 0;
    const amp = comp.params.amplitude ?? 0;
    const freq = comp.params.frequency ?? 50;
    const phase = comp.params.phase ?? 0;
    return amp * Math.sin(2 * Math.PI * freq * time + phase);
  }

  private lampResistance(comp: NetlistComponent): number {
    const cfg = ELECTRICITY_CONFIG.solver;
    const ratedV = comp.params.ratedVoltage ?? 6;
    const ratedP = Math.max(1e-6, comp.params.ratedPower ?? 3);
    const ratedR = (ratedV * ratedV) / ratedP;
    const heat = this.lampStates.get(comp.id)?.heat ?? 0;
    const clamped = Math.max(0, Math.min(4, heat));
    return ratedR * (cfg.lampColdRatio + (1 - cfg.lampColdRatio) * clamped);
  }

  private ledState(comp: NetlistComponent): boolean {
    this.ledStates.get(comp.id);
    return this.ledStates.get(comp.id)?.on ?? false;
  }

  private solveLinear(n: number): boolean {
    const A = this.A;
    const z = this.z;
    if (n <= 0) {
      this.solution.fill(0);
      return true;
    }
    let maxAbs = 0;
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const v = Math.abs(A[i * n + j] ?? 0);
        if (v > maxAbs) maxAbs = v;
      }
    }
    if (maxAbs === 0 || !Number.isFinite(maxAbs)) return false;
    const tol = ELECTRICITY_CONFIG.solver.pivotTolerance * maxAbs;
    for (let k = 0; k < n; k += 1) {
      let pivotRow = k;
      let pivotAbs = Math.abs(A[k * n + k] ?? 0);
      for (let i = k + 1; i < n; i += 1) {
        const v = Math.abs(A[i * n + k] ?? 0);
        if (v > pivotAbs) {
          pivotAbs = v;
          pivotRow = i;
        }
      }
      if (!Number.isFinite(pivotAbs) || pivotAbs < tol) return false;
      if (pivotRow !== k) {
        for (let j = 0; j < n; j += 1) {
          const tmp = A[k * n + j] ?? 0;
          A[k * n + j] = A[pivotRow * n + j] ?? 0;
          A[pivotRow * n + j] = tmp;
        }
        const tz = z[k] ?? 0;
        z[k] = z[pivotRow] ?? 0;
        z[pivotRow] = tz;
      }
      const pivot = A[k * n + k] ?? 0;
      for (let i = k + 1; i < n; i += 1) {
        const factor = (A[i * n + k] ?? 0) / pivot;
        if (factor === 0) continue;
        A[i * n + k] = 0;
        for (let j = k + 1; j < n; j += 1) {
          A[i * n + j] = (A[i * n + j] ?? 0) - factor * (A[k * n + j] ?? 0);
        }
        z[i] = (z[i] ?? 0) - factor * (z[k] ?? 0);
      }
    }
    for (let i = n - 1; i >= 0; i -= 1) {
      let sum = z[i] ?? 0;
      for (let j = i + 1; j < n; j += 1) {
        sum -= (A[i * n + j] ?? 0) * (this.solution[j] ?? 0);
      }
      const value = sum / (A[i * n + i] ?? 1);
      if (!Number.isFinite(value)) return false;
      this.solution[i] = value;
    }
    for (let i = 0; i < n; i += 1) {
      if (!Number.isFinite(this.solution[i] ?? 0)) return false;
    }
    return true;
  }

  private stampNetwork(timeSec: number, dtSub: number, _euler: boolean): void {
    const n = this.unknownCount;
    const cfg = ELECTRICITY_CONFIG.solver;
    this.A.fill(0, 0, n * n);
    this.z.fill(0, 0, n);
    for (const comp of this.netlist.components) {
      const params = comp.params;
      const aName = terminalNamesFor(comp.kind)[0]!;
      const bName = terminalNamesFor(comp.kind)[1];
      const aNet = bName ? this.vertexNet(comp.terminals[aName]) : undefined;
      const bNet = bName ? this.vertexNet(comp.terminals[bName]) : undefined;
      if (comp.kind === 'battery' || comp.kind === 'acSource') {
        const posNet = this.vertexNet(comp.terminals.pos);
        const negNet = this.vertexNet(comp.terminals.neg);
        const emf = this.sourceEmf(comp, timeSec);
        if (comp.internalNode) {
          const intNet = this.vertexNet(comp.internalNode);
          this.stampG(intNet, posNet, safeG(comp.seriesResistance));
          this.stampVoltageSource(intNet, negNet, emf, comp.id);
        } else {
          this.stampVoltageSource(posNet, negNet, emf, comp.id);
        }
      } else if (comp.kind === 'resistor' || comp.kind === 'voltmeter' || comp.kind === 'ammeter') {
        const r =
          comp.kind === 'resistor'
            ? Math.max(1e-3, params.resistance ?? 100)
            : comp.kind === 'voltmeter'
              ? cfg.voltmeterResistance
              : cfg.ammeterResistance;
        this.stampBranch(aNet, bNet, safeG(r), 0);
      } else if (comp.kind === 'switch') {
        const closed = (params.closed ?? 0) > 0.5;
        const r = closed ? cfg.switchResistanceClosed : cfg.switchResistanceOpen;
        this.stampBranch(aNet, bNet, safeG(r), 0);
      } else if (comp.kind === 'capacitor') {
        const state = this.capStates.get(comp.id);
        const C = Math.max(1e-15, params.capacitance ?? 1e-4);
        if (state) {
          const useEuler = state.useEuler;
          const G = useEuler ? C / dtSub : (2 * C) / dtSub;
          const Ieq = useEuler ? G * state.vPrev : G * state.vPrev + state.iPrev;
          this.stampBranch(aNet, bNet, G, -Ieq);
        }
      } else if (comp.kind === 'inductor') {
        const state = this.indStates.get(comp.id);
        const L = Math.max(1e-12, params.inductance ?? 0.01);
        if (state) {
          const useEuler = state.useEuler;
          const G = useEuler ? dtSub / L : dtSub / (2 * L);
          const Ihist = useEuler ? state.iPrev : state.iPrev + G * state.vPrev;
          this.stampBranch(aNet, bNet, G, Ihist);
        }
      } else if (comp.kind === 'led') {
        const on = this.ledState(comp);
        if (on) {
          const rs = Math.max(0.1, params.seriesResistance ?? 5);
          const vf = params.forwardVoltage ?? 2;
          const G = 1 / rs;
          this.stampBranch(aNet, bNet, G, -G * vf);
        } else {
          this.stampBranch(aNet, bNet, cfg.ledLeakageS, 0);
        }
      } else if (comp.kind === 'lamp') {
        this.stampBranch(aNet, bNet, safeG(this.lampResistance(comp)), 0);
      } else if (comp.kind === 'fuse') {
        const st = this.fuseStates.get(comp.id);
        if (!st?.blown) {
          this.stampBranch(aNet, bNet, safeG(cfg.fuseResistanceOhm), 0);
        }
      } else if (comp.kind === 'motor') {
        const st = this.motorStates.get(comp.id);
        const ra = Math.max(0.01, params.armatureResistance ?? 2);
        const ke = params.ke ?? 0.05;
        const e = ke * (st?.omega ?? 0);
        this.stampBranch(aNet, bNet, 1 / ra, -(e / ra));
      } else if (comp.kind === 'generator') {
        const ra = Math.max(0.01, params.armatureResistance ?? 2);
        const ke = params.ke ?? 0.05;
        const drive = params.driveSpeed ?? 100;
        const e = ke * drive;
        this.stampBranch(aNet, bNet, 1 / ra, -(e / ra));
      } else if (comp.kind === 'ground') {
        // reference marker only
      }
      void aName;
    }
    // Resistive/floor wires
    for (const wire of this.netlist.wires) {
      const aNet = this.netlist.netOf(wire.from);
      const bNet = this.netlist.netOf(wire.to);
      this.stampBranch(aNet, bNet, safeG(wire.resistanceOhm), 0);
    }
    // gmin from every non-reference node to reference
    const gmin = cfg.gmin;
    for (let i = 0; i < n; i += 1) {
      this.A[i * n + i] = (this.A[i * n + i] ?? 0) + gmin;
    }
  }

  private ledVoltages(): Map<string, number> {
    const out = new Map<string, number>();
    for (const comp of this.netlist.components) {
      if (comp.kind !== 'led') continue;
      const a = this.terminalVoltage(comp, 'a');
      const b = this.terminalVoltage(comp, 'b');
      out.set(comp.id, a - b);
    }
    return out;
  }

  private solveOnce(dtSub: number, updateStates: boolean): CircuitSnapshot {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const cfg = ELECTRICITY_CONFIG.solver;
    const circuit = this.doc.electricity?.circuit;
    const comps = circuit?.components ?? [];
    let error: string | null = null;
    if (comps.length > cfg.maxComponents) {
      error = `component-limit:${comps.length}>${cfg.maxComponents}`;
    }
    if (this.unknownCount > cfg.maxUnknowns) {
      error = `unknown-limit:${this.unknownCount}>${cfg.maxUnknowns}`;
    }
    if (error) {
      const base = this.lastSnapshot;
      return {
        ...(base ?? {
          stepIndex: this.stepIndex,
          timeSec: this.timeSec,
          readings: {},
          netVoltages: {},
          terminalVoltages: {},
          floating: [],
          diagnostics: [],
          referenceLabel: this.netlist.referenceLabel,
          sourcePowerW: 0,
          dissipatedPowerW: 0,
          storedEnergyJ: 0,
          kclResidualA: 0,
          kvlResidualV: 0,
          iterations: 0,
          unknownCount: this.unknownCount,
          blownFuses: [],
          nonFinite: false,
          solveMs: 0,
          error: null,
        }),
        error,
        stepIndex: this.stepIndex,
        timeSec: this.timeSec,
      };
    }
    let solved = false;
    let iterations = 0;
    const maxIter = cfg.maxLedIterations;
    const hasLed = this.netlist.components.some((c) => c.kind === 'led');
    for (let iter = 0; iter < (hasLed ? maxIter : 1); iter += 1) {
      iterations = iter + 1;
      this.stampNetwork(this.timeSec + dtSub * 0.5, Math.max(1e-9, dtSub), false);
      solved = this.solveLinear(this.unknownCount);
      if (!solved) break;
      // record net voltages
      this.netVoltages.clear();
      for (const net of this.netlist.nets) {
        if (net === this.netlist.referenceNet) this.setNetVoltage(net, 0);
        else {
          const idx = this.nodeIndex.get(net);
          this.setNetVoltage(net, idx === undefined ? 0 : (this.solution[idx] ?? 0));
        }
      }
      if (!hasLed) break;
      const voltages = this.ledVoltages();
      let changed = false;
      const nextStates = new Map<string, boolean>();
      for (const comp of this.netlist.components) {
        if (comp.kind !== 'led') continue;
        const prev = this.ledStates.get(comp.id)?.on ?? false;
        const v = voltages.get(comp.id) ?? 0;
        const vf = comp.params.forwardVoltage ?? 2;
        const next = prev ? v > vf * 0.95 : v >= vf;
        nextStates.set(comp.id, next);
        if (next !== prev) changed = true;
      }
      if (!changed) {
        break;
      }
      for (const [id, on] of nextStates) this.ledStates.set(id, { on });
    }
    if (!solved) {
      // Try gmin-augmented resolve once.
      const n = this.unknownCount;
      for (let i = 0; i < n; i += 1) this.A[i * n + i] = (this.A[i * n + i] ?? 0) + 1e-9;
      solved = this.solveLinear(n);
      if (!solved) {
        const base = this.lastSnapshot;
        const fallback = base
          ? {
              ...base,
              stepIndex: this.stepIndex,
              timeSec: this.timeSec,
              diagnostics: [...base.diagnostics, 'singular-resolve-frozen'],
              error: 'singular',
              nonFinite: false,
              solveMs:
                (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started,
            }
          : null;
        if (fallback) return fallback;
        return {
          stepIndex: this.stepIndex,
          timeSec: this.timeSec,
          readings: {},
          netVoltages: {},
          terminalVoltages: {},
          floating: [...this.netlist.floating],
          diagnostics: [...this.netlist.diagnostics, 'singular-resolve-frozen'],
          referenceLabel: this.netlist.referenceLabel,
          sourcePowerW: 0,
          dissipatedPowerW: 0,
          storedEnergyJ: 0,
          kclResidualA: 0,
          kvlResidualV: 0,
          iterations,
          unknownCount: this.unknownCount,
          blownFuses: [],
          nonFinite: false,
          solveMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started,
          error: 'singular',
        };
      }
      this.netVoltages.clear();
      for (const net of this.netlist.nets) {
        if (net === this.netlist.referenceNet) this.setNetVoltage(net, 0);
        else {
          const idx = this.nodeIndex.get(net);
          this.setNetVoltage(net, idx === undefined ? 0 : (this.solution[idx] ?? 0));
        }
      }
    }

    // Build snapshot readings and evaluate branch currents.
    const readings: Record<string, ComponentReading> = {};
    const terminalVoltages: Record<string, number> = {};
    for (const comp of this.netlist.components) {
      for (const [, vertex] of Object.entries(comp.terminals)) {
        terminalVoltages[vertex] = this.netV(this.vertexNet(vertex));
      }
    }
    let sourcePowerW = 0;
    let dissipatedPowerW = 0;
    let storedEnergyJ = 0;
    const blownFuses: string[] = [];
    const netKcl = new Map<string, number>();
    const addKcl = (net: string | undefined, current: number) => {
      if (!net) return;
      netKcl.set(net, (netKcl.get(net) ?? 0) + current);
    };
    let kvlResidualV = 0;
    let nonFinite = false;
    const stateUpdates: (() => void)[] = [];

    for (const comp of this.netlist.components) {
      const params = comp.params;
      const aName = terminalNamesFor(comp.kind)[0]!;
      const bName = terminalNamesFor(comp.kind)[1];
      const aNet = bName ? this.vertexNet(comp.terminals[aName]) : undefined;
      const bNet = bName ? this.vertexNet(comp.terminals[bName]) : undefined;
      const va = aNet ? this.netV(aNet) : 0;
      const vb = bNet ? this.netV(bNet) : 0;
      let reading: ComponentReading;
      if (comp.kind === 'battery' || comp.kind === 'acSource') {
        const posNet = this.vertexNet(comp.terminals.pos);
        const negNet = this.vertexNet(comp.terminals.neg);
        const vPos = this.netV(posNet);
        const vNeg = this.netV(negNet);
        const emf = this.sourceEmf(comp, this.timeSec + dtSub * 0.5);
        const row = this.sourceIdx.get(comp.id)!;
        const j = this.solution[row] ?? 0;
        const delivered = -j;
        let internalHeat = 0;
        if (comp.internalNode) {
          const intNet = this.vertexNet(comp.internalNode);
          const vInt = this.netV(intNet);
          const intCurrent = (vInt - vPos) / Math.max(1e-9, comp.seriesResistance);
          internalHeat = intCurrent * intCurrent * comp.seriesResistance;
          addKcl(intNet, j + intCurrent);
          addKcl(posNet, -intCurrent);
          addKcl(negNet, -j);
        } else {
          addKcl(posNet, j);
          addKcl(negNet, -j);
        }
        const vTerminal = vPos - vNeg;
        const pDelivered = vTerminal * delivered;
        sourcePowerW += pDelivered;
        dissipatedPowerW += internalHeat;
        const sourceDrop = comp.internalNode
          ? this.netV(this.vertexNet(comp.internalNode)) - vNeg
          : vPos - vNeg;
        kvlResidualV = Math.max(kvlResidualV, Math.abs(sourceDrop - emf));
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: vTerminal,
          currentA: delivered,
          deliveredCurrentA: delivered,
          powerW: pDelivered,
          storedEnergyJ: 0,
          emfV: emf,
          internalHeatW: internalHeat,
          internalResistanceOhm: comp.seriesResistance,
        };
      } else if (
        comp.kind === 'resistor' ||
        comp.kind === 'voltmeter' ||
        comp.kind === 'ammeter' ||
        comp.kind === 'switch'
      ) {
        const r =
          comp.kind === 'resistor'
            ? Math.max(1e-3, params.resistance ?? 100)
            : comp.kind === 'voltmeter'
              ? cfg.voltmeterResistance
              : comp.kind === 'ammeter'
                ? cfg.ammeterResistance
                : (params.closed ?? 0) > 0.5
                  ? cfg.switchResistanceClosed
                  : cfg.switchResistanceOpen;
        const i = (va - vb) / Math.max(1e-9, r);
        const p = (va - vb) * i;
        addKcl(aNet, i);
        addKcl(bNet, -i);
        if (comp.kind === 'resistor' || comp.kind === 'ammeter') dissipatedPowerW += Math.abs(p);
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: va - vb,
          currentA: i,
          powerW: p,
          storedEnergyJ: 0,
          resistanceOhm: r,
        };
      } else if (comp.kind === 'capacitor') {
        const st = this.capStates.get(comp.id)!;
        const C = Math.max(1e-15, params.capacitance ?? 1e-4);
        const useEuler = st.useEuler;
        const G = useEuler ? C / Math.max(1e-9, dtSub) : (2 * C) / Math.max(1e-9, dtSub);
        const Ieq = useEuler ? G * st.vPrev : G * st.vPrev + st.iPrev;
        const v = va - vb;
        const i = G * v - Ieq;
        const stored = 0.5 * C * v * v;
        storedEnergyJ += stored;
        addKcl(aNet, i);
        addKcl(bNet, -i);
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: v,
          currentA: i,
          powerW: v * i,
          storedEnergyJ: stored,
        };
        if (updateStates) {
          stateUpdates.push(() => {
            this.capStates.set(comp.id, {
              vPrev: v,
              iPrev: i,
              useEuler: false,
            });
          });
        }
      } else if (comp.kind === 'inductor') {
        const st = this.indStates.get(comp.id)!;
        const L = Math.max(1e-12, params.inductance ?? 0.01);
        const useEuler = st.useEuler;
        const G = useEuler ? dtSub / L : dtSub / (2 * L);
        const Ihist = useEuler ? st.iPrev : st.iPrev + G * st.vPrev;
        const v = va - vb;
        const i = G * v + Ihist;
        const stored = 0.5 * L * i * i;
        storedEnergyJ += stored;
        addKcl(aNet, i);
        addKcl(bNet, -i);
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: v,
          currentA: i,
          powerW: v * i,
          storedEnergyJ: stored,
          resistanceOhm: L,
        };
        if (updateStates) {
          stateUpdates.push(() => {
            this.indStates.set(comp.id, { iPrev: i, vPrev: v, useEuler: false });
          });
        }
      } else if (comp.kind === 'led') {
        const on = this.ledState(comp);
        const rs = Math.max(0.1, params.seriesResistance ?? 5);
        const vf = params.forwardVoltage ?? 2;
        const v = va - vb;
        const i = on ? (v - vf) / rs : v * cfg.ledLeakageS;
        const lit = on && i > 1e-6;
        const brightness = Math.max(0, Math.min(1, i / (i + 0.01)));
        addKcl(aNet, i);
        addKcl(bNet, -i);
        if (i > 0) dissipatedPowerW += v * i;
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: v,
          currentA: i,
          powerW: v * i,
          storedEnergyJ: 0,
          lit,
          brightness,
          blocked: !on && v <= vf,
          forwardVoltage: vf,
          resistanceOhm: on ? rs : cfg.ledLeakageS ** -1,
        };
      } else if (comp.kind === 'lamp') {
        const r = this.lampResistance(comp);
        const i = (va - vb) / r;
        const p = (va - vb) * i;
        const ratedP = Math.max(1e-6, params.ratedPower ?? 3);
        const brightness = p > 0 ? p / (p + ratedP) : 0;
        addKcl(aNet, i);
        addKcl(bNet, -i);
        dissipatedPowerW += Math.abs(p);
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: va - vb,
          currentA: i,
          powerW: p,
          storedEnergyJ: 0,
          resistanceOhm: r,
          brightness,
          lampHeat: this.lampStates.get(comp.id)?.heat ?? 0,
        };
        if (updateStates) {
          stateUpdates.push(() => {
            const st = this.lampStates.get(comp.id)!;
            const target = Math.max(0, p) / ratedP;
            const tau = cfg.lampTauSec;
            const alpha = 1 - Math.exp(-dtSub / Math.max(1e-6, tau));
            st.heat = Math.max(0, Math.min(4, st.heat + (target - st.heat) * alpha));
          });
        }
      } else if (comp.kind === 'fuse') {
        const st = this.fuseStates.get(comp.id)!;
        if (st.blown) {
          blownFuses.push(comp.id);
          reading = {
            id: comp.id,
            kind: comp.kind,
            voltageV: va - vb,
            currentA: 0,
            powerW: 0,
            storedEnergyJ: 0,
            fuseBlown: true,
            i2t: st.i2t,
            resistanceOhm: Infinity,
          };
        } else {
          const r = cfg.fuseResistanceOhm;
          const i = (va - vb) / r;
          const p = (va - vb) * i;
          addKcl(aNet, i);
          addKcl(bNet, -i);
          dissipatedPowerW += Math.abs(p);
          reading = {
            id: comp.id,
            kind: comp.kind,
            voltageV: va - vb,
            currentA: i,
            powerW: p,
            storedEnergyJ: 0,
            fuseBlown: false,
            i2t: st.i2t,
            resistanceOhm: r,
          };
          if (updateStates) {
            stateUpdates.push(() => {
              const rating = Math.max(1e-3, params.ratingCurrent ?? 1);
              if (Math.abs(i) > rating) {
                st.i2t += i * i * dtSub;
                const threshold = params.i2t ?? rating * rating * cfg.fuseI2tFactor;
                if (st.i2t >= threshold) {
                  st.blown = true;
                  this.forceEulerNext = true;
                  this.solveEvents.push(`fuse-blown:${comp.id}`);
                }
              }
            });
          }
        }
      } else if (comp.kind === 'motor' || comp.kind === 'generator') {
        const st = this.motorStates.get(comp.id);
        const ra = Math.max(0.01, params.armatureResistance ?? 2);
        const ke = params.ke ?? 0.05;
        const kt = params.kt ?? ke;
        const v = va - vb;
        const omega = comp.kind === 'generator' ? (params.driveSpeed ?? 100) : (st?.omega ?? 0);
        const emf = ke * omega;
        const i = (v - emf) / ra;
        addKcl(aNet, i);
        addKcl(bNet, -i);
        const stored = comp.kind === 'motor' ? 0.5 * (params.inertia ?? 1e-4) * omega * omega : 0;
        storedEnergyJ += stored;
        const torque = kt * i;
        const mech = comp.kind === 'motor' ? torque * omega : torque * omega;
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: v,
          currentA: comp.kind === 'generator' ? -i : i,
          powerW: v * i,
          storedEnergyJ: stored,
          omega,
          angleRad: st?.angle ?? 0,
          emfV: emf,
          torqueNm: torque,
          resistanceOhm: ra,
          mechanicalPowerW: mech,
          deliveredCurrentA: comp.kind === 'generator' ? -i : i,
        };
        if (updateStates) {
          stateUpdates.push(() => {
            const state = this.motorStates.get(comp.id)!;
            if (comp.kind === 'motor') {
              const inertia = Math.max(1e-8, params.inertia ?? 1e-4);
              const load = params.loadTorque ?? 0;
              const h = Math.min(dtSub, 0.002);
              const steps = Math.max(1, Math.min(200, Math.ceil(dtSub / h)));
              const dtS = dtSub / steps;
              let w = state.omega;
              for (let s = 0; s < steps; s += 1) {
                const torqueNow = kt * i;
                const netTorque = torqueNow - load;
                w += (netTorque / inertia) * dtS;
                state.angle += w * dtS;
              }
              state.omega = w;
            } else {
              state.omega = params.driveSpeed ?? state.omega;
              state.angle += state.omega * dtSub;
            }
          });
        }
      } else {
        // ground
        reading = {
          id: comp.id,
          kind: comp.kind,
          voltageV: 0,
          currentA: 0,
          powerW: 0,
          storedEnergyJ: 0,
        };
      }
      readings[comp.id] = reading;
      if (
        !Number.isFinite(reading.voltageV) ||
        !Number.isFinite(reading.currentA) ||
        !Number.isFinite(reading.powerW) ||
        !Number.isFinite(reading.storedEnergyJ)
      ) {
        nonFinite = true;
      }
    }
    // resistive wires currents for KCL & power
    for (const wire of this.netlist.wires) {
      const aNet = this.netlist.netOf(wire.from);
      const bNet = this.netlist.netOf(wire.to);
      const va = this.netV(aNet);
      const vb = this.netV(bNet);
      const i = (va - vb) / Math.max(1e-12, wire.resistanceOhm);
      addKcl(aNet, i);
      addKcl(bNet, -i);
      dissipatedPowerW += Math.abs(i * (va - vb));
    }
    // gmin currents for residual bookkeeping
    const gmin = cfg.gmin;
    for (const net of this.netlist.nets) {
      if (net === this.netlist.referenceNet) continue;
      addKcl(net, gmin * this.netV(net));
    }
    let kclResidualA = 0;
    for (const net of this.netlist.nets) {
      kclResidualA = Math.max(kclResidualA, Math.abs(netKcl.get(net) ?? 0));
    }
    if (updateStates) {
      for (const update of stateUpdates) update();
      this.timeSec += dtSub;
    }
    for (const net of this.netlist.nets) {
      const idx = this.nodeIndex.get(net);
      const v = idx === undefined ? 0 : (this.solution[idx] ?? 0);
      this.lastGoodNetVoltages.set(net, v);
    }
    const netVoltages: Record<string, number> = {};
    for (const [net, v] of this.netVoltages) netVoltages[net] = v;
    const solveMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
    const diagnostics = [...this.netlist.diagnostics];
    if (this.netlist.floating.length > 0) diagnostics.push('floating-islands');
    const snap: CircuitSnapshot = {
      stepIndex: this.stepIndex,
      timeSec: this.timeSec,
      readings,
      netVoltages,
      terminalVoltages,
      floating: [...this.netlist.floating],
      diagnostics,
      referenceLabel: this.netlist.referenceLabel,
      sourcePowerW,
      dissipatedPowerW,
      storedEnergyJ,
      kclResidualA,
      kvlResidualV,
      iterations,
      unknownCount: this.unknownCount,
      blownFuses,
      nonFinite,
      solveMs,
      error: null,
    };
    this.lastSnapshot = snap;
    return snap;
  }

  step(dt: number): CircuitSnapshot {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    const maxFreq = this.netlist.components.reduce((maxF, comp) => {
      if (comp.kind === 'acSource') {
        return Math.max(maxF, Math.abs(comp.params.frequency ?? 0));
      }
      return maxF;
    }, 0);
    let substeps = 1;
    if (maxFreq > 0) {
      const maxH = 1 / (maxFreq * ELECTRICITY_CONFIG.solver.acSamplesPerPeriod);
      substeps = Math.max(
        1,
        Math.min(ELECTRICITY_CONFIG.solver.maxTransientSubsteps, Math.ceil(safeDt / maxH)),
      );
    }
    const dtSub = safeDt / substeps;
    let snap = this.lastSnapshot ?? this.solveOnce(0, false);
    for (let s = 0; s < substeps; s += 1) {
      if (this.forceEulerNext) {
        for (const st of this.capStates.values()) st.useEuler = true;
        for (const st of this.indStates.values()) st.useEuler = true;
        this.forceEulerNext = false;
      }
      const next = this.solveOnce(dtSub, true);
      snap = next;
      if (next.error) break;
    }
    // If a fuse blew during this step, refresh the published snapshot with the open fuse.
    const blownNow = [...this.fuseStates.entries()].some(([, st]) => st.blown);
    if (blownNow && snap.readings && !Object.values(snap.readings).some((r) => r.fuseBlown)) {
      snap = this.solveOnce(0, false);
    }
    this.stepIndex += 1;
    const finalSnap = { ...snap, stepIndex: this.stepIndex };
    this.lastSnapshot = finalSnap;
    return finalSnap;
  }

  snapshotNow(): CircuitSnapshot {
    return this.lastSnapshot ?? this.solveOnce(0, false);
  }

  drainEvents(): string[] {
    const events = this.solveEvents;
    this.solveEvents = [];
    return events;
  }

  snapshotBytes(): Uint8Array {
    const state: Record<string, unknown> = {
      timeSec: this.timeSec,
      stepIndex: this.stepIndex,
      forceEulerNext: this.forceEulerNext,
      cap: [...this.capStates.entries()],
      ind: [...this.indStates.entries()],
      lamp: [...this.lampStates.entries()],
      fuse: [...this.fuseStates.entries()],
      motor: [...this.motorStates.entries()],
      led: [...this.ledStates.entries()],
    };
    return new TextEncoder().encode(JSON.stringify(state));
  }

  restore(bytes: Uint8Array): void {
    try {
      const text = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(text) as {
        timeSec?: number;
        stepIndex?: number;
        forceEulerNext?: boolean;
        cap?: [string, CapState][];
        ind?: [string, IndState][];
        lamp?: [string, LampState][];
        fuse?: [string, FuseState][];
        motor?: [string, MotorState][];
        led?: [string, LedState][];
      };
      if (typeof parsed.timeSec === 'number') this.timeSec = parsed.timeSec;
      if (typeof parsed.stepIndex === 'number') this.stepIndex = parsed.stepIndex;
      this.forceEulerNext = parsed.forceEulerNext ?? false;
      if (parsed.cap) this.capStates = new Map(parsed.cap);
      if (parsed.ind) this.indStates = new Map(parsed.ind);
      if (parsed.lamp) this.lampStates = new Map(parsed.lamp);
      if (parsed.fuse) this.fuseStates = new Map(parsed.fuse);
      if (parsed.motor) this.motorStates = new Map(parsed.motor);
      if (parsed.led) this.ledStates = new Map(parsed.led);
    } catch {
      // ignore corrupt snapshot
    }
  }

  stateHash(): string {
    const bytes = this.snapshotBytes();
    let h = 0x811c9dc5;
    for (let i = 0; i < bytes.length; i += 1) {
      h = Math.imul(h ^ bytes[i]!, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  }
}
