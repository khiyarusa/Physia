import type { SceneDocument, Vec3 } from '../../sim/ir';

export interface PickHit {
  readonly entityId: string;
  readonly distance: number;
}

interface Aabb {
  readonly min: Vec3;
  readonly max: Vec3;
}

export class SpatialPickIndex {
  private readonly cells = new Map<string, string[]>();
  private readonly boxes = new Map<string, Aabb>();
  readonly cellSize: number;

  constructor(doc: SceneDocument, cellSize = 2) {
    this.cellSize = cellSize;
    for (const entity of doc.entities) {
      if (entity.visible === false) continue;
      const half: Vec3 = [
        entity.appearance.size[0] / 2,
        entity.appearance.size[1] / 2,
        entity.appearance.size[2] / 2,
      ];
      const box: Aabb = {
        min: [
          entity.position[0] - half[0],
          entity.position[1] - half[1],
          entity.position[2] - half[2],
        ],
        max: [
          entity.position[0] + half[0],
          entity.position[1] + half[1],
          entity.position[2] + half[2],
        ],
      };
      this.boxes.set(entity.id, box);
      const cx0 = Math.floor(box.min[0] / cellSize);
      const cx1 = Math.floor(box.max[0] / cellSize);
      const cz0 = Math.floor(box.min[2] / cellSize);
      const cz1 = Math.floor(box.max[2] / cellSize);
      for (let cx = cx0; cx <= cx1; cx += 1) {
        for (let cz = cz0; cz <= cz1; cz += 1) {
          const key = `${cx},${cz}`;
          const list = this.cells.get(key) ?? [];
          list.push(entity.id);
          this.cells.set(key, list);
        }
      }
    }
  }

  pick(
    origin: readonly [number, number, number],
    direction: readonly [number, number, number],
    maxDistance = 200,
  ): PickHit | null {
    const len = Math.hypot(direction[0], direction[1], direction[2]) || 1;
    const dx = direction[0] / len;
    const dy = direction[1] / len;
    const dz = direction[2] / len;
    const seen = new Set<string>();
    const step = this.cellSize * 0.5;
    let best: PickHit | null = null;
    const maxT = Math.min(maxDistance, 200);
    for (let t = 0; t <= maxT; t += step) {
      const px = origin[0] + dx * t;
      const pz = origin[2] + dz * t;
      const key = `${Math.floor(px / this.cellSize)},${Math.floor(pz / this.cellSize)}`;
      const ids = this.cells.get(key);
      if (!ids) continue;
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        const box = this.boxes.get(id);
        if (!box) continue;
        const hitT = rayBox(origin, [dx, dy, dz], box, maxT);
        if (hitT !== null && (!best || hitT < best.distance)) {
          best = { entityId: id, distance: hitT };
        }
      }
      if (best && t > best.distance) break;
    }
    return best;
  }
}

export function rayBox(
  origin: readonly [number, number, number],
  direction: readonly [number, number, number],
  box: Aabb,
  maxDistance: number,
): number | null {
  let tmin = 0;
  let tmax = maxDistance;
  for (let axis = 0; axis < 3; axis += 1) {
    const o = origin[axis] ?? 0;
    const d = direction[axis] ?? 0;
    const min = box.min[axis] ?? 0;
    const max = box.max[axis] ?? 0;
    if (Math.abs(d) < 1e-9) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
