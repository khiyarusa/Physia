import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Material,
  type Texture,
} from 'three';
import { TIER_CONFIG, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { mulberry32 } from './random';
import type { MaterialId } from './types';

export interface MaterialLibrary {
  get(materialId: MaterialId, colorKey: string, colorHex: string): Material;
  setTier(tier: QualityTier): void;
  dispose(): void;
  woodTexture(): Texture;
}

function makeWoodTexture(anisotropy: number): CanvasTexture {
  const cfg = RENDER_CONFIG.wood;
  const size = RENDER_CONFIG.materials.woodTextureSize;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = cfg.baseColor;
    ctx.fillRect(0, 0, size, size);
    const rng = mulberry32(cfg.seed);
    for (let i = 0; i < cfg.grainLines; i += 1) {
      const y = rng.next() * size;
      const alpha = cfg.grainAlpha * rng.range(cfg.grainAlphaMin, 1);
      ctx.strokeStyle = cfg.grainColor;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = rng.range(cfg.lineWidthMin, cfg.lineWidthRange);
      ctx.beginPath();
      for (let step = 0; step <= cfg.steps; step += 1) {
        const x = (step / cfg.steps) * size;
        const wave = Math.sin(step + i) * cfg.waveAmplitude * rng.range(cfg.wavePhaseOffset, 1);
        if (step === 0) {
          ctx.moveTo(x, y + wave);
        } else {
          ctx.lineTo(x, y + wave);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

function hashString(value: string): number {
  const multiplier = RENDER_CONFIG.wood.hashMultiplier;
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * multiplier + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * PBR material library: physical materials on Medium+, Standard fallback on
 * Low/Potato so identity is preserved ("same lab, softer").
 */
export function createMaterialLibrary(initialTier: QualityTier): MaterialLibrary {
  let tier = initialTier;
  let woodTexture: CanvasTexture | null = null;
  const materials = new Map<string, Material>();

  const ensureWood = (): CanvasTexture => {
    if (!woodTexture) {
      woodTexture = makeWoodTexture(TIER_CONFIG[tier].anisotropy);
    }
    return woodTexture;
  };

  const create = (materialId: MaterialId, colorKey: string, colorHex: string): Material => {
    const cfg = RENDER_CONFIG.materials;
    const physicalAllowed = tier === 'medium' || tier === 'high' || tier === 'ultra';
    const transmissionAllowed = tier === 'high' || tier === 'ultra';
    const color = new Color().setStyle(colorHex);

    switch (materialId) {
      case 'glossy':
        return physicalAllowed
          ? new MeshPhysicalMaterial({
              color: 0xffffff,
              roughness: cfg.glossyRoughness,
              metalness: 0,
              clearcoat: cfg.glossyClearcoat,
              clearcoatRoughness: cfg.glossyRoughness,
              envMapIntensity: cfg.envMapIntensityDefault,
            })
          : new MeshStandardMaterial({
              color: 0xffffff,
              roughness: cfg.glossyRoughness,
              metalness: 0,
            });
      case 'matte':
        return new MeshStandardMaterial({
          color: 0xffffff,
          roughness: cfg.matteRoughness,
          metalness: 0,
        });
      case 'metal':
        return new MeshStandardMaterial({
          color: 0xffffff,
          roughness: cfg.metalRoughness,
          metalness: 1,
          envMapIntensity: cfg.envMapIntensityDefault,
        });
      case 'rubber':
        return new MeshStandardMaterial({
          color: 0xffffff,
          roughness: cfg.rubberRoughness,
          metalness: 0,
          envMapIntensity: cfg.rubberEnvIntensity,
        });
      case 'glass':
        return transmissionAllowed
          ? new MeshPhysicalMaterial({
              color: 0xffffff,
              roughness: cfg.glassRoughness,
              metalness: 0,
              transmission: cfg.glassTransmission,
              thickness: cfg.glassThickness,
              ior: cfg.glassIor,
              transparent: false,
            })
          : new MeshStandardMaterial({
              color: 0xffffff,
              roughness: cfg.glassRoughness,
              metalness: 0,
              transparent: true,
              opacity: cfg.glassFallbackOpacity,
              depthWrite: false,
            });
      case 'ice':
        return transmissionAllowed
          ? new MeshPhysicalMaterial({
              color: 0xffffff,
              roughness: cfg.iceRoughness,
              metalness: 0,
              transmission: cfg.iceTransmission,
              thickness: cfg.glassThickness,
              transparent: false,
            })
          : new MeshPhysicalMaterial({
              color: 0xffffff,
              roughness: cfg.iceRoughness,
              metalness: 0,
              clearcoat: cfg.glossyClearcoat,
              transparent: true,
              opacity: cfg.iceFallbackOpacity,
              depthWrite: false,
            });
      case 'emissive': {
        const intensity =
          cfg.emissiveIntensityMin +
          ((cfg.emissiveIntensityMax - cfg.emissiveIntensityMin) *
            (hashString(colorKey) % cfg.emissiveHashMod)) /
            cfg.emissiveHashMod;
        return new MeshStandardMaterial({
          color: color.clone(),
          emissive: color.clone(),
          emissiveIntensity: intensity,
          roughness: cfg.emissiveRoughness,
          metalness: 0,
        });
      }
      case 'wood': {
        const texture = ensureWood();
        texture.anisotropy = TIER_CONFIG[tier].anisotropy;
        return new MeshStandardMaterial({
          color: 0xffffff,
          map: texture,
          roughness: cfg.woodRoughness,
          metalness: 0,
        });
      }
    }
  };

  const clear = () => {
    for (const material of materials.values()) {
      material.dispose();
    }
    materials.clear();
  };

  return {
    get(materialId, colorKey, colorHex) {
      const key = `${materialId}|${colorKey}`;
      let material = materials.get(key);
      if (!material) {
        material = create(materialId, colorKey, colorHex);
        material.name = `physia-mat-${key}`;
        materials.set(key, material);
      }
      return material;
    },
    setTier(nextTier) {
      if (nextTier === tier) {
        return;
      }
      tier = nextTier;
      clear();
    },
    dispose() {
      clear();
      woodTexture?.dispose();
      woodTexture = null;
    },
    woodTexture() {
      return ensureWood();
    },
  };
}

export function createBlobShadowMaterial(texture: Texture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map: texture,
    color: 0x000000,
    transparent: true,
    opacity: RENDER_CONFIG.shadows.potatoBlobOpacity,
    depthWrite: false,
    side: DoubleSide,
  });
}

export function disposeMaterial(material: Material): void {
  material.dispose();
}

export function colorKeyFor(materialId: MaterialId, colorHex: string): string {
  return materialId === 'emissive' ? colorHex : 'instance';
}
