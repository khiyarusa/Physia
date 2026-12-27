import { GRAVITY_CONFIG } from '../../config/gravity';
import { WasmGravityDirect } from '../wasm/gravity';
import type { Vec3 } from '../ir';
import type { PhysiaCore } from '../wasm/core';

export interface GravBodyInput {
  readonly id: string;
  readonly massKg: number;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly displayRadiusM: number;
  readonly physicalRadiusM?: number;
  readonly fixed?: boolean;
  readonly color?: string;
  readonly trail?: boolean;
  readonly kind?: string;
}

export interface GravityOptions {
  readonly G?: number;
  readonly softeningM?: number;
  readonly method?: 'auto' | 'direct' | 'barnes-hut';
  readonly theta?: number;
  readonly integrator?: 'leapfrog' | 'yoshida4';
  readonly collisions?: 'merge' | 'bounce' | 'pass';
  readonly adaptive?: boolean;
  readonly deterministic?: boolean;
  readonly eta?: number;
  readonly dtSeconds?: number;
  readonly uniformGravityMps2?: number;
  /** Optional Rust/WASM core: accelerates direct N-body stepping when available. */
  readonly wasmCore?: PhysiaCore | null;
}

export interface GravityDiagnostics {
  readonly stepIndex: number;
  readonly timeSec: number;
  readonly method: 'direct' | 'barnes-hut';
  readonly n: number;
  readonly alive: number;
  readonly kineticJ: number;
  readonly potentialJ: number;
  readonly totalEnergyJ: number;
  readonly energyDriftFraction: number;
  readonly angularMomentum: Vec3;
  readonly barycentre: Vec3;
  readonly barycentreDriftM: number;
  readonly substepsLast: number;
  readonly accuracyLimited: boolean;
  readonly mergedLast: number;
  readonly mergedTotal: number;
  readonly heatJ: number;
  readonly mergeEvents: readonly {
    readonly absorbed: readonly string[];
    readonly mass: number;
    readonly deltaKeJ: number;
    readonly velocity: Vec3;
  }[];
  readonly bodies: readonly GravityBodyState[];
  readonly nonFinite: boolean;
  readonly stepMs: number;
}

export interface GravityBodyState {
  readonly id: string;
  readonly position: Vec3;
  readonly velocity: Vec3;
  readonly massKg: number;
  readonly alive: boolean;
  readonly fixed: boolean;
  readonly displayRadiusM: number;
  readonly physicalRadiusM: number;
  readonly color: string;
  readonly trail: boolean;
  readonly kind: string;
}

const G: number = GRAVITY_CONFIG.G;

class Octree {
  private capacity = 0;
  private nodeCount = 0;
  private cx = new Float64Array(0);
  private cy = new Float64Array(0);
  private cz = new Float64Array(0);
  private half = new Float64Array(0);
  private mass = new Float64Array(0);
  private comx = new Float64Array(0);
  private comy = new Float64Array(0);
  private comz = new Float64Array(0);
  private children = new Int32Array(0);
  private body = new Int32Array(0);
  private next = new Int32Array(0);
  private sxx = new Float64Array(0);
  private syy = new Float64Array(0);
  private szz = new Float64Array(0);
  private sxy = new Float64Array(0);
  private sxz = new Float64Array(0);
  private syz = new Float64Array(0);
  private qxx = new Float64Array(0);
  private qyy = new Float64Array(0);
  private qzz = new Float64Array(0);
  private qxy = new Float64Array(0);
  private qxz = new Float64Array(0);
  private qyz = new Float64Array(0);
  root = -1;
  private openR2 = new Float64Array(0);
  private packedChildren = new Int32Array(0);
  private childStart = new Int32Array(0);

  private ensure(required: number): void {
    if (required <= this.capacity) return;
    let cap = Math.max(64, this.capacity || 64);
    while (cap < required) cap *= 2;
    const growF = (old: Float64Array) => {
      const arr = new Float64Array(cap);
      arr.set(old);
      return arr;
    };
    const growI = (old: Int32Array) => {
      const arr = new Int32Array(cap);
      arr.set(old);
      return arr;
    };
    this.cx = growF(this.cx);
    this.cy = growF(this.cy);
    this.cz = growF(this.cz);
    this.half = growF(this.half);
    this.mass = growF(this.mass);
    this.comx = growF(this.comx);
    this.comy = growF(this.comy);
    this.comz = growF(this.comz);
    this.body = growI(this.body);
    this.next = growI(this.next);
    this.sxx = growF(this.sxx);
    this.syy = growF(this.syy);
    this.szz = growF(this.szz);
    this.sxy = growF(this.sxy);
    this.sxz = growF(this.sxz);
    this.syz = growF(this.syz);
    this.qxx = growF(this.qxx);
    this.qyy = growF(this.qyy);
    this.qzz = growF(this.qzz);
    this.qxy = growF(this.qxy);
    this.qxz = growF(this.qxz);
    this.qyz = growF(this.qyz);
    const nextChildren = new Int32Array(cap * 8);
    nextChildren.set(this.children);
    this.children = nextChildren;
    this.capacity = cap;
  }

  private allocNode(cx: number, cy: number, cz: number, half: number): number {
    this.ensure(this.nodeCount + 1);
    const idx = this.nodeCount++;
    this.cx[idx] = cx;
    this.cy[idx] = cy;
    this.cz[idx] = cz;
    this.half[idx] = half;
    this.mass[idx] = 0;
    this.comx[idx] = 0;
    this.comy[idx] = 0;
    this.comz[idx] = 0;
    this.body[idx] = -1;
    this.next[idx] = -1;
    this.sxx[idx] = 0;
    this.syy[idx] = 0;
    this.szz[idx] = 0;
    this.sxy[idx] = 0;
    this.sxz[idx] = 0;
    this.syz[idx] = 0;
    const base = idx * 8;
    for (let c = 0; c < 8; c += 1) this.children[base + c] = -1;
    return idx;
  }

  private childFor(node: number, x: number, y: number, z: number): number {
    const ix = x >= (this.cx[node] ?? 0) ? 1 : 0;
    const iy = y >= (this.cy[node] ?? 0) ? 1 : 0;
    const iz = z >= (this.cz[node] ?? 0) ? 1 : 0;
    return this.children[node * 8 + ix + iy * 2 + iz * 4] ?? -1;
  }

  build(
    px: Float64Array,
    py: Float64Array,
    pz: Float64Array,
    masses: Float64Array,
    alive: Uint8Array,
    n: number,
  ): void {
    this.nodeCount = 0;
    this.root = -1;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let count = 0;
    for (let i = 0; i < n; i += 1) {
      if (!alive[i]) continue;
      const x = px[i] ?? 0;
      const y = py[i] ?? 0;
      const z = pz[i] ?? 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
      count += 1;
    }
    if (count === 0) return;
    const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-9);
    const half = span * 0.5 + 1e-12;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    this.ensure(n * 6 + 16);
    const root = this.allocNode(cx, cy, cz, half);
    this.root = root;
    const maxDepth = 48;
    for (let i = 0; i < n; i += 1) {
      if (!alive[i]) continue;
      const m = masses[i] ?? 0;
      if (!(m > 0)) continue;
      const x = px[i] ?? 0;
      const y = py[i] ?? 0;
      const z = pz[i] ?? 0;
      let node = root;
      let depth = 0;
      for (;;) {
        const oldMass = this.mass[node] ?? 0;
        const newMass = oldMass + m;
        this.mass[node] = newMass;
        this.comx[node] = ((this.comx[node] ?? 0) * oldMass + x * m) / newMass;
        this.comy[node] = ((this.comy[node] ?? 0) * oldMass + y * m) / newMass;
        this.comz[node] = ((this.comz[node] ?? 0) * oldMass + z * m) / newMass;
        this.sxx[node] = (this.sxx[node] ?? 0) + m * x * x;
        this.syy[node] = (this.syy[node] ?? 0) + m * y * y;
        this.szz[node] = (this.szz[node] ?? 0) + m * z * z;
        this.sxy[node] = (this.sxy[node] ?? 0) + m * x * y;
        this.sxz[node] = (this.sxz[node] ?? 0) + m * x * z;
        this.syz[node] = (this.syz[node] ?? 0) + m * y * z;
        if (this.children[node * 8] === -1) {
          const existing = this.body[node] ?? -1;
          if (existing === -1) {
            this.body[node] = i;
            break;
          }
          const nodeHalf = this.half[node] ?? 0;
          if (nodeHalf < 1e-11 * span || depth >= maxDepth) {
            this.next[i] = existing;
            this.body[node] = i;
            break;
          }
          this.body[node] = -1;
          const h = nodeHalf / 2;
          const bx = this.cx[node] ?? 0;
          const by = this.cy[node] ?? 0;
          const bz = this.cz[node] ?? 0;
          for (let c = 0; c < 8; c += 1) {
            const ox = (c & 1) !== 0 ? h : -h;
            const oy = (c & 2) !== 0 ? h : -h;
            const oz = (c & 4) !== 0 ? h : -h;
            const childIdx = this.allocNode(bx + ox, by + oy, bz + oz, h);
            this.children[node * 8 + c] = childIdx;
          }
          const oldChild = this.childFor(
            node,
            px[existing] ?? 0,
            py[existing] ?? 0,
            pz[existing] ?? 0,
          );
          const em = masses[existing] ?? 0;
          const ex = px[existing] ?? 0;
          const ey = py[existing] ?? 0;
          const ez = pz[existing] ?? 0;
          this.mass[oldChild] = em;
          this.comx[oldChild] = ex;
          this.comy[oldChild] = ey;
          this.comz[oldChild] = ez;
          this.sxx[oldChild] = em * ex * ex;
          this.syy[oldChild] = em * ey * ey;
          this.szz[oldChild] = em * ez * ez;
          this.sxy[oldChild] = em * ex * ey;
          this.sxz[oldChild] = em * ex * ez;
          this.syz[oldChild] = em * ey * ez;
          this.body[oldChild] = existing;
          node = this.childFor(node, x, y, z);
          depth += 1;
          continue;
        }
        node = this.childFor(node, x, y, z);
        depth += 1;
      }
    }
  }

  accelerate(
    px: Float64Array,
    py: Float64Array,
    pz: Float64Array,
    masses: Float64Array,
    alive: Uint8Array,
    n: number,
    theta: number,
    softeningM: number,
    outAx: Float64Array,
    outAy: Float64Array,
    outAz: Float64Array,
    Gconst: number,
    outPotential?: Float64Array,
  ): void {
    this.build(px, py, pz, masses, alive, n);
    const eps2 = softeningM * softeningM;
    const invTheta2 = theta > 0 ? 1 / (theta * theta) : Infinity;
    if (this.openR2.length < this.nodeCount) this.openR2 = new Float64Array(this.capacity);
    const openR2 = this.openR2;
    const cxA = this.cx;
    const cyA = this.cy;
    const czA = this.cz;
    const halfA = this.half;
    const massA = this.mass;
    const comxA = this.comx;
    const comyA = this.comy;
    const comzA = this.comz;
    const childrenA = this.children;
    const bodyA = this.body;
    const nextA = this.next;
    if (this.packedChildren.length < this.capacity * 2) {
      this.packedChildren = new Int32Array(this.capacity * 2);
      this.childStart = new Int32Array(this.capacity + 1);
    }
    const packed = this.packedChildren;
    const childStart = this.childStart;
    let packIndex = 0;
    const sxxA = this.sxx;
    const syyA = this.syy;
    const szzA = this.szz;
    const sxyA = this.sxy;
    const sxzA = this.sxz;
    const syzA = this.syz;
    const qxxA = this.qxx;
    const qyyA = this.qyy;
    const qzzA = this.qzz;
    const qxyA = this.qxy;
    const qxzA = this.qxz;
    const qyzA = this.qyz;
    for (let node = 0; node < this.nodeCount; node += 1) {
      childStart[node] = packIndex;
      const h = halfA[node]!;
      const s = 2 * h;
      openR2[node] = s * s * invTheta2;
      const m = massA[node]!;
      const cx = comxA[node]!;
      const cy = comyA[node]!;
      const cz = comzA[node]!;
      const cxx = sxxA[node]! - m * cx * cx;
      const cyy = syyA[node]! - m * cy * cy;
      const czz = szzA[node]! - m * cz * cz;
      const cxy = sxyA[node]! - m * cx * cy;
      const cxz = sxzA[node]! - m * cx * cz;
      const cyz = syzA[node]! - m * cy * cz;
      const tr = cxx + cyy + czz;
      qxxA[node] = 3 * cxx - tr;
      qyyA[node] = 3 * cyy - tr;
      qzzA[node] = 3 * czz - tr;
      qxyA[node] = 3 * cxy;
      qxzA[node] = 3 * cxz;
      qyzA[node] = 3 * cyz;
      const base = node << 3;
      if (childrenA[base] !== -1) {
        for (let c = 0; c < 8; c += 1) {
          const ch = childrenA[base + c]!;
          if (ch !== -1 && massA[ch]! > 0) packed[packIndex++] = ch;
        }
      }
    }
    childStart[this.nodeCount] = packIndex;
    const stack = new Int32Array(256);
    const Gc = Gconst;
    const usePotential = outPotential !== undefined;
    for (let i = 0; i < n; i += 1) {
      if (!alive[i]) continue;
      const xi = px[i]!;
      const yi = py[i]!;
      const zi = pz[i]!;
      let ax = 0;
      let ay = 0;
      let az = 0;
      let phi = 0;
      let sp = 0;
      if (this.root >= 0) stack[sp++] = this.root;
      while (sp > 0) {
        const node = stack[--sp]!;
        const m = massA[node]!;
        if (!(m > 0)) continue;
        const dx = comxA[node]! - xi;
        const dy = comyA[node]! - yi;
        const dz = comzA[node]! - zi;
        const d2 = dx * dx + dy * dy + dz * dz;
        const base = node << 3;
        const child = childrenA[base]!;
        if (child !== -1 && d2 > 0 && d2 > openR2[node]!) {
          const h = halfA[node]!;
          if (
            Math.abs(xi - cxA[node]!) > h ||
            Math.abs(yi - cyA[node]!) > h ||
            Math.abs(zi - czA[node]!) > h
          ) {
            const sqrtD = Math.sqrt(d2 + eps2);
            const f = (Gc * m) / ((d2 + eps2) * sqrtD);
            ax += dx * f;
            ay += dy * f;
            az += dz * f;
            if (usePotential) phi -= (Gc * m) / sqrtD;
            // Second-order (quadrupole) accuracy term about the cell COM.
            const ix = qxxA[node]! * dx + qxyA[node]! * dy + qxzA[node]! * dz;
            const iy = qxyA[node]! * dx + qyyA[node]! * dy + qyzA[node]! * dz;
            const iz = qxzA[node]! * dx + qyzA[node]! * dy + qzzA[node]! * dz;
            const r2 = d2 + eps2;
            const invR2 = 1 / r2;
            const invR5 = (invR2 * invR2) / Math.sqrt(r2);
            const s2 = dx * ix + dy * iy + dz * iz;
            const qFactor = Gc * invR5;
            ax += qFactor * (-ix + 2.5 * s2 * invR2 * dx);
            ay += qFactor * (-iy + 2.5 * s2 * invR2 * dy);
            az += qFactor * (-iz + 2.5 * s2 * invR2 * dz);
            if (usePotential) {
              phi -= 0.5 * Gc * invR5 * s2;
            }
            continue;
          }
        }
        if (child === -1) {
          let b = bodyA[node]!;
          while (b !== -1) {
            if (b !== i) {
              const ddx = px[b]! - xi;
              const ddy = py[b]! - yi;
              const ddz = pz[b]! - zi;
              const dd2 = ddx * ddx + ddy * ddy + ddz * ddz;
              const sqrtD = Math.sqrt(dd2 + eps2);
              const denom = (dd2 + eps2) * sqrtD;
              if (denom > 0) {
                const mb = masses[b]!;
                const f = (Gc * mb) / denom;
                ax += ddx * f;
                ay += ddy * f;
                az += ddz * f;
                if (usePotential) phi -= (Gc * mb) / sqrtD;
              }
            }
            b = nextA[b]!;
          }
        } else {
          const from = childStart[node]!;
          const to = childStart[node + 1]!;
          for (let c = from; c < to; c += 1) {
            if (sp < stack.length) stack[sp++] = packed[c]!;
          }
        }
      }
      outAx[i] = ax;
      outAy[i] = ay;
      outAz[i] = az;
      if (outPotential) outPotential[i] = phi;
    }
  }

  potential(
    px: Float64Array,
    py: Float64Array,
    pz: Float64Array,
    masses: Float64Array,
    alive: Uint8Array,
    n: number,
    theta: number,
    softeningM: number,
    Gconst: number,
  ): number {
    this.build(px, py, pz, masses, alive, n);
    const eps2 = softeningM * softeningM;
    const theta2 = theta * theta;
    let total = 0;
    const stack = new Int32Array(256);
    for (let i = 0; i < n; i += 1) {
      if (!alive[i] || !((masses[i] ?? 0) > 0)) continue;
      const xi = px[i] ?? 0;
      const yi = py[i] ?? 0;
      const zi = pz[i] ?? 0;
      let phi = 0;
      let sp = 0;
      if (this.root >= 0) stack[sp++] = this.root;
      while (sp > 0) {
        const node = stack[--sp] as number;
        const m = this.mass[node] ?? 0;
        if (!(m > 0)) continue;
        const nodeHalf = this.half[node] ?? 0;
        const contains =
          Math.abs(xi - (this.cx[node] ?? 0)) <= nodeHalf &&
          Math.abs(yi - (this.cy[node] ?? 0)) <= nodeHalf &&
          Math.abs(zi - (this.cz[node] ?? 0)) <= nodeHalf;
        const dx = (this.comx[node] ?? 0) - xi;
        const dy = (this.comy[node] ?? 0) - yi;
        const dz = (this.comz[node] ?? 0) - zi;
        const d2 = dx * dx + dy * dy + dz * dz;
        const isLeaf = (this.children[node * 8] ?? -1) === -1;
        if (!isLeaf && !contains && d2 > 0 && 4 * nodeHalf * nodeHalf < theta2 * d2) {
          phi -= (Gconst * m) / Math.sqrt(d2 + eps2);
          continue;
        }
        if (isLeaf) {
          let b = this.body[node] ?? -1;
          while (b !== -1) {
            if (b !== i) {
              const ddx = (px[b] ?? 0) - xi;
              const ddy = (py[b] ?? 0) - yi;
              const ddz = (pz[b] ?? 0) - zi;
              phi -=
                (Gconst * (masses[b] ?? 0)) / Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz + eps2);
            }
            b = this.next[b] ?? -1;
          }
        } else {
          const base = node * 8;
          for (let c = 0; c < 8; c += 1) {
            const child = this.children[base + c] ?? -1;
            if (child !== -1 && sp < stack.length) stack[sp++] = child;
          }
        }
      }
      total += 0.5 * (masses[i] ?? 0) * phi;
    }
    return total;
  }
}

export class GravitySystem {
  readonly ids: string[] = [];
  readonly colors: string[] = [];
  readonly trails: boolean[] = [];
  readonly kinds: string[] = [];
  readonly displayRadius: Float64Array;
  readonly physicalRadius: Float64Array;
  readonly fixed: Uint8Array;
  alive: Uint8Array;
  px: Float64Array;
  py: Float64Array;
  pz: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  vz: Float64Array;
  mass: Float64Array;
  n: number;
  G: number;
  softeningM: number;
  method: 'auto' | 'direct' | 'barnes-hut';
  theta: number;
  integrator: 'leapfrog' | 'yoshida4';
  collisions: 'merge' | 'bounce' | 'pass';
  adaptive: boolean;
  deterministic: boolean;
  eta: number;
  dtSeconds: number;
  uniformGravityMps2: number | null;
  stepIndex = 0;
  timeSec = 0;
  private ax: Float64Array;
  private ay: Float64Array;
  private az: Float64Array;
  private tree = new Octree();
  private energy0: number | null = null;
  private bary0: Vec3 | null = null;
  private mergedTotal = 0;
  private heatJ = 0;
  private lastSubsteps = 1;
  private accuracyLimited = false;
  private lastMerged = 0;
  private lastMergeEvents: GravityDiagnostics['mergeEvents'] = [];
  private stepMsLast = 0;
  private bodiesCache: GravityBodyState[] | null = null;
  private wasmCore: PhysiaCore | null = null;
  private wasm: WasmGravityDirect | null = null;
  private phiScratch = new Float64Array(0);
  private cachedPotential = 0;
  private accelValid = false;

  constructor(bodies: readonly GravBodyInput[], options?: GravityOptions) {
    this.n = bodies.length;
    this.ids = bodies.map((b) => b.id);
    this.colors = bodies.map((b) => b.color ?? '#F59E0B');
    this.trails = bodies.map((b) => b.trail ?? true);
    this.kinds = bodies.map((b) => b.kind ?? 'body');
    this.displayRadius = new Float64Array(this.n);
    this.physicalRadius = new Float64Array(this.n);
    this.fixed = new Uint8Array(this.n);
    this.alive = new Uint8Array(this.n);
    this.px = new Float64Array(this.n);
    this.py = new Float64Array(this.n);
    this.pz = new Float64Array(this.n);
    this.vx = new Float64Array(this.n);
    this.vy = new Float64Array(this.n);
    this.vz = new Float64Array(this.n);
    this.mass = new Float64Array(this.n);
    this.ax = new Float64Array(this.n);
    this.ay = new Float64Array(this.n);
    this.az = new Float64Array(this.n);
    for (let i = 0; i < this.n; i += 1) {
      const b = bodies[i] as GravBodyInput;
      this.px[i] = Number.isFinite(b.position[0]) ? b.position[0] : 0;
      this.py[i] = Number.isFinite(b.position[1]) ? b.position[1] : 0;
      this.pz[i] = Number.isFinite(b.position[2]) ? b.position[2] : 0;
      this.vx[i] = Number.isFinite(b.velocity[0]) ? b.velocity[0] : 0;
      this.vy[i] = Number.isFinite(b.velocity[1]) ? b.velocity[1] : 0;
      this.vz[i] = Number.isFinite(b.velocity[2]) ? b.velocity[2] : 0;
      const rawMass = Number.isFinite(b.massKg) ? b.massKg : 0;
      this.mass[i] = rawMass > 0 ? Math.max(GRAVITY_CONFIG.limits.minMassKg, rawMass) : 0;
      this.displayRadius[i] = Math.max(0, Number.isFinite(b.displayRadiusM) ? b.displayRadiusM : 0);
      this.physicalRadius[i] = Math.max(
        0,
        Number.isFinite(b.physicalRadiusM ?? 0) ? (b.physicalRadiusM ?? 0) : 0,
      );
      this.fixed[i] = b.fixed ? 1 : 0;
      this.alive[i] = 1;
    }
    this.G = options?.G ?? G;
    this.softeningM = Math.max(0, options?.softeningM ?? 0);
    this.method = options?.method ?? 'auto';
    this.theta = Math.min(
      GRAVITY_CONFIG.thetaMax,
      Math.max(GRAVITY_CONFIG.thetaMin, options?.theta ?? GRAVITY_CONFIG.thetaDefault),
    );
    this.integrator = options?.integrator ?? 'leapfrog';
    this.collisions = options?.collisions ?? 'merge';
    this.adaptive = options?.adaptive ?? true;
    this.deterministic = options?.deterministic ?? false;
    this.eta = options?.eta ?? GRAVITY_CONFIG.adaptive.eta;
    this.dtSeconds = options?.dtSeconds ?? 1 / 120;
    this.uniformGravityMps2 = options?.uniformGravityMps2 ?? null;
    this.wasmCore = options?.wasmCore ?? null;
    this.initWasm();
  }

  /** True when the direct N-body loop is currently running on the Rust/WASM core. */
  get wasmAccelerated(): boolean {
    return this.wasm !== null && this.activeMethod() === 'direct';
  }

  private initWasm(): void {
    this.disposeWasm();
    const core = this.wasmCore;
    if (!core || this.n === 0) return;
    try {
      this.wasm = new WasmGravityDirect(core, {
        px: this.px,
        py: this.py,
        pz: this.pz,
        vx: this.vx,
        vy: this.vy,
        vz: this.vz,
        mass: this.mass,
        fixed: this.fixed,
        alive: this.alive,
        G: this.G,
        softening: this.softeningM,
        uniformGravity: this.uniformGravityMps2,
        integrator: this.integrator,
      });
    } catch {
      this.wasm = null;
    }
  }

  private disposeWasm(): void {
    if (this.wasm) {
      this.wasm.dispose();
      this.wasm = null;
    }
  }

  /** Rebuild the WASM handle after a structural change (merge/restore/mass edit). */
  private resyncWasm(): void {
    if (!this.wasmCore) return;
    this.initWasm();
    if (this.wasm) {
      this.wasm.writeState(
        {
          px: this.px,
          py: this.py,
          pz: this.pz,
          vx: this.vx,
          vy: this.vy,
          vz: this.vz,
        },
        this.stepIndex,
        this.timeSec,
      );
    }
  }

  /** Push in-place velocity edits (impulse burn) into the WASM handle. */
  private syncWasmKinematics(): void {
    if (!this.wasm) return;
    this.wasm.writeState(
      {
        px: this.px,
        py: this.py,
        pz: this.pz,
        vx: this.vx,
        vy: this.vy,
        vz: this.vz,
      },
      this.stepIndex,
      this.timeSec,
    );
  }

  get aliveCount(): number {
    let c = 0;
    for (let i = 0; i < this.n; i += 1) c += this.alive[i] ? 1 : 0;
    return c;
  }

  activeMethod(bodyCount = this.aliveCount): 'direct' | 'barnes-hut' {
    if (this.method === 'direct') return 'direct';
    if (this.method === 'barnes-hut') return 'barnes-hut';
    return bodyCount >= GRAVITY_CONFIG.methodThresholdN ? 'barnes-hut' : 'direct';
  }

  private computeAccelerations(computePotential = false): void {
    const count = this.aliveCount;
    const method = this.activeMethod(count);
    const eps2 = this.softeningM * this.softeningM;
    if (method === 'direct') {
      this.ax.fill(0);
      this.ay.fill(0);
      this.az.fill(0);
      let potential = 0;
      for (let i = 0; i < this.n; i += 1) {
        if (!this.alive[i]) continue;
        const xi = this.px[i]!;
        const yi = this.py[i]!;
        const zi = this.pz[i]!;
        const mi = this.mass[i]!;
        for (let j = i + 1; j < this.n; j += 1) {
          if (!this.alive[j]) continue;
          const dx = this.px[j]! - xi;
          const dy = this.py[j]! - yi;
          const dz = this.pz[j]! - zi;
          const d2 = dx * dx + dy * dy + dz * dz;
          const sqrtDenom = Math.sqrt(d2 + eps2);
          const denom = (d2 + eps2) * sqrtDenom;
          if (!(denom > 0)) continue;
          const f = this.G / denom;
          const mj = this.mass[j]!;
          if (mi > 0 && mj > 0) potential -= (this.G * mi * mj) / sqrtDenom;
          this.ax[i] = (this.ax[i] ?? 0) + f * mj * dx;
          this.ay[i] = (this.ay[i] ?? 0) + f * mj * dy;
          this.az[i] = (this.az[i] ?? 0) + f * mj * dz;
          this.ax[j] = (this.ax[j] ?? 0) - f * mi * dx;
          this.ay[j] = (this.ay[j] ?? 0) - f * mi * dy;
          this.az[j] = (this.az[j] ?? 0) - f * mi * dz;
        }
      }
      if (computePotential) this.cachedPotential = potential;
    } else {
      this.ax.fill(0);
      this.ay.fill(0);
      this.az.fill(0);
      if (computePotential) {
        if (this.phiScratch.length !== this.n) this.phiScratch = new Float64Array(this.n);
        this.tree.accelerate(
          this.px,
          this.py,
          this.pz,
          this.mass,
          this.alive,
          this.n,
          this.theta,
          this.softeningM,
          this.ax,
          this.ay,
          this.az,
          this.G,
          this.phiScratch,
        );
        let potential = 0;
        for (let i = 0; i < this.n; i += 1) {
          if (this.alive[i]) potential += 0.5 * (this.mass[i] ?? 0) * (this.phiScratch[i] ?? 0);
        }
        this.cachedPotential = potential;
      } else {
        this.tree.accelerate(
          this.px,
          this.py,
          this.pz,
          this.mass,
          this.alive,
          this.n,
          this.theta,
          this.softeningM,
          this.ax,
          this.ay,
          this.az,
          this.G,
        );
      }
    }
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i] || this.fixed[i]) {
        this.ax[i] = 0;
        this.ay[i] = 0;
        this.az[i] = 0;
      } else if (this.uniformGravityMps2 !== null) {
        this.ax[i] = 0;
        this.ay[i] = this.uniformGravityMps2;
        this.az[i] = 0;
      }
    }
    this.accelValid = true;
  }

  private potentialEnergy(): number {
    const count = this.aliveCount;
    if (this.activeMethod(count) === 'barnes-hut') {
      return this.tree.potential(
        this.px,
        this.py,
        this.pz,
        this.mass,
        this.alive,
        this.n,
        this.theta,
        this.softeningM,
        this.G,
      );
    }
    const eps2 = this.softeningM * this.softeningM;
    let total = 0;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i] || !((this.mass[i] ?? 0) > 0)) continue;
      for (let j = i + 1; j < this.n; j += 1) {
        if (!this.alive[j] || !((this.mass[j] ?? 0) > 0)) continue;
        const dx = this.px[i]! - this.px[j]!;
        const dy = this.py[i]! - this.py[j]!;
        const dz = this.pz[i]! - this.pz[j]!;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz + eps2);
        if (d > 0) total -= (this.G * this.mass[i]! * this.mass[j]!) / d;
      }
    }
    return total;
  }

  private kineticEnergy(): number {
    let total = 0;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i]) continue;
      if (this.fixed[i]) continue;
      total +=
        0.5 *
        this.mass[i]! *
        ((this.vx[i] ?? 0) ** 2 + (this.vy[i] ?? 0) ** 2 + (this.vz[i] ?? 0) ** 2);
    }
    return total;
  }

  private angularMomentum(): Vec3 {
    let lx = 0;
    let ly = 0;
    let lz = 0;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i] || this.fixed[i]) continue;
      const m = this.mass[i]!;
      const x = this.px[i]!;
      const y = this.py[i]!;
      const z = this.pz[i]!;
      const vx = this.vx[i]!;
      const vy = this.vy[i]!;
      const vz = this.vz[i]!;
      lx += m * (y * vz - z * vy);
      ly += m * (z * vx - x * vz);
      lz += m * (x * vy - y * vx);
    }
    return [lx, ly, lz];
  }

  private barycentre(): { position: Vec3; mass: number; fixedMass: number } {
    let m = 0;
    let fm = 0;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i]) continue;
      const mi = this.mass[i]!;
      if (this.fixed[i]) {
        fm += mi;
        continue;
      }
      m += mi;
      x += this.px[i]! * mi;
      y += this.py[i]! * mi;
      z += this.pz[i]! * mi;
    }
    if (m <= 0) return { position: [0, 0, 0], mass: 0, fixedMass: fm };
    return { position: [x / m, y / m, z / m], mass: m, fixedMass: fm };
  }

  private estimatedAdaptiveDt(): number {
    if (!this.adaptive || this.deterministic) return this.dtSeconds;
    const count = this.aliveCount;
    if (count < 2 || count > 512) return this.dtSeconds;
    let minDt = this.dtSeconds;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i]) continue;
      for (let j = i + 1; j < this.n; j += 1) {
        if (!this.alive[j]) continue;
        if (this.fixed[i] && this.fixed[j]) continue;
        const dx = this.px[j]! - this.px[i]!;
        const dy = this.py[j]! - this.py[i]!;
        const dz = this.pz[j]! - this.pz[i]!;
        const r =
          Math.hypot(dx, dy, dz) + Math.max(this.softeningM, GRAVITY_CONFIG.limits.minDistanceM);
        const dvx = this.vx[j]! - this.vx[i]!;
        const dvy = this.vy[j]! - this.vy[i]!;
        const dvz = this.vz[j]! - this.vz[i]!;
        const vRel = Math.hypot(dvx, dvy, dvz);
        const tApproach = vRel > 0 ? r / vRel : Infinity;
        const mu = this.G * (this.mass[i]! + this.mass[j]!);
        const tFreeFall = mu > 0 ? Math.sqrt((r * r * r) / mu) : Infinity;
        const dtPair = this.eta * Math.min(tApproach, tFreeFall);
        if (dtPair > 0 && dtPair < minDt) minDt = dtPair;
      }
    }
    return Math.max(this.dtSeconds * GRAVITY_CONFIG.adaptive.dtMinFractionOfBase, minDt);
  }

  private leapfrog(h: number, computePotential = false): void {
    const halfH = h / 2;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i] || this.fixed[i]) continue;
      this.vx[i] = (this.vx[i] ?? 0) + (this.ax[i] ?? 0) * halfH;
      this.vy[i] = (this.vy[i] ?? 0) + (this.ay[i] ?? 0) * halfH;
      this.vz[i] = (this.vz[i] ?? 0) + (this.az[i] ?? 0) * halfH;
      this.px[i] = (this.px[i] ?? 0) + (this.vx[i] ?? 0) * h;
      this.py[i] = (this.py[i] ?? 0) + (this.vy[i] ?? 0) * h;
      this.pz[i] = (this.pz[i] ?? 0) + (this.vz[i] ?? 0) * h;
    }
    this.computeAccelerations(computePotential);
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i] || this.fixed[i]) continue;
      this.vx[i] = (this.vx[i] ?? 0) + (this.ax[i] ?? 0) * halfH;
      this.vy[i] = (this.vy[i] ?? 0) + (this.ay[i] ?? 0) * halfH;
      this.vz[i] = (this.vz[i] ?? 0) + (this.az[i] ?? 0) * halfH;
    }
  }

  private yoshida(h: number, computePotential = false): void {
    const { w0, w1 } = GRAVITY_CONFIG.yoshida;
    this.leapfrog(w1 * h, false);
    this.leapfrog(w0 * h, false);
    this.leapfrog(w1 * h, computePotential);
  }

  private handleCollisions(): boolean {
    this.lastMerged = 0;
    this.lastMergeEvents = [];
    if (this.collisions === 'pass') return false;
    const count = this.aliveCount;
    if (count < 2) return false;
    if (count > GRAVITY_CONFIG.methodThresholdN) return false;
    let touched = false;
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i]) continue;
      const ri = this.physicalRadius[i] ?? 0;
      if (!(ri > 0)) continue;
      for (let j = i + 1; j < this.n; j += 1) {
        if (!this.alive[j]) continue;
        const rj = this.physicalRadius[j] ?? 0;
        if (!(rj > 0)) continue;
        const dx = this.px[j]! - this.px[i]!;
        const dy = this.py[j]! - this.py[i]!;
        const dz = this.pz[j]! - this.pz[i]!;
        const d = Math.hypot(dx, dy, dz);
        const limit = ri + rj;
        if (d > limit) continue;
        if (this.collisions === 'bounce') {
          if (this.bouncePair(i, j, dx / (d || 1), dy / (d || 1), dz / (d || 1))) touched = true;
        } else {
          this.mergePair(i, j);
          touched = true;
          if (!this.alive[i]) break;
        }
      }
    }
    if (touched) this.bodiesCache = null;
    return touched;
  }

  private bouncePair(i: number, j: number, nx: number, ny: number, nz: number): boolean {
    const mi = this.mass[i]!;
    const mj = this.mass[j]!;
    const fi = this.fixed[i] === 1;
    const fj = this.fixed[j] === 1;
    if (fi && fj) return false;
    const rvx = this.vx[j]! - this.vx[i]!;
    const rvy = this.vy[j]! - this.vy[i]!;
    const rvz = this.vz[j]! - this.vz[i]!;
    const vn = rvx * nx + rvy * ny + rvz * nz;
    if (vn >= 0) return false;
    const e = GRAVITY_CONFIG.collisions.bounceRestitution;
    const invI = fi ? 0 : 1 / mi;
    const invJ = fj ? 0 : 1 / mj;
    const jImp = (-(1 + e) * vn) / (invI + invJ);
    if (!fi) {
      this.vx[i] = this.vx[i]! - jImp * invI * nx;
      this.vy[i] = this.vy[i]! - jImp * invI * ny;
      this.vz[i] = this.vz[i]! - jImp * invI * nz;
    }
    if (!fj) {
      this.vx[j] = this.vx[j]! + jImp * invJ * nx;
      this.vy[j] = this.vy[j]! + jImp * invJ * ny;
      this.vz[j] = this.vz[j]! + jImp * invJ * nz;
    }
    return true;
  }

  private mergePair(i: number, j: number): void {
    const mi = this.mass[i]!;
    const mj = this.mass[j]!;
    if (!(mi + mj > 0)) {
      this.alive[j] = 0;
      return;
    }
    const fixed = this.fixed[i] === 1 && this.fixed[j] === 1;
    const pi: Vec3 = [this.px[i]! * mi, this.py[i]! * mi, this.pz[i]! * mi];
    const pj: Vec3 = [this.px[j]! * mj, this.py[j]! * mj, this.pz[j]! * mj];
    const vBefore: Vec3 = [
      (this.vx[i]! * mi + this.vx[j]! * mj) / (mi + mj),
      (this.vy[i]! * mi + this.vy[j]! * mj) / (mi + mj),
      (this.vz[i]! * mi + this.vz[j]! * mj) / (mi + mj),
    ];
    const keBefore =
      0.5 * mi * (this.vx[i]! ** 2 + this.vy[i]! ** 2 + this.vz[i]! ** 2) +
      0.5 * mj * (this.vx[j]! ** 2 + this.vy[j]! ** 2 + this.vz[j]! ** 2);
    const mergedPos: Vec3 = [
      (pi[0] + pj[0]) / (mi + mj),
      (pi[1] + pj[1]) / (mi + mj),
      (pi[2] + pj[2]) / (mi + mj),
    ];
    this.mass[i] = mi + mj;
    if (this.mass[i]! > GRAVITY_CONFIG.limits.maxMassKg)
      this.mass[i] = GRAVITY_CONFIG.limits.maxMassKg;
    this.px[i] = mergedPos[0];
    this.py[i] = mergedPos[1];
    this.pz[i] = mergedPos[2];
    this.vx[i] = vBefore[0];
    this.vy[i] = vBefore[1];
    this.vz[i] = vBefore[2];
    this.physicalRadius[i] = Math.cbrt(
      (this.physicalRadius[i] ?? 0) ** 3 + (this.physicalRadius[j] ?? 0) ** 3,
    );
    this.displayRadius[i] = Math.max(this.displayRadius[i] ?? 0, this.displayRadius[j] ?? 0);
    if (this.fixed[j] && !this.fixed[i]) {
      this.fixed[i] = 0;
    }
    this.fixed[i] = fixed ? 1 : this.fixed[i]!;
    this.alive[j] = 0;
    const keAfter = 0.5 * this.mass[i]! * (vBefore[0] ** 2 + vBefore[1] ** 2 + vBefore[2] ** 2);
    const deltaKe = Math.max(0, keBefore - keAfter);
    this.heatJ += deltaKe;
    this.mergedTotal += 1;
    this.lastMerged += 1;
    this.lastMergeEvents = [
      ...this.lastMergeEvents,
      {
        absorbed: [this.ids[j] as string],
        mass: this.mass[i]!,
        deltaKeJ: deltaKe,
        velocity: vBefore,
      },
    ];
    this.bodiesCache = null;
  }

  step(dtSeconds = this.dtSeconds): GravityDiagnostics {
    this.bodiesCache = null;
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const baseDt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : this.dtSeconds;
    const adaptiveDt = this.estimatedAdaptiveDt();
    let substeps = 1;
    let subDt = baseDt;
    if (adaptiveDt < baseDt) {
      substeps = Math.min(
        GRAVITY_CONFIG.adaptive.maxSubstepsPerStep,
        Math.max(1, Math.ceil(baseDt / adaptiveDt)),
      );
      subDt = baseDt / substeps;
      this.accuracyLimited = baseDt / adaptiveDt > GRAVITY_CONFIG.adaptive.maxSubstepsPerStep;
    } else {
      this.accuracyLimited = false;
    }
    this.lastSubsteps = substeps;
    const useWasm = this.wasm !== null && this.activeMethod(this.aliveCount) === 'direct';
    if (useWasm) {
      let wasm = this.wasm as WasmGravityDirect;
      let completed = 0;
      for (let s = 0; s < substeps; s += 1) {
        const code = wasm.step(subDt);
        completed = s + 1;
        if (code !== 0) {
          this.disposeWasm();
          this.accelValid = false;
          break;
        }
        wasm.readState({
          px: this.px,
          py: this.py,
          pz: this.pz,
          vx: this.vx,
          vy: this.vy,
          vz: this.vz,
        });
        if (this.handleCollisions()) {
          this.resyncWasm();
          if (this.wasm) wasm = this.wasm;
          else this.accelValid = false;
        }
      }
      if (completed < substeps) {
        // WASM refused a step (non-finite state): finish remaining substeps in TS.
        if (!this.accelValid) this.computeAccelerations(false);
        for (let s = completed; s < substeps; s += 1) {
          const last = s === substeps - 1;
          if (this.integrator === 'yoshida4') this.yoshida(subDt, last);
          else this.leapfrog(subDt, last);
          if (this.handleCollisions()) {
            if (this.lastMerged > 0) this.computeAccelerations(last);
            if (this.wasmCore) this.resyncWasm();
          }
        }
      }
      this.accelValid = false;
      this.cachedPotential = this.potentialEnergy();
    } else {
      if (!this.accelValid) this.computeAccelerations(false);
      for (let s = 0; s < substeps; s += 1) {
        const last = s === substeps - 1;
        if (this.integrator === 'yoshida4') this.yoshida(subDt, last);
        else this.leapfrog(subDt, last);
        this.handleCollisions();
        if (this.lastMerged > 0) this.computeAccelerations(last);
      }
    }
    this.stepIndex += 1;
    this.timeSec += baseDt;
    const kinetic = this.kineticEnergy();
    const potential = this.cachedPotential;
    const total = kinetic + potential;
    if (this.energy0 === null) this.energy0 = total;
    const bary = this.barycentre();
    if (this.bary0 === null) this.bary0 = bary.position;
    const drift = Math.hypot(
      bary.position[0] - this.bary0[0],
      bary.position[1] - this.bary0[1],
      bary.position[2] - this.bary0[2],
    );
    const energyDrift =
      this.energy0 !== null && Math.abs(this.energy0) > 1e-30
        ? (total - this.energy0) / Math.abs(this.energy0)
        : 0;
    const ang = this.angularMomentum();
    const ended = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.stepMsLast = ended - started;
    const count = this.aliveCount;
    return {
      stepIndex: this.stepIndex,
      timeSec: this.timeSec,
      method: this.activeMethod(count),
      n: this.n,
      alive: count,
      kineticJ: kinetic,
      potentialJ: potential,
      totalEnergyJ: total,
      energyDriftFraction: Number.isFinite(energyDrift) ? energyDrift : 0,
      angularMomentum: ang,
      barycentre: bary.position,
      barycentreDriftM: drift,
      substepsLast: substeps,
      accuracyLimited: this.accuracyLimited,
      mergedLast: this.lastMerged,
      mergedTotal: this.mergedTotal,
      heatJ: this.heatJ,
      mergeEvents: this.lastMergeEvents,
      bodies: this.bodyStates(),
      nonFinite: this.hasNonFiniteState(kinetic, potential, total),
      stepMs: this.stepMsLast,
    };
  }

  bodyStates(): readonly GravityBodyState[] {
    if (this.bodiesCache) return this.bodiesCache;
    this.bodiesCache = this.ids.map((id, i) => ({
      id,
      position: [this.px[i] ?? 0, this.py[i] ?? 0, this.pz[i] ?? 0] as Vec3,
      velocity: [this.vx[i] ?? 0, this.vy[i] ?? 0, this.vz[i] ?? 0] as Vec3,
      massKg: this.mass[i] ?? 0,
      alive: this.alive[i] === 1,
      fixed: this.fixed[i] === 1,
      displayRadiusM: this.displayRadius[i] ?? 0,
      physicalRadiusM: this.physicalRadius[i] ?? 0,
      color: this.colors[i] ?? '#F59E0B',
      trail: this.trails[i] ?? true,
      kind: this.kinds[i] ?? 'body',
    }));
    return this.bodiesCache;
  }

  private hasNonFiniteState(kinetic: number, potential: number, total: number): boolean {
    if (!Number.isFinite(kinetic) || !Number.isFinite(potential) || !Number.isFinite(total)) {
      return true;
    }
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i]) continue;
      if (
        !Number.isFinite(this.px[i] ?? 0) ||
        !Number.isFinite(this.py[i] ?? 0) ||
        !Number.isFinite(this.pz[i] ?? 0) ||
        !Number.isFinite(this.vx[i] ?? 0) ||
        !Number.isFinite(this.vy[i] ?? 0) ||
        !Number.isFinite(this.vz[i] ?? 0)
      ) {
        return true;
      }
    }
    return false;
  }

  diagnostics(): GravityDiagnostics {
    const kinetic = this.kineticEnergy();
    const potential = this.energy0 === null ? this.potentialEnergy() : this.cachedPotential;
    const total = kinetic + potential;
    if (this.energy0 === null) {
      this.energy0 = total;
      this.cachedPotential = potential;
    }
    const bary = this.barycentre();
    if (this.bary0 === null) this.bary0 = bary.position;
    const drift = Math.hypot(
      bary.position[0] - this.bary0[0],
      bary.position[1] - this.bary0[1],
      bary.position[2] - this.bary0[2],
    );
    const energyDrift =
      this.energy0 !== null && Math.abs(this.energy0) > 1e-30
        ? (total - this.energy0) / Math.abs(this.energy0)
        : 0;
    return {
      stepIndex: this.stepIndex,
      timeSec: this.timeSec,
      method: this.activeMethod(),
      n: this.n,
      alive: this.aliveCount,
      kineticJ: kinetic,
      potentialJ: potential,
      totalEnergyJ: total,
      energyDriftFraction: Number.isFinite(energyDrift) ? energyDrift : 0,
      angularMomentum: this.angularMomentum(),
      barycentre: bary.position,
      barycentreDriftM: drift,
      substepsLast: this.lastSubsteps,
      accuracyLimited: this.accuracyLimited,
      mergedLast: this.lastMerged,
      mergedTotal: this.mergedTotal,
      heatJ: this.heatJ,
      mergeEvents: this.lastMergeEvents,
      bodies: this.bodyStates(),
      nonFinite: this.hasNonFiniteState(kinetic, potential, total),
      stepMs: this.stepMsLast,
    };
  }

  /** Ignore special bodies (test particles) in force contributions but still accelerate them. */
  hash(): string {
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    const mix = (value: number) => {
      const quant = Number.isFinite(value) ? Math.round(value * 1e9) : 0;
      h ^= BigInt.asUintN(64, BigInt(quant));
      h = (h * prime) & mask;
    };
    mix(this.stepIndex);
    for (let i = 0; i < this.n; i += 1) {
      if (!this.alive[i]) continue;
      mix(this.px[i] ?? 0);
      mix(this.py[i] ?? 0);
      mix(this.pz[i] ?? 0);
      mix(this.vx[i] ?? 0);
      mix(this.vy[i] ?? 0);
      mix(this.vz[i] ?? 0);
      mix(this.mass[i] ?? 0);
    }
    return h.toString(16).padStart(16, '0');
  }

  snapshot(): Uint8Array {
    const buffer = new Float64Array(5 + this.n * 8);
    buffer[0] = this.n;
    buffer[1] = this.stepIndex;
    buffer[2] = this.mergedTotal;
    buffer[3] = this.heatJ;
    buffer[4] = this.energy0 ?? 0;
    const offset = 5;
    for (let i = 0; i < this.n; i += 1) {
      const b = offset + i * 8;
      buffer[b] = this.px[i] ?? 0;
      buffer[b + 1] = this.py[i] ?? 0;
      buffer[b + 2] = this.pz[i] ?? 0;
      buffer[b + 3] = this.vx[i] ?? 0;
      buffer[b + 4] = this.vy[i] ?? 0;
      buffer[b + 5] = this.vz[i] ?? 0;
      buffer[b + 6] = this.mass[i] ?? 0;
      buffer[b + 7] = this.alive[i] ?? 0;
    }
    const out = new Uint8Array(buffer.buffer.slice(0));
    const bytes = new Uint8Array(out.length + 1);
    bytes[0] = 5;
    bytes.set(out, 1);
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 40) return;
    const buf = new Float64Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + bytes.byteLength),
    );
    if (buf[0] !== this.n) return;
    this.stepIndex = buf[1] ?? 0;
    this.mergedTotal = buf[2] ?? 0;
    this.heatJ = buf[3] ?? 0;
    this.energy0 = buf[4] ?? 0;
    this.timeSec = 0;
    for (let i = 0; i < this.n; i += 1) {
      const b = 5 + i * 8;
      this.px[i] = buf[b] ?? 0;
      this.py[i] = buf[b + 1] ?? 0;
      this.pz[i] = buf[b + 2] ?? 0;
      this.vx[i] = buf[b + 3] ?? 0;
      this.vy[i] = buf[b + 4] ?? 0;
      this.vz[i] = buf[b + 5] ?? 0;
      this.mass[i] = buf[b + 6] ?? 0;
      this.alive[i] = (buf[b + 7] ?? 0) > 0.5 ? 1 : 0;
    }
    this.bodiesCache = null;
    this.accelValid = false;
    this.resyncWasm();
  }

  applyDeltaV(index: number, deltaV: Vec3): boolean {
    if (index < 0 || index >= this.n || !this.alive[index] || this.fixed[index]) return false;
    this.vx[index] = (this.vx[index] ?? 0) + deltaV[0];
    this.vy[index] = (this.vy[index] ?? 0) + deltaV[1];
    this.vz[index] = (this.vz[index] ?? 0) + deltaV[2];
    this.bodiesCache = null;
    this.accelValid = false;
    this.syncWasmKinematics();
    return true;
  }

  /** Release the optional WASM handle. */
  dispose(): void {
    this.disposeWasm();
  }

  indexOf(id: string): number {
    return this.ids.indexOf(id);
  }
}

/** Integrate one test body around frozen massive bodies with the same force model. */
export function predictTrajectory(
  bodies: readonly { readonly massKg: number; readonly position: Vec3 }[],
  start: { readonly position: Vec3; readonly velocity: Vec3 },
  options: {
    readonly G?: number;
    readonly softeningM?: number;
    readonly integrator?: 'leapfrog' | 'yoshida4';
    readonly dtSeconds: number;
    readonly steps: number;
    readonly sampleEvery?: number;
  },
): Vec3[] {
  const Gc = options.G ?? G;
  const eps2 = (options.softeningM ?? 0) ** 2;
  const dt = options.dtSeconds;
  const sampleEvery = Math.max(1, options.sampleEvery ?? 4);
  const pos: Vec3 = [...start.position];
  const vel: Vec3 = [...start.velocity];
  const acc = (p: Vec3): Vec3 => {
    let ax = 0;
    let ay = 0;
    let az = 0;
    for (const body of bodies) {
      if (!(body.massKg > 0)) continue;
      const dx = body.position[0] - p[0];
      const dy = body.position[1] - p[1];
      const dz = body.position[2] - p[2];
      const d2 = dx * dx + dy * dy + dz * dz + eps2;
      const denom = d2 * Math.sqrt(d2);
      if (!(denom > 0)) continue;
      const f = (Gc * body.massKg) / denom;
      ax += dx * f;
      ay += dy * f;
      az += dz * f;
    }
    return [ax, ay, az];
  };
  const points: Vec3[] = [[...pos] as Vec3];
  const leap = (h: number): void => {
    const a = acc(pos);
    vel[0] += a[0] * (h / 2);
    vel[1] += a[1] * (h / 2);
    vel[2] += a[2] * (h / 2);
    pos[0] += vel[0] * h;
    pos[1] += vel[1] * h;
    pos[2] += vel[2] * h;
    const a2 = acc(pos);
    vel[0] += a2[0] * (h / 2);
    vel[1] += a2[1] * (h / 2);
    vel[2] += a2[2] * (h / 2);
  };
  for (let s = 1; s <= options.steps; s += 1) {
    if (options.integrator === 'yoshida4') {
      leap(GRAVITY_CONFIG.yoshida.w1 * dt);
      leap(GRAVITY_CONFIG.yoshida.w0 * dt);
      leap(GRAVITY_CONFIG.yoshida.w1 * dt);
    } else {
      leap(dt);
    }
    if (s % sampleEvery === 0 || s === options.steps) points.push([...pos] as Vec3);
    if (!Number.isFinite(pos[0] + pos[1] + pos[2] + vel[0] + vel[1] + vel[2])) break;
    if (Math.hypot(pos[0], pos[1], pos[2]) > 1e18) break;
  }
  return points;
}

export function computeForceDirect(
  positions: readonly Vec3[],
  masses: readonly number[],
  Gc = G,
  eps = 0,
): Vec3[] {
  const n = positions.length;
  const out: Vec3[] = Array.from({ length: n }, () => [0, 0, 0] as Vec3);
  const eps2 = eps * eps;
  for (let i = 0; i < n; i += 1) {
    const pi = positions[i]!;
    for (let j = i + 1; j < n; j += 1) {
      const pj = positions[j]!;
      const dx = pj[0] - pi[0];
      const dy = pj[1] - pi[1];
      const dz = pj[2] - pi[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const denom = (d2 + eps2) * Math.sqrt(d2 + eps2);
      if (!(denom > 0)) continue;
      const f = Gc / denom;
      const mi = masses[i] ?? 0;
      const mj = masses[j] ?? 0;
      out[i]![0] += f * mj * dx;
      out[i]![1] += f * mj * dy;
      out[i]![2] += f * mj * dz;
      out[j]![0] -= f * mi * dx;
      out[j]![1] -= f * mi * dy;
      out[j]![2] -= f * mi * dz;
    }
  }
  return out;
}

export function computeForceBarnesHut(
  positions: readonly Vec3[],
  masses: readonly number[],
  theta: number,
  Gc = G,
  eps = 0,
): Vec3[] {
  const sys = new GravitySystem(
    positions.map((p, i) => ({
      id: String(i),
      massKg: masses[i] ?? 0,
      position: p,
      velocity: [0, 0, 0],
      displayRadiusM: 0,
    })),
    { G: Gc, softeningM: eps, method: 'barnes-hut', theta, deterministic: true },
  );
  const out: Vec3[] = Array.from({ length: sys.n }, () => [0, 0, 0] as Vec3);
  (sys as unknown as { computeAccelerations(): void }).computeAccelerations();
  const ax = (sys as unknown as { ax: Float64Array }).ax;
  const ay = (sys as unknown as { ay: Float64Array }).ay;
  const az = (sys as unknown as { az: Float64Array }).az;
  for (let i = 0; i < sys.n; i += 1) out[i] = [ax[i] ?? 0, ay[i] ?? 0, az[i] ?? 0];
  return out;
}
