import {
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  SphereGeometry,
  type BufferGeometry,
} from 'three';
import { RENDER_CONFIG } from '../config/render';
import type { LodLevel } from './lod';
import type { BodyShape, MaterialId } from './types';

const TRIANGLE_VERTICES = RENDER_CONFIG.math.triangleIndexDivisor;

export interface GeometryCatalog {
  get(shape: BodyShape, lod: LodLevel): BufferGeometry;
  dispose(): void;
  triangleCount(shape: BodyShape, lod: LodLevel): number;
}

function createShapeGeometry(shape: BodyShape, lod: LodLevel): BufferGeometry {
  const lodConfig = RENDER_CONFIG.lod;
  const geo = RENDER_CONFIG.geometry;
  const level = lod as 0 | 1 | 2;
  switch (shape) {
    case 'sphere': {
      const pair =
        lodConfig.sphereSegments[level] ??
        lodConfig.sphereSegments[lodConfig.sphereSegments.length - 1];
      if (!pair) {
        throw new Error('Sphere LOD table missing');
      }
      return new SphereGeometry(geo.sphereRadius, pair[0], pair[1]);
    }
    case 'box': {
      const segments = lodConfig.boxSegments[level] ?? lodConfig.boxSegments[2];
      return new BoxGeometry(geo.boxSize, geo.boxSize, geo.boxSize, segments, segments, segments);
    }
    case 'cylinder': {
      const radial = lodConfig.cylinderRadial[level] ?? lodConfig.cylinderRadial[2];
      return new CylinderGeometry(
        geo.cylinderRadius,
        geo.cylinderRadius,
        geo.cylinderHeight,
        radial,
        1,
      );
    }
    case 'capsule': {
      const pair =
        lodConfig.capsuleSegments[level] ??
        lodConfig.capsuleSegments[lodConfig.capsuleSegments.length - 1];
      if (!pair) {
        throw new Error('Capsule LOD table missing');
      }
      return new CapsuleGeometry(geo.capsuleRadius, geo.capsuleLength, pair[0], pair[1]);
    }
    case 'cone': {
      const radial = lodConfig.cylinderRadial[level] ?? lodConfig.cylinderRadial[2];
      return new ConeGeometry(geo.cylinderRadius, geo.cylinderHeight, radial, 1);
    }
  }
}

export function createGeometryCatalog(): GeometryCatalog {
  const cache = new Map<string, BufferGeometry>();
  const key = (shape: BodyShape, lod: LodLevel) => `${shape}:${lod}`;

  const get = (shape: BodyShape, lod: LodLevel): BufferGeometry => {
    const id = key(shape, lod);
    let geometry = cache.get(id);
    if (!geometry) {
      geometry = createShapeGeometry(shape, lod);
      geometry.name = `physia-${id}`;
      cache.set(id, geometry);
    }
    return geometry;
  };

  return {
    get,
    dispose() {
      for (const geometry of cache.values()) {
        geometry.dispose();
      }
      cache.clear();
    },
    triangleCount(shape, lod) {
      const geometry = get(shape, lod);
      const index = geometry.getIndex();
      if (index) {
        return index.count / TRIANGLE_VERTICES;
      }
      const position = geometry.getAttribute('position');
      return position ? position.count / TRIANGLE_VERTICES : 0;
    },
  };
}

export function materialPoolKey(
  shape: BodyShape,
  materialId: MaterialId,
  colorKey: string,
): string {
  return `${shape}|${materialId}|${colorKey}`;
}
