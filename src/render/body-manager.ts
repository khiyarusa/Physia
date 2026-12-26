import {
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Group,
  type Material,
  type PerspectiveCamera,
} from 'three';
import { RENDER_CONFIG } from '../config/render';
import { materialPoolKey, type GeometryCatalog } from './geometry-catalog';
import { chooseLod, projectedRadiusPx, type LodLevel } from './lod';
import { colorKeyFor, type MaterialLibrary } from './materials';
import type { BodyDescriptor, Transform } from './types';

const scratchMatrix = new Matrix4();
const scratchPosition = new Vector3();
const scratchQuaternion = new Quaternion();
const scratchScale = new Vector3();
const scratchSwapMatrix = new Matrix4();
const scratchSwapColor = new Color();
const scratchCameraPos = new Vector3();

interface BodyState {
  readonly descriptor: BodyDescriptor;
  readonly color: Color;
  colorKey: string;
  lod: LodLevel;
  poolKey: string;
  transform: Transform;
  readonly radius: number;
  spawnStartedMs: number | null;
  spawnScale: number;
}

const IDENTITY_QUATERNION: readonly [number, number, number, number] = [0, 0, 0, 1];

function bodyRadius(descriptor: BodyDescriptor): number {
  const maxDim = Math.max(descriptor.size[0], descriptor.size[1], descriptor.size[2]);
  return maxDim / 2;
}

export function easeOutBack(t: number, overshoot: number): number {
  const c3 = overshoot + 1;
  const p = t - 1;
  return 1 + c3 * p * p * p + overshoot * p * p;
}

function composeMatrix(descriptor: BodyDescriptor, transform: Transform, scale = 1): Matrix4 {
  scratchPosition.set(transform.position[0], transform.position[1], transform.position[2]);
  scratchQuaternion.set(
    transform.quaternion[0],
    transform.quaternion[1],
    transform.quaternion[2],
    transform.quaternion[3],
  );
  scratchScale.set(
    descriptor.size[0] * scale,
    descriptor.size[1] * scale,
    descriptor.size[2] * scale,
  );
  return scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
}

class InstancedLodBucket {
  public mesh: InstancedMesh;
  private readonly ids: string[] = [];
  private readonly slotById = new Map<string, number>();
  private capacity = RENDER_CONFIG.instancing.initialCapacity;
  private readonly geometry: BufferGeometry;
  private material: Material;
  private castShadow = false;
  private receiveShadow = true;

  constructor(
    readonly shape: BodyDescriptor['shape'],
    readonly lod: LodLevel,
    geometry: BufferGeometry,
    material: Material,
    private readonly parent: Group,
  ) {
    this.geometry = geometry;
    this.material = material;
    this.mesh = this.buildMesh();
    this.mesh.name = `physia-pool-${shape}-l${lod}`;
    this.parent.add(this.mesh);
    this.mesh.visible = false;
  }

  private buildMesh(): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, this.capacity);
    mesh.count = this.ids.length;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.userData.physiaBucket = true;
    return mesh;
  }

  get count(): number {
    return this.ids.length;
  }

  setShadows(castShadow: boolean, receiveShadow: boolean): void {
    this.castShadow = castShadow;
    this.receiveShadow = receiveShadow;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = receiveShadow;
  }

  setMaterial(material: Material): void {
    this.material = material;
    this.mesh.material = material;
    this.mesh.renderOrder = material.transparent ? 2 : 0;
  }

  private ensureCapacity(required: number): void {
    if (required < this.capacity) {
      return;
    }
    let nextCapacity = this.capacity;
    while (nextCapacity <= required) {
      nextCapacity *= 2;
    }
    const oldMesh = this.mesh;
    this.capacity = nextCapacity;
    const oldCount = this.ids.length;
    this.mesh = new InstancedMesh(this.geometry, this.material, this.capacity);
    this.mesh.name = oldMesh.name;
    this.mesh.count = oldCount;
    this.mesh.castShadow = this.castShadow;
    this.mesh.receiveShadow = this.receiveShadow;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < oldCount; i += 1) {
      oldMesh.getMatrixAt(i, scratchSwapMatrix);
      this.mesh.setMatrixAt(i, scratchSwapMatrix);
      if (oldMesh.instanceColor) {
        oldMesh.getColorAt(i, scratchSwapColor);
        this.mesh.setColorAt(i, scratchSwapColor);
      }
    }
    this.parent.remove(oldMesh);
    oldMesh.dispose();
    this.parent.add(this.mesh);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  add(id: string, matrix: Matrix4, color: Color): void {
    const slot = this.ids.length;
    this.ensureCapacity(slot);
    this.ids.push(id);
    this.slotById.set(id, slot);
    this.mesh.setMatrixAt(slot, matrix);
    this.mesh.setColorAt(slot, color);
    this.mesh.count = this.ids.length;
    this.mesh.visible = this.ids.length > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  remove(id: string): void {
    const index = this.slotById.get(id);
    if (index === undefined) {
      return;
    }
    const lastIndex = this.ids.length - 1;
    if (index !== lastIndex) {
      const lastId = this.ids[lastIndex];
      if (lastId !== undefined) {
        this.ids[index] = lastId;
        this.slotById.set(lastId, index);
        this.mesh.getMatrixAt(lastIndex, scratchSwapMatrix);
        this.mesh.setMatrixAt(index, scratchSwapMatrix);
        if (this.mesh.instanceColor) {
          this.mesh.getColorAt(lastIndex, scratchSwapColor);
          this.mesh.setColorAt(index, scratchSwapColor);
        }
      }
    }
    this.ids.pop();
    this.slotById.delete(id);
    this.mesh.count = this.ids.length;
    this.mesh.visible = this.ids.length > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  updateMatrix(id: string, matrix: Matrix4): void {
    const slot = this.slotById.get(id);
    if (slot === undefined) {
      return;
    }
    this.mesh.setMatrixAt(slot, matrix);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  updateColor(id: string, color: Color): void {
    const slot = this.slotById.get(id);
    if (slot === undefined) {
      return;
    }
    this.mesh.setColorAt(slot, color);
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  computeBounds(): void {
    if (this.ids.length > 0) {
      this.mesh.computeBoundingSphere();
    }
  }

  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
  }
}

export class BodyManager {
  private readonly bodies = new Map<string, BodyState>();
  private readonly buckets = new Map<string, InstancedLodBucket>();
  private materialLibrary: MaterialLibrary;
  private readonly geometryCatalog: GeometryCatalog;
  private readonly parent: Group;
  private lodDirty = true;
  private boundsDirty = true;
  private blobShadows: InstancedMesh | null = null;
  private blobTexture: CanvasTexture | null = null;
  private showBlobShadows = false;
  private animationTimeMs = 0;
  private spawnAnimationEnabled = true;
  private activeSpawns = 0;

  constructor(parent: Group, geometryCatalog: GeometryCatalog, materialLibrary: MaterialLibrary) {
    this.parent = parent;
    this.geometryCatalog = geometryCatalog;
    this.materialLibrary = materialLibrary;
  }

  setMaterialLibrary(library: MaterialLibrary): void {
    this.materialLibrary = library;
    for (const bucket of this.buckets.values()) {
      const first = this.firstBodyForPool(bucket);
      if (first) {
        bucket.setMaterial(
          library.get(first.descriptor.materialId, first.colorKey, first.descriptor.color),
        );
      }
    }
  }

  private firstBodyForPool(bucket: InstancedLodBucket): BodyState | undefined {
    for (const body of this.bodies.values()) {
      if (
        body.poolKey === materialPoolKey(bucket.shape, body.descriptor.materialId, body.colorKey)
      ) {
        return body;
      }
    }
    return undefined;
  }

  private bucketFor(state: BodyState, lod: LodLevel): InstancedLodBucket {
    const key = `${state.poolKey}|${lod}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      const geometry = this.geometryCatalog.get(state.descriptor.shape, lod);
      const material = this.materialLibrary.get(
        state.descriptor.materialId,
        state.colorKey,
        state.descriptor.color,
      );
      bucket = new InstancedLodBucket(state.descriptor.shape, lod, geometry, material, this.parent);
      bucket.mesh.renderOrder = material.transparent ? 2 : 0;
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  setBodies(bodies: readonly BodyDescriptor[], transforms?: ReadonlyMap<string, Transform>): void {
    const incoming = new Map(bodies.map((body) => [body.id, body]));
    for (const id of [...this.bodies.keys()]) {
      if (!incoming.has(id)) {
        this.removeBody(id);
      }
    }
    for (const descriptor of bodies) {
      const existing = this.bodies.get(descriptor.id);
      const colorKey = colorKeyFor(descriptor.materialId, descriptor.color);
      if (
        existing &&
        existing.descriptor.shape === descriptor.shape &&
        existing.descriptor.materialId === descriptor.materialId &&
        existing.colorKey === colorKey
      ) {
        // Update mutable display attributes without rebuilding the pool.
        if (existing.descriptor.color !== descriptor.color) {
          existing.color.setStyle(descriptor.color);
          const bucket = this.buckets.get(`${existing.poolKey}|${existing.lod}`);
          bucket?.updateColor(descriptor.id, existing.color);
        }
        continue;
      }
      if (existing) {
        this.removeBody(descriptor.id);
      }
      const transform = transforms?.get(descriptor.id) ?? {
        position: [0, 0, 0],
        quaternion: IDENTITY_QUATERNION,
      };
      const spawn = this.spawnAnimationEnabled;
      const state: BodyState = {
        descriptor,
        color: new Color().setStyle(descriptor.color),
        colorKey,
        lod: 1,
        poolKey: materialPoolKey(descriptor.shape, descriptor.materialId, colorKey),
        transform,
        radius: bodyRadius(descriptor),
        spawnStartedMs: spawn ? this.animationTimeMs : null,
        spawnScale: spawn ? RENDER_CONFIG.motion.spawnMinScale : 1,
      };
      if (spawn) {
        this.activeSpawns += 1;
      }
      this.bodies.set(descriptor.id, state);
      const bucket = this.bucketFor(state, state.lod);
      bucket.add(
        descriptor.id,
        composeMatrix(descriptor, transform, state.spawnScale),
        state.color,
      );
      bucket.setShadows(descriptor.castShadow, descriptor.receiveShadow);
    }
    if (transforms) {
      this.setTransforms(transforms);
    }
    this.pruneEmptyBuckets();
    this.lodDirty = true;
    this.boundsDirty = true;
  }

  private pruneEmptyBuckets(): void {
    for (const [key, bucket] of [...this.buckets.entries()]) {
      if (bucket.count === 0) {
        bucket.dispose();
        this.buckets.delete(key);
      }
    }
  }

  private removeBody(id: string): void {
    const state = this.bodies.get(id);
    if (!state) {
      return;
    }
    const bucket = this.buckets.get(`${state.poolKey}|${state.lod}`);
    bucket?.remove(id);
    if (state.spawnStartedMs !== null) {
      this.activeSpawns = Math.max(0, this.activeSpawns - 1);
    }
    this.bodies.delete(id);
    this.boundsDirty = true;
  }

  setSpawnAnimationEnabled(enabled: boolean): void {
    if (this.spawnAnimationEnabled === enabled) return;
    this.spawnAnimationEnabled = enabled;
    this.activeSpawns = 0;
    for (const state of this.bodies.values()) {
      state.spawnStartedMs = null;
      if (state.spawnScale !== 1) {
        state.spawnScale = 1;
        const bucket = this.buckets.get(`${state.poolKey}|${state.lod}`);
        bucket?.updateMatrix(state.descriptor.id, composeMatrix(state.descriptor, state.transform));
      }
    }
  }

  /** Visual-only spawn pop-in clock (overshoot spring curve); rendered, never simulated. */
  setAnimationTime(nowMs: number): void {
    this.animationTimeMs = nowMs;
    if (this.activeSpawns <= 0 || !this.spawnAnimationEnabled) return;
    const { spawnPopMs, spawnBackOvershoot, spawnMinScale } = RENDER_CONFIG.motion;
    for (const state of this.bodies.values()) {
      if (state.spawnStartedMs === null) continue;
      const elapsed = Math.max(0, nowMs - state.spawnStartedMs);
      const t = spawnPopMs > 0 ? Math.min(1, elapsed / spawnPopMs) : 1;
      const scale = t >= 1 ? 1 : Math.max(spawnMinScale, easeOutBack(t, spawnBackOvershoot));
      state.spawnScale = scale;
      if (t >= 1) {
        state.spawnStartedMs = null;
        this.activeSpawns = Math.max(0, this.activeSpawns - 1);
      }
      const bucket = this.buckets.get(`${state.poolKey}|${state.lod}`);
      bucket?.updateMatrix(
        state.descriptor.id,
        composeMatrix(state.descriptor, state.transform, scale),
      );
    }
  }

  setTransforms(transforms: ReadonlyMap<string, Transform>): void {
    for (const [id, transform] of transforms) {
      const state = this.bodies.get(id);
      if (!state) {
        continue;
      }
      state.transform = transform;
      const bucket = this.buckets.get(`${state.poolKey}|${state.lod}`);
      bucket?.updateMatrix(id, composeMatrix(state.descriptor, transform, state.spawnScale));
      this.lodDirty = true;
      this.boundsDirty = true;
    }
  }

  updateLod(camera: PerspectiveCamera, viewportHeightPx: number, fovDeg: number): void {
    if (!this.lodDirty && !this.showBlobShadows) {
      return;
    }
    camera.getWorldPosition(scratchCameraPos);
    for (const state of this.bodies.values()) {
      const [px, py, pz] = state.transform.position;
      const dx = px - scratchCameraPos.x;
      const dy = py - scratchCameraPos.y;
      const dz = pz - scratchCameraPos.z;
      const distance = Math.max(RENDER_CONFIG.camera.near, Math.sqrt(dx * dx + dy * dy + dz * dz));
      const projected = projectedRadiusPx(state.radius, viewportHeightPx, distance, fovDeg);
      const nextLod = chooseLod(projected, state.lod);
      if (nextLod !== state.lod) {
        const oldBucket = this.buckets.get(`${state.poolKey}|${state.lod}`);
        oldBucket?.remove(state.descriptor.id);
        state.lod = nextLod;
        const newBucket = this.bucketFor(state, nextLod);
        newBucket.setShadows(state.descriptor.castShadow, state.descriptor.receiveShadow);
        newBucket.add(
          state.descriptor.id,
          composeMatrix(state.descriptor, state.transform, state.spawnScale),
          state.color,
        );
        this.boundsDirty = true;
      }
    }
    this.lodDirty = false;
    if (this.boundsDirty) {
      for (const bucket of this.buckets.values()) {
        bucket.computeBounds();
      }
      this.boundsDirty = false;
    }
  }

  setBlobShadows(enabled: boolean): void {
    this.showBlobShadows = enabled;
    if (this.blobShadows) {
      this.blobShadows.visible = enabled && this.bodies.size > 0;
    }
    if (enabled && !this.blobShadows) {
      this.ensureBlobShadows();
    }
  }

  private ensureBlobShadows(): void {
    if (this.blobShadows) {
      return;
    }
    const size = RENDER_CONFIG.shadows.blobShadowTextureSize;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const gradient = ctx.createRadialGradient(
        size / 2,
        size / 2,
        0,
        size / 2,
        size / 2,
        size / 2,
      );
      gradient.addColorStop(0, `rgba(0,0,0,${RENDER_CONFIG.shadows.blobGradientCenterAlpha})`);
      gradient.addColorStop(
        RENDER_CONFIG.shadows.blobGradientMidStop,
        `rgba(0,0,0,${RENDER_CONFIG.shadows.blobGradientMidAlpha})`,
      );
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    this.blobTexture = texture;
    const material = new MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: RENDER_CONFIG.shadows.potatoBlobOpacity,
      depthWrite: false,
      color: new Color(0, 0, 0),
    });
    const geometry = new PlaneGeometry(
      RENDER_CONFIG.geometry.blobShadowQuadSize,
      RENDER_CONFIG.geometry.blobShadowQuadSize,
    );
    geometry.rotateX(-Math.PI / 2);
    const mesh = new InstancedMesh(geometry, material, Math.max(1, this.bodies.size));
    mesh.name = 'physia-blob-shadows';
    mesh.frustumCulled = false;
    mesh.renderOrder = 0;
    mesh.count = 0;
    this.parent.add(mesh);
    this.blobShadows = mesh;
  }

  updateBlobShadows(): void {
    if (!this.blobEnabled()) {
      return;
    }
    const mesh = this.blobShadows;
    if (!mesh) {
      return;
    }
    if (mesh.instanceMatrix.count < this.bodies.size) {
      this.parent.remove(mesh);
      mesh.dispose();
      this.blobShadows = null;
      this.ensureBlobShadows();
    }
    const target = this.blobShadows;
    if (!target) {
      return;
    }
    let index = 0;
    const falloff = RENDER_CONFIG.shadows.potatoBlobHeightFalloff;
    for (const state of this.bodies.values()) {
      const [x, y, z] = state.transform.position;
      const sizeX = state.descriptor.size[0] * RENDER_CONFIG.shadows.blobShadowSizeFactor;
      const sizeZ = state.descriptor.size[2] * RENDER_CONFIG.shadows.blobShadowSizeFactor;
      const shrink = Math.max(RENDER_CONFIG.shadows.blobShadowMinShrink, 1 - y * falloff);
      scratchPosition.set(x, RENDER_CONFIG.shadows.blobShadowY, z);
      scratchQuaternion.set(0, 0, 0, 1);
      scratchScale.set(sizeX * shrink, 1, sizeZ * shrink);
      scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
      target.setMatrixAt(index, scratchMatrix);
      index += 1;
    }
    target.count = index;
    target.visible = index > 0;
    target.instanceMatrix.needsUpdate = true;
  }

  private blobEnabled(): boolean {
    return this.showBlobShadows && this.bodies.size > 0;
  }

  refreshMaterials(): void {
    for (const bucket of this.buckets.values()) {
      const first = this.firstBodyForPool(bucket);
      if (first) {
        bucket.setMaterial(
          this.materialLibrary.get(
            first.descriptor.materialId,
            first.colorKey,
            first.descriptor.color,
          ),
        );
      }
    }
  }

  getBodyDescriptor(id: string): BodyDescriptor | undefined {
    return this.bodies.get(id)?.descriptor;
  }

  getBodyTransform(id: string): Transform | undefined {
    return this.bodies.get(id)?.transform;
  }

  bodyDrawCalls(): number {
    let calls = 0;
    for (const bucket of this.buckets.values()) {
      if (bucket.mesh.visible && bucket.count > 0) {
        calls += 1;
      }
    }
    if (this.blobShadows && this.blobShadows.visible && this.blobShadows.count > 0) {
      calls += 1;
    }
    return calls;
  }

  triangleCount(): number {
    let tris = 0;
    for (const body of this.bodies.values()) {
      tris += this.geometryCatalog.triangleCount(body.descriptor.shape, body.lod);
    }
    return tris;
  }

  dispose(): void {
    for (const bucket of this.buckets.values()) {
      bucket.dispose();
    }
    this.buckets.clear();
    this.bodies.clear();
    if (this.blobShadows) {
      this.parent.remove(this.blobShadows);
      this.blobShadows.geometry.dispose();
      const mat = this.blobShadows.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else {
        mat.dispose();
      }
      this.blobShadows.dispose();
      this.blobShadows = null;
    }
    this.blobTexture?.dispose();
    this.blobTexture = null;
  }
}
