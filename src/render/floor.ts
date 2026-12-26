import {
  CircleGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  ShadowMaterial,
  type Material,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RENDER_CONFIG } from '../config/render';
import { tokens } from '../design/tokens';
import type { ShaderRegistry } from './shader-registry';
import type { LabVisualPreset } from '../config/lab-visuals';
import type { QualityTier } from '../config/quality';

export interface FloorHandle {
  readonly group: Group;
  readonly baseMaterial: Material;
  readonly gridMaterial: ShaderMaterial | null;
  readonly resize: (widthPx: number, heightPx: number) => void;
  readonly dispose: () => void;
}

export function createFloor(
  renderer: WebGLRenderer,
  registry: ShaderRegistry,
  tier: QualityTier,
  theme: 'light' | 'dark',
  accentHex: string,
  showGrid: boolean,
  faultInject: boolean,
  preset?: LabVisualPreset | null,
): FloorHandle {
  const cfg = RENDER_CONFIG.floor;
  const group = new Group();
  group.name = 'physia-floor';
  const disposables: { dispose: () => void }[] = [];
  const neutral = tokens.color.neutral[theme];
  const floorColor = new Color().setStyle(preset ? preset.floorTint : neutral[300]);
  if (!preset && theme === 'dark') {
    floorColor.setStyle(neutral[900]);
  }
  const accent = new Color().setStyle(accentHex);
  const lineColor = new Color().setStyle(tokens.color.themes[theme].textMuted);

  let baseMaterial: Material;
  let reflector: Reflector | null = null;
  let gridMaterial: ShaderMaterial | null = null;

  if (tier === 'low' || tier === 'potato') {
    const geometry = new CircleGeometry(cfg.radius, cfg.segments);
    const material = registry.createMaterial('floor-lite', { faultInject });
    material.uniforms.uBaseColor!.value = floorColor;
    material.uniforms.uAccent!.value = accent;
    material.uniforms.uLineColor!.value = lineColor;
    if (!showGrid) {
      material.uniforms.uMajorAlpha!.value = 0;
      material.uniforms.uMinorAlpha!.value = 0;
    }
    const mesh = new Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.name = 'physia-floor-lite';
    mesh.receiveShadow = false;
    group.add(mesh);
    disposables.push(geometry);
    if (tier === 'low') {
      const shadowGeo = new CircleGeometry(cfg.radius, cfg.segments);
      const shadowMat = new ShadowMaterial({
        opacity: cfg.reflectorShadowOpacity,
        color: new Color(0, 0, 0),
        transparent: true,
        depthWrite: false,
      });
      const shadowMesh = new Mesh(shadowGeo, shadowMat);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.y = cfg.gridY;
      shadowMesh.receiveShadow = true;
      shadowMesh.name = 'physia-floor-shadow-catcher';
      group.add(shadowMesh);
      disposables.push(shadowGeo, shadowMat);
      baseMaterial = shadowMat;
    } else {
      baseMaterial = material;
    }
  } else if (
    (tier === 'high' || tier === 'ultra') &&
    (!preset || preset.floorReflection === 'planar')
  ) {
    const geometry = new CircleGeometry(cfg.radius, cfg.segments);
    const reflectionSize = cfg.reflectionSize;
    reflector = new Reflector(geometry, {
      clipBias: cfg.reflectionClipBias,
      textureWidth: reflectionSize,
      textureHeight: reflectionSize,
      color: floorColor,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.name = 'physia-floor-reflector';
    group.add(reflector);
    disposables.push(geometry);

    const shadowGeo = new CircleGeometry(cfg.radius, cfg.segments);
    const shadowMat = new ShadowMaterial({
      opacity: cfg.reflectorShadowOpacity,
      color: new Color(0, 0, 0),
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = cfg.gridY / 2;
    shadowMesh.receiveShadow = true;
    shadowMesh.name = 'physia-floor-shadow-catcher';
    group.add(shadowMesh);
    disposables.push(shadowGeo, shadowMat);
    baseMaterial = shadowMat;
  } else {
    const geometry = new CircleGeometry(cfg.radius, cfg.segments);
    const material = new MeshStandardMaterial({
      color: floorColor,
      roughness: preset ? preset.floorRoughness : cfg.roughness.medium,
      metalness: preset ? (preset.floorReflection === 'fake' ? 0.35 : 0.05) : cfg.metalness.medium,
      envMapIntensity: preset ? 1.15 : 1,
    });
    const mesh = new Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    mesh.name = 'physia-floor-base';
    group.add(mesh);
    disposables.push(geometry, material);
    baseMaterial = material;
  }

  if ((tier === 'medium' || tier === 'high' || tier === 'ultra') && showGrid) {
    const gridGeo = new CircleGeometry(cfg.radius, cfg.segments);
    const gridMat = registry.createMaterial('grid-floor', { faultInject });
    gridMat.uniforms.uLineColor!.value = lineColor;
    gridMat.uniforms.uAccent!.value = accent;
    gridMaterial = gridMat;
    const gridMesh = new Mesh(gridGeo, gridMat);
    gridMesh.rotation.x = -Math.PI / 2;
    gridMesh.position.y = cfg.gridY;
    gridMesh.renderOrder = 1;
    gridMesh.name = 'physia-grid-overlay';
    group.add(gridMesh);
    disposables.push(gridGeo);
  }

  void renderer;

  return {
    group,
    baseMaterial,
    gridMaterial,
    resize(widthPx, heightPx) {
      if (reflector) {
        const target = reflector.getRenderTarget();
        const width = Math.max(1, Math.round(widthPx * cfg.reflectionScale));
        const height = Math.max(1, Math.round(heightPx * cfg.reflectionScale));
        target.setSize(width, height);
      }
    },
    dispose() {
      reflector?.dispose();
      gridMaterial?.dispose();
      for (const item of disposables) {
        item.dispose();
      }
      group.clear();
    },
  };
}
