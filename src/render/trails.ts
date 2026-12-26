import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  LineBasicMaterial,
  LineSegments,
  type Material,
} from 'three';
import { RENDER_CONFIG } from '../config/render';
import type { Transform } from './types';

interface TrailHistory {
  readonly id: string;
  readonly points: Float32Array;
  count: number;
  head: number;
}

/** Pooled exact-position motion trails (read-only history; never feeds physics). */
export class TrailSystem {
  readonly mesh: LineSegments;
  private readonly geometry: BufferGeometry;
  private readonly material: Material;
  private readonly histories = new Map<string, TrailHistory>();
  private readonly maxBodies: number;
  private readonly segments: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private lastUpdate = 0;

  constructor(
    options: {
      readonly maxBodies?: number;
      readonly segments?: number;
      readonly color?: string;
    } = {},
  ) {
    const cfg = RENDER_CONFIG.trails;
    this.maxBodies = options.maxBodies ?? cfg.maxBodies;
    this.segments = options.segments ?? cfg.segmentsPerBody;
    this.positions = new Float32Array(this.maxBodies * this.segments * 2 * 3);
    this.colors = new Float32Array(this.maxBodies * this.segments * 2 * 3);
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new BufferAttribute(this.colors, 3));
    this.material = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: cfg.opacity,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const base = new Color(options.color ?? '#38bdf8');
    for (let b = 0; b < this.maxBodies; b += 1) {
      const c = base.clone().offsetHSL((b * 0.07) % 1, 0, 0);
      for (let s = 0; s < this.segments * 2; s += 1) {
        const fade = 1 - s / (this.segments * 2);
        this.colors[(b * this.segments * 2 + s) * 3] = c.r * fade;
        this.colors[(b * this.segments * 2 + s) * 3 + 1] = c.g * fade;
        this.colors[(b * this.segments * 2 + s) * 3 + 2] = c.b * fade;
      }
    }
    this.mesh = new LineSegments(this.geometry, this.material);
    this.mesh.name = 'physia-trails';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  setColor(color: string): void {
    (this.material as LineBasicMaterial).color.setStyle(color);
  }

  clear(): void {
    this.histories.clear();
    this.positions.fill(0);
    this.geometry.getAttribute('position').needsUpdate = true;
  }

  update(transforms: ReadonlyMap<string, Transform>, deltaSeconds: number, reset = false): void {
    if (reset) {
      this.clear();
      this.lastUpdate = RENDER_CONFIG.trails.sampleIntervalSec;
    }
    if (deltaSeconds > 0) {
      this.lastUpdate += deltaSeconds;
      if (this.lastUpdate < RENDER_CONFIG.trails.sampleIntervalSec) return;
      this.lastUpdate = 0;
    }
    let active = 0;
    for (const [id, transform] of transforms) {
      if (active >= this.maxBodies) break;
      if (id.includes('floor') || id.includes('ground')) continue;
      let history = this.histories.get(id);
      if (!history) {
        history = {
          id,
          points: new Float32Array(this.segments * 3),
          count: 0,
          head: 0,
        };
        this.histories.set(id, history);
      }
      const idx = history.head % this.segments;
      history.points[idx * 3] = transform.position[0];
      history.points[idx * 3 + 1] = transform.position[1];
      history.points[idx * 3 + 2] = transform.position[2];
      history.head += 1;
      history.count = Math.min(this.segments, history.count + 1);
      const base = active * this.segments * 2 * 3;
      for (let s = 0; s < this.segments; s += 1) {
        const off = base + s * 6;
        if (s + 1 >= history.count) {
          this.positions[off] = 0;
          this.positions[off + 1] = 0;
          this.positions[off + 2] = 0;
          this.positions[off + 3] = 0;
          this.positions[off + 4] = 0;
          this.positions[off + 5] = 0;
          continue;
        }
        const a = (((history.head - 1 - s) % this.segments) + this.segments) % this.segments;
        const b = (((history.head - 2 - s) % this.segments) + this.segments) % this.segments;
        this.positions[off] = history.points[a * 3]!;
        this.positions[off + 1] = history.points[a * 3 + 1]!;
        this.positions[off + 2] = history.points[a * 3 + 2]!;
        this.positions[off + 3] = history.points[b * 3]!;
        this.positions[off + 4] = history.points[b * 3 + 1]!;
        this.positions[off + 5] = history.points[b * 3 + 2]!;
      }
      active += 1;
    }
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
