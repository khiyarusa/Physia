import { WAVES_CONFIG } from '../../config/waves';

export type OpticsKind =
  | 'laser'
  | 'source'
  | 'lens'
  | 'mirror'
  | 'prism'
  | 'slab'
  | 'aperture'
  | 'screen'
  | 'shutter';

export interface OpticsComponent {
  id: string;
  kind: OpticsKind;
  xM: number;
  yM: number;
  angleDeg?: number;
  focalM?: number;
  radiusM?: number;
  heightM?: number;
  widthM?: number;
  thicknessM?: number;
  n?: number;
  material?: string;
  dispersion?: boolean;
  apexDeg?: number;
  wavelengthNm?: number;
  spreadDeg?: number;
  rayCount?: number;
  enabled?: boolean;
}

export interface RaySettings {
  readonly rayCount?: number;
  readonly maxBounces?: number;
  readonly fresnelSplit?: boolean;
  readonly wavelengthNm?: number;
  readonly spreadingDeg?: number;
}

export interface RaySegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly wavelengthNm: number;
  readonly intensity: number;
  readonly componentId: string;
  readonly bounce: number;
}

export interface ScreenHit {
  readonly x: number;
  readonly y: number;
  readonly wavelengthNm: number;
  readonly intensity: number;
  readonly bin: number;
}

export interface RayTraceResult {
  readonly segments: readonly RaySegment[];
  readonly hits: readonly ScreenHit[];
  readonly screenIrradiance: Float32Array;
  readonly sourceCount: number;
  readonly rayCount: number;
  readonly prunedCount: number;
  readonly maxBounces: number;
  readonly nonFinite: boolean;
}

export interface OpticsDiagnostics {
  readonly timeSec: number;
  readonly components: readonly OpticsComponent[];
  readonly segments: readonly RaySegment[];
  readonly hits: readonly ScreenHit[];
  readonly screenIrradiance: Float32Array;
  readonly rayCount: number;
  readonly prunedCount: number;
  readonly nonFinite: boolean;
  readonly stepMs: number;
  readonly trace: RayTraceResult;
}

const DEG = Math.PI / 180;

function normalize(v: readonly [number, number]): [number, number] {
  const l = Math.hypot(v[0], v[1]);
  return l > 1e-12 ? [v[0] / l, v[1] / l] : [1, 0];
}

export function snellAngle(theta1Rad: number, n1: number, n2: number): number | null {
  if (!(n1 > 0) || !(n2 > 0)) return null;
  const s = (n1 / n2) * Math.sin(theta1Rad);
  if (Math.abs(s) > 1) return null;
  return Math.asin(s);
}

export function criticalAngle(n1: number, n2: number): number | null {
  if (!(n1 > 0) || !(n2 > 0) || n1 <= n2) return null;
  return Math.asin(Math.min(1, n2 / n1));
}

/**
 * Vector Snell refraction. `normal` points along the incident ray's half-space
 * (into the interface / along travel), so cosI = dir·normal > 0.
 */
export function refractVector(
  dirIn: readonly [number, number],
  normalIn: readonly [number, number],
  n1: number,
  n2: number,
): {
  readonly dir: [number, number];
  readonly tir: boolean;
  readonly reflected: [number, number];
  readonly r: number;
} {
  const d = normalize(dirIn);
  const n = normalize(normalIn);
  const cosI = Math.max(0, d[0] * n[0] + d[1] * n[1]);
  const reflected: [number, number] = normalize([d[0] - 2 * cosI * n[0], d[1] - 2 * cosI * n[1]]);
  const eta = n1 / n2;
  const sinT2 = eta * eta * Math.max(0, 1 - cosI * cosI);
  if (sinT2 > 1) {
    return { dir: reflected, tir: true, reflected, r: 1 };
  }
  const cosT = Math.sqrt(Math.max(0, 1 - sinT2));
  const k = eta * cosI - cosT;
  const dir = normalize([eta * d[0] - k * n[0], eta * d[1] - k * n[1]]);
  const fres = fresnelUnpolarized(Math.acos(Math.min(1, cosI)), n1, n2);
  return { dir, tir: false, reflected, r: fres.r };
}

export function fresnelUnpolarized(
  theta1Rad: number,
  n1: number,
  n2: number,
): { readonly r: number; readonly t: number } {
  const sinT = (n1 / n2) * Math.sin(theta1Rad);
  if (Math.abs(sinT) >= 1) return { r: 1, t: 0 };
  const cosI = Math.cos(theta1Rad);
  const cosT = Math.sqrt(Math.max(0, 1 - sinT * sinT));
  const rs = (n1 * cosI - n2 * cosT) / Math.max(1e-12, n1 * cosI + n2 * cosT);
  const rp = (n2 * cosI - n1 * cosT) / Math.max(1e-12, n2 * cosI + n1 * cosT);
  const r = Math.max(0, Math.min(1, 0.5 * (rs * rs + rp * rp)));
  return { r, t: 1 - r };
}

export function refractiveIndex(
  materialOrN: string | number,
  wavelengthNm: number = WAVES_CONFIG.optics.defaultWavelengthNm,
): number {
  if (typeof materialOrN === 'number') return materialOrN;
  const mat = (
    WAVES_CONFIG.materials as Record<
      string,
      { readonly n: number; readonly A: number; readonly B: number }
    >
  )[materialOrN];
  if (!mat) return 1.5;
  const lambdaUm = wavelengthNm / 1000;
  return mat.A + mat.B / (lambdaUm * lambdaUm);
}

export function thinLensImage(
  focalM: number,
  dObjectM: number,
): { dImageM: number; magnification: number; infinite: boolean; virtual: boolean } {
  const denom = dObjectM - focalM;
  if (Math.abs(denom) < 1e-12) {
    return {
      dImageM: Number.POSITIVE_INFINITY,
      magnification: Number.POSITIVE_INFINITY,
      infinite: true,
      virtual: false,
    };
  }
  const dImageM = (dObjectM * focalM) / denom;
  return { dImageM, magnification: -dImageM / dObjectM, infinite: false, virtual: dImageM < 0 };
}

export function prismDeviationAnalytic(
  n: number,
  apexDeg: number,
  incidenceDeg: number,
): { readonly deviationDeg: number; readonly tir: boolean; readonly exitDeg: number | null } {
  const A = apexDeg * DEG;
  const theta1 = Math.abs(incidenceDeg) * DEG;
  const theta2 = snellAngle(theta1, 1.0003, n);
  if (theta2 === null) return { deviationDeg: 0, tir: true, exitDeg: null };
  const theta3 = A - theta2;
  if (theta3 < 0) return { deviationDeg: 0, tir: true, exitDeg: null };
  const theta4 = snellAngle(theta3, n, 1.0003);
  if (theta4 === null) return { deviationDeg: 0, tir: true, exitDeg: null };
  return { deviationDeg: (theta1 + theta4 - A) / DEG, tir: false, exitDeg: theta4 / DEG };
}

export function wavelengthToRgb(nm: number): [number, number, number] {
  if (nm < 380 || nm > 750) return [160, 160, 170];
  let r = 0;
  let g = 0;
  let b = 0;
  if (nm < 440) {
    r = -(nm - 440) / 60;
    b = 1;
  } else if (nm < 490) {
    g = (nm - 440) / 50;
    b = 1;
  } else if (nm < 510) {
    g = 1;
    b = -(nm - 510) / 20;
  } else if (nm < 580) {
    r = (nm - 510) / 70;
    g = 1;
  } else if (nm < 645) {
    r = 1;
    g = -(nm - 645) / 65;
  } else {
    r = 1;
  }
  return [Math.round(255 * r), Math.round(255 * g), Math.round(255 * b)];
}

interface ActiveRay {
  x: number;
  y: number;
  dx: number;
  dy: number;
  wavelengthNm: number;
  intensity: number;
  bounce: number;
  lastComponent: string;
  inside: string | null;
}

function segmentIntersection(
  x: number,
  y: number,
  dx: number,
  dy: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): { t: number; px: number; py: number; nx: number; ny: number } | null {
  const sx = x2 - x1;
  const sy = y2 - y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const qx = x1 - x;
  const qy = y1 - y;
  const t = (qx * sy - qy * sx) / denom;
  const u = (qx * dy - qy * dx) / denom;
  if (t <= 1e-7 || u < 0 || u > 1) return null;
  const px = x + dx * t;
  const py = y + dy * t;
  let nx = -sy;
  let ny = sx;
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  if (dx * nx + dy * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { t, px, py, nx, ny };
}

function prismVertices(c: OpticsComponent): [number, number][] {
  const h = c.heightM ?? 0.12;
  const apex = (c.apexDeg ?? 60) * DEG;
  const halfBase = h * Math.tan(apex / 2);
  const ang = (c.angleDeg ?? 0) * DEG;
  const local: [number, number][] = [
    [0, -h / 2],
    [-halfBase, h / 2],
    [halfBase, h / 2],
  ];
  return local.map(([x, y]) => [
    c.xM + x * Math.cos(ang) - y * Math.sin(ang),
    c.yM + x * Math.sin(ang) + y * Math.cos(ang),
  ]);
}

export class OpticsBench {
  components: OpticsComponent[];
  settings: Required<RaySettings>;
  timeSec = 0;
  nonFinite = false;
  private cache: RayTraceResult | null = null;

  constructor(components: readonly OpticsComponent[] = [], settings?: RaySettings) {
    this.components = components.map((c) => ({ ...c }));
    this.settings = {
      rayCount: settings?.rayCount ?? WAVES_CONFIG.optics.defaultRayCount,
      maxBounces: settings?.maxBounces ?? WAVES_CONFIG.optics.maxBounces,
      fresnelSplit: settings?.fresnelSplit ?? false,
      wavelengthNm: settings?.wavelengthNm ?? WAVES_CONFIG.optics.defaultWavelengthNm,
      spreadingDeg: settings?.spreadingDeg ?? 10,
    };
  }

  setComponents(components: readonly OpticsComponent[]): void {
    this.components = components.map((c) => ({ ...c }));
    this.cache = null;
  }

  updateComponent(id: string, patch: Partial<OpticsComponent>): boolean {
    const idx = this.components.findIndex((c) => c.id === id);
    if (idx < 0) return false;
    this.components[idx] = { ...this.components[idx]!, ...patch };
    this.cache = null;
    return true;
  }

  setRaySettings(patch: Partial<RaySettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.cache = null;
  }

  trace(): RayTraceResult {
    const segments: RaySegment[] = [];
    const hits: ScreenHit[] = [];
    const bins = WAVES_CONFIG.optics.screenBins;
    const screenIrradiance = new Float32Array(bins);
    const maxRays = Math.max(
      4,
      Math.min(WAVES_CONFIG.optics.raysByTier.high, this.settings.rayCount * 8),
    );
    const sources = this.components.filter((c) => c.kind === 'laser' || c.kind === 'source');
    const screens = this.components.filter((c) => c.kind === 'screen');
    const rays: ActiveRay[] = [];
    let prunedCount = 0;
    for (const src of sources) {
      if (src.enabled === false) continue;
      const count = Math.max(1, Math.round(src.rayCount ?? this.settings.rayCount));
      const spread = (src.spreadDeg ?? this.settings.spreadingDeg) * DEG;
      const baseAngle = (src.angleDeg ?? 0) * DEG;
      const wl = src.wavelengthNm ?? this.settings.wavelengthNm;
      for (let k = 0; k < count; k += 1) {
        const frac = count > 1 ? k / (count - 1) - 0.5 : 0;
        const ang = baseAngle + frac * spread;
        rays.push({
          x: src.xM,
          y: src.yM,
          dx: Math.cos(ang),
          dy: Math.sin(ang),
          wavelengthNm: wl,
          intensity: 1 / count,
          bounce: 0,
          lastComponent: src.id,
          inside: null,
        });
      }
    }
    let processed = 0;
    while (rays.length > 0) {
      const ray = rays.shift()!;
      processed += 1;
      if (processed > maxRays) {
        prunedCount += 1;
        continue;
      }
      if (ray.bounce > this.settings.maxBounces) {
        prunedCount += 1;
        continue;
      }
      let best: {
        t: number;
        kind: OpticsKind;
        comp: OpticsComponent;
        px: number;
        py: number;
        nx: number;
        ny: number;
        faceId: string;
      } | null = null;
      for (const comp of this.components) {
        if (
          comp.id === ray.lastComponent &&
          !(ray.inside === comp.id && (comp.kind === 'prism' || comp.kind === 'slab'))
        )
          continue;
        if (comp.enabled === false && comp.kind !== 'shutter') continue;
        if (comp.kind === 'laser' || comp.kind === 'source') continue;
        if (comp.kind === 'screen') {
          const half = (comp.heightM ?? 0.16) / 2;
          const x = comp.xM;
          if (Math.abs(ray.dx) > 1e-9) {
            const t = (x - ray.x) / ray.dx;
            if (t > 1e-7) {
              const py = ray.y + ray.dy * t;
              if (Math.abs(py - comp.yM) <= half && (!best || t < best.t)) {
                best = {
                  t,
                  kind: 'screen',
                  comp,
                  px: x,
                  py,
                  nx: -Math.sign(ray.dx),
                  ny: 0,
                  faceId: comp.id,
                };
              }
            }
          }
          continue;
        }
        if (comp.kind === 'lens') {
          const half = (comp.heightM ?? 0.08) / 2;
          if (Math.abs(ray.dx) > 1e-9) {
            const t = (comp.xM - ray.x) / ray.dx;
            if (t > 1e-7) {
              const py = ray.y + ray.dy * t;
              if (Math.abs(py - comp.yM) <= half && (!best || t < best.t)) {
                best = {
                  t,
                  kind: 'lens',
                  comp,
                  px: comp.xM,
                  py,
                  nx: -Math.sign(ray.dx),
                  ny: 0,
                  faceId: comp.id,
                };
              }
            }
          }
          continue;
        }
        if (comp.kind === 'mirror' || comp.kind === 'shutter' || comp.kind === 'aperture') {
          const half = (comp.heightM ?? 0.16) / 2;
          const ang = (comp.angleDeg ?? (comp.kind === 'mirror' ? 0 : 90)) * DEG;
          const x1 = comp.xM - Math.cos(ang) * half;
          const y1 = comp.yM - Math.sin(ang) * half;
          const x2 = comp.xM + Math.cos(ang) * half;
          const y2 = comp.yM + Math.sin(ang) * half;
          if (comp.kind === 'aperture') {
            // aperture is vertical opening; only the opaque rims block
            const openHalf = comp.radiusM ?? 0.02;
            const ix = comp.xM;
            if (Math.abs(ray.dx) > 1e-9) {
              const t = (ix - ray.x) / ray.dx;
              if (t > 1e-7) {
                const py = ray.y + ray.dy * t;
                const dist = Math.abs(py - comp.yM);
                if (dist > openHalf && dist <= half && (!best || t < best.t)) {
                  best = {
                    t,
                    kind: 'aperture',
                    comp,
                    px: ix,
                    py,
                    nx: -Math.sign(ray.dx),
                    ny: 0,
                    faceId: comp.id,
                  };
                }
              }
            }
            continue;
          }
          const hit = segmentIntersection(ray.x, ray.y, ray.dx, ray.dy, x1, y1, x2, y2);
          if (hit && (!best || hit.t < best.t)) {
            // shutter: enabled === false means closed/blocking; open shutter passes rays (ignore)
            if (comp.kind === 'shutter' && comp.enabled !== false) continue;
            best = {
              t: hit.t,
              kind: comp.kind,
              comp,
              px: hit.px,
              py: hit.py,
              nx: hit.nx,
              ny: hit.ny,
              faceId: comp.id,
            };
          }
          continue;
        }
        if (comp.kind === 'slab' || comp.kind === 'prism') {
          const verts =
            comp.kind === 'prism'
              ? prismVertices(comp)
              : [
                  [comp.xM - (comp.widthM ?? 0.2) / 2, comp.yM - (comp.heightM ?? 0.1) / 2] as [
                    number,
                    number,
                  ],
                  [comp.xM + (comp.widthM ?? 0.2) / 2, comp.yM - (comp.heightM ?? 0.1) / 2] as [
                    number,
                    number,
                  ],
                  [comp.xM + (comp.widthM ?? 0.2) / 2, comp.yM + (comp.heightM ?? 0.1) / 2] as [
                    number,
                    number,
                  ],
                  [comp.xM - (comp.widthM ?? 0.2) / 2, comp.yM + (comp.heightM ?? 0.1) / 2] as [
                    number,
                    number,
                  ],
                ];
          for (let i = 0; i < verts.length; i += 1) {
            const a = verts[i]!;
            const b = verts[(i + 1) % verts.length]!;
            const hit = segmentIntersection(ray.x, ray.y, ray.dx, ray.dy, a[0], a[1], b[0], b[1]);
            if (hit && (!best || hit.t < best.t)) {
              best = {
                t: hit.t,
                kind: comp.kind,
                comp,
                px: hit.px,
                py: hit.py,
                nx: hit.nx,
                ny: hit.ny,
                faceId: `${comp.id}#${i}`,
              };
            }
          }
          continue;
        }
      }
      if (!best) {
        const ex = ray.x + ray.dx * 3;
        const ey = ray.y + ray.dy * 3;
        segments.push({
          x1: ray.x,
          y1: ray.y,
          x2: ex,
          y2: ey,
          wavelengthNm: ray.wavelengthNm,
          intensity: ray.intensity,
          componentId: 'none',
          bounce: ray.bounce,
        });
        continue;
      }
      const segEnd = { x: best.px, y: best.py };
      segments.push({
        x1: ray.x,
        y1: ray.y,
        x2: segEnd.x,
        y2: segEnd.y,
        wavelengthNm: ray.wavelengthNm,
        intensity: ray.intensity,
        componentId: best.comp.id,
        bounce: ray.bounce,
      });
      if (best.kind === 'screen') {
        const half = (best.comp.heightM ?? 0.16) / 2;
        const bin = Math.max(
          0,
          Math.min(
            bins - 1,
            Math.round(((best.py - best.comp.yM) / (2 * half) + 0.5) * (bins - 1)),
          ),
        );
        const intensity = ray.intensity;
        screenIrradiance[bin] = (screenIrradiance[bin] ?? 0) + intensity;
        hits.push({ x: best.px, y: best.py, wavelengthNm: ray.wavelengthNm, intensity, bin });
        continue;
      }
      if (best.kind === 'mirror') {
        const dot = ray.dx * best.nx + ray.dy * best.ny;
        const rdx = ray.dx - 2 * dot * best.nx;
        const rdy = ray.dy - 2 * dot * best.ny;
        rays.push({
          ...ray,
          x: best.px,
          y: best.py,
          dx: rdx,
          dy: rdy,
          bounce: ray.bounce + 1,
          lastComponent: best.comp.id,
        });
        continue;
      }
      if (best.kind === 'aperture' || best.kind === 'shutter') {
        // absorbed/blocked
        continue;
      }
      if (best.kind === 'lens') {
        const f = best.comp.focalM ?? WAVES_CONFIG.optics.defaultFocalM;
        const yRel = best.py - best.comp.yM;
        // thin-lens plane transformation: slope change = -y/f (paraxial thin lens)
        const ndx = ray.dx;
        const ndy = ray.dy - ray.dx * (yRel / f);
        const [dx, dy] = normalize([ndx, ndy]);
        rays.push({
          ...ray,
          x: best.px,
          y: best.py,
          dx,
          dy,
          bounce: ray.bounce + 1,
          lastComponent: best.comp.id,
        });
        continue;
      }
      if (best.kind === 'slab' || best.kind === 'prism') {
        // determine whether ray was inside this component before hitting the face
        const wasInside = ray.inside === best.comp.id;
        const nGlass = best.comp.dispersion
          ? refractiveIndex(best.comp.material ?? 'crown', ray.wavelengthNm)
          : (best.comp.n ?? refractiveIndex(best.comp.material ?? 'crown', 587));
        const nOut = WAVES_CONFIG.materials.air.n;
        const n1 = wasInside ? nGlass : nOut;
        const n2 = wasInside ? nOut : nGlass;
        const refr = refractVector([ray.dx, ray.dy], [best.nx, best.ny], n1, n2);
        if (refr.tir || refr.r > 0) {
          // reflection branch
          if (
            this.settings.fresnelSplit &&
            rays.length + 1 < maxRays &&
            refr.r > 0.001 &&
            !refr.tir
          ) {
            rays.push({
              ...ray,
              x: best.px,
              y: best.py,
              dx: refr.reflected[0],
              dy: refr.reflected[1],
              intensity: ray.intensity * refr.r,
              bounce: ray.bounce + 1,
              lastComponent: best.comp.id,
            });
          }
          if (refr.tir) {
            rays.push({
              ...ray,
              x: best.px,
              y: best.py,
              dx: refr.reflected[0],
              dy: refr.reflected[1],
              bounce: ray.bounce + 1,
              lastComponent: best.comp.id,
            });
            continue;
          }
        }
        const out = refractVector([ray.dx, ray.dy], [best.nx, best.ny], n1, n2);
        const intensity = this.settings.fresnelSplit ? ray.intensity * (1 - out.r) : ray.intensity;
        rays.push({
          ...ray,
          x: best.px,
          y: best.py,
          dx: out.dir[0],
          dy: out.dir[1],
          intensity,
          bounce: ray.bounce + 1,
          lastComponent: best.comp.id,
          inside: wasInside ? null : best.comp.id,
        });
        continue;
      }
    }
    void screens;
    const nonFinite =
      !segments.every((s) => Number.isFinite(s.x1 + s.y1 + s.x2 + s.y2 + s.intensity)) ||
      !hits.every((h) => Number.isFinite(h.x + h.y));
    return {
      segments,
      hits,
      screenIrradiance,
      sourceCount: sources.length,
      rayCount: processed,
      prunedCount,
      maxBounces: this.settings.maxBounces,
      nonFinite,
    };
  }

  step(dt: number): OpticsDiagnostics {
    const started = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.timeSec += safeDt;
    const trace = this.trace();
    this.cache = trace;
    if (trace.nonFinite) this.nonFinite = true;
    return {
      timeSec: this.timeSec,
      components: this.components,
      segments: trace.segments,
      hits: trace.hits,
      screenIrradiance: trace.screenIrradiance,
      rayCount: trace.rayCount,
      prunedCount: trace.prunedCount,
      nonFinite: trace.nonFinite,
      stepMs: typeof performance !== 'undefined' ? performance.now() - started : 0,
      trace,
    };
  }

  diagnostics(stepMs = 0): OpticsDiagnostics {
    const trace = this.cache ?? this.trace();
    return {
      timeSec: this.timeSec,
      components: this.components,
      segments: trace.segments,
      hits: trace.hits,
      screenIrradiance: trace.screenIrradiance,
      rayCount: trace.rayCount,
      prunedCount: trace.prunedCount,
      nonFinite: trace.nonFinite,
      stepMs,
      trace,
    };
  }

  hash(): string {
    let h = 0xcbf29ce484222325n;
    const prime = 0x100000001b3n;
    const mask = 0xffffffffffffffffn;
    const mix = (v: number): void => {
      const q = Number.isFinite(v) ? Math.round(v * 1e5) : 0;
      h ^= BigInt.asUintN(64, BigInt(q));
      h = (h * prime) & mask;
    };
    const trace = this.trace();
    mix(this.timeSec);
    for (const s of trace.segments) {
      mix(s.x1);
      mix(s.y1);
      mix(s.x2);
      mix(s.y2);
    }
    return h.toString(16).padStart(16, '0');
  }

  snapshot(): Uint8Array {
    const trace = this.trace();
    const buf = new Float64Array(2 + trace.segments.length * 4 + trace.hits.length * 4);
    buf[0] = this.timeSec;
    buf[1] = trace.segments.length;
    let p = 2;
    for (const s of trace.segments) {
      buf[p++] = s.x1;
      buf[p++] = s.y1;
      buf[p++] = s.x2;
      buf[p++] = s.y2;
    }
    for (const h of trace.hits) {
      buf[p++] = h.x;
      buf[p++] = h.y;
      buf[p++] = h.wavelengthNm;
      buf[p++] = h.intensity;
    }
    const bytes = new Uint8Array(1 + buf.byteLength);
    bytes[0] = 11;
    bytes.set(new Uint8Array(buf.buffer), 1);
    return bytes;
  }

  restore(bytes: Uint8Array): void {
    if (bytes.length < 1 + 16) return;
    const buf = new Float64Array(
      bytes.buffer.slice(bytes.byteOffset + 1, bytes.byteOffset + bytes.byteLength),
    );
    this.timeSec = buf[0] ?? 0;
    this.cache = null;
  }
}

/** Trace a geometry from the first laser through the bench and report the first exit direction. */
export function traceFirstLaser(bench: OpticsBench): {
  readonly inAngleRad: number;
  readonly outAngleRad: number;
  readonly deviationRad: number;
  readonly tir: boolean;
} | null {
  const laser = bench.components.find((c) => c.kind === 'laser');
  if (!laser) return null;
  const trace = bench.trace();
  if (trace.segments.length === 0) return null;
  const last = trace.segments[trace.segments.length - 1]!;
  if (trace.segments.length < 2) return null;
  const inAng = (laser.angleDeg ?? 0) * DEG;
  const outAng = Math.atan2(last.y2 - last.y1, last.x2 - last.x1);
  const diff = Math.atan2(Math.sin(outAng - inAng), Math.cos(outAng - inAng));
  return { inAngleRad: inAng, outAngleRad: outAng, deviationRad: diff, tir: false };
}
