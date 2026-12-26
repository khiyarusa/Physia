import {
  BackSide,
  BufferAttribute,
  Color,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  SphereGeometry,
  type MeshStandardMaterial,
  type PerspectiveCamera,
  type WebGLRenderer,
  type WebGLRenderTarget,
  type Material,
} from 'three';
import { TIER_CONFIG, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { tokens } from '../design/tokens';
import type { ShaderRegistry } from './shader-registry';
import type { LabVisualPreset } from '../config/lab-visuals';

const RGB_COMPONENTS = RENDER_CONFIG.math.rgbComponents;

export interface BackdropHandle {
  readonly mesh: Mesh;
  readonly material: Material;
  readonly dispose: () => void;
}

export function createBackdrop(
  registry: ShaderRegistry,
  theme: 'light' | 'dark',
  accentHex: string,
  faultInject: boolean,
  preset?: LabVisualPreset | null,
): BackdropHandle {
  const cfg = RENDER_CONFIG.environment;
  const neutral = tokens.color.neutral[theme];
  const base = new Color().setStyle(theme === 'dark' ? tokens.color.themes.dark.bg : neutral[300]);
  const lightUpper = new Color().setStyle(theme === 'dark' ? neutral[950] : neutral[200]);
  const accent = new Color().setStyle(accentHex);
  let top = base
    .clone()
    .lerp(lightUpper, theme === 'dark' ? 0 : RENDER_CONFIG.backdrop.lightTopLerp)
    .lerp(
      accent,
      theme === 'dark'
        ? RENDER_CONFIG.backdrop.topAccentDark
        : RENDER_CONFIG.backdrop.topAccentLight,
    );
  let horizon = base
    .clone()
    .lerp(
      accent,
      theme === 'dark'
        ? RENDER_CONFIG.backdrop.horizonAccentDark
        : RENDER_CONFIG.backdrop.horizonAccentLight,
    );
  let bottom = lightUpper
    .clone()
    .lerp(
      base,
      theme === 'dark'
        ? RENDER_CONFIG.backdrop.horizonAccentDark
        : RENDER_CONFIG.backdrop.topAccentLight,
    );
  if (preset) {
    top = new Color().setStyle(theme === 'dark' ? preset.skyTop : preset.skyTop);
    horizon = new Color().setStyle(preset.skyHorizon);
    bottom = new Color().setStyle(preset.ground);
  }

  let material: Material;
  try {
    const shader = registry.createMaterial('backdrop', { faultInject });
    shader.uniforms.uTop!.value = top;
    shader.uniforms.uBottom!.value = bottom;
    shader.uniforms.uHorizon!.value = horizon;
    shader.uniforms.uAccent!.value = accent;
    shader.side = BackSide;
    shader.depthWrite = false;
    shader.fog = false;
    material = shader;
  } catch {
    material = new MeshBasicMaterial({
      color: horizon,
      side: BackSide,
      depthWrite: false,
      fog: false,
    });
  }

  const geometry = new SphereGeometry(
    cfg.backdropRadius,
    RENDER_CONFIG.environmentRoom.domeSegments,
    RENDER_CONFIG.environmentRoom.domeRings,
  );
  const mesh = new Mesh(geometry, material);
  mesh.name = 'physia-backdrop';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    material,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

export interface EnvironmentHandle {
  readonly renderTarget: WebGLRenderTarget;
  readonly texture: WebGLRenderTarget['texture'];
  readonly dispose: () => void;
}

/**
 * Procedural PMREM environment room (gradient dome + 3 emissive cards + bounce
 * floor) — deterministic, no HDR downloads (deep/01 §5.2).
 */
export function createEnvironment(
  renderer: WebGLRenderer,
  theme: 'light' | 'dark',
  accentHex: string,
  preset?: LabVisualPreset | null,
): EnvironmentHandle {
  const cfg = RENDER_CONFIG.environment;
  const room = RENDER_CONFIG.environmentRoom;
  const envScene = new Scene();
  const disposables: { dispose: () => void }[] = [];

  const domeGeo = new SphereGeometry(room.domeRadius, room.domeSegments, room.domeRings);
  const positions = domeGeo.getAttribute('position');
  const colors = new Float32Array(positions.count * RGB_COMPONENTS);
  const top = new Color().setStyle(
    preset ? preset.skyTop : theme === 'dark' ? room.domeTopDark : room.domeTopLight,
  );
  const horizon = new Color().setStyle(
    preset ? preset.skyHorizon : theme === 'dark' ? room.domeHorizonDark : room.domeHorizonLight,
  );
  const accent = new Color().setStyle(accentHex);
  for (let i = 0; i < positions.count; i += 1) {
    const y = positions.getY(i) / room.domeRadius;
    const t = Math.min(1, Math.max(0, (y + 1) / 2));
    const color = horizon.clone().lerp(top, t);
    const accentBand = Math.max(0, 1 - (Math.abs(y) * room.accentBandWidth) / 2);
    color.lerp(accent, accentBand * room.accentBandMix);
    colors[i * RGB_COMPONENTS] = color.r;
    colors[i * RGB_COMPONENTS + 1] = color.g;
    colors[i * RGB_COMPONENTS + 2] = color.b;
  }
  domeGeo.setAttribute('color', new BufferAttribute(colors, RGB_COMPONENTS));
  const domeMat = new MeshBasicMaterial({ vertexColors: true, side: BackSide, toneMapped: false });
  const dome = new Mesh(domeGeo, domeMat);
  envScene.add(dome);
  disposables.push(domeGeo, domeMat);

  const cardColor = new Color(1, 1, 1).multiplyScalar(room.cardIntensity);
  const accentColor = accent.clone().multiplyScalar(room.cardIntensityAccent);
  room.cardPositions.forEach(([x, y, z], index) => {
    const cardGeo = new PlaneGeometry(room.cardSize, room.cardSize);
    const cardMat = new MeshBasicMaterial({
      color: index === 1 ? accentColor : cardColor,
      side: DoubleSide,
      toneMapped: false,
    });
    const card = new Mesh(cardGeo, cardMat);
    card.position.set(x, y, z);
    card.lookAt(0, room.cardLookAtY, 0);
    envScene.add(card);
    disposables.push(cardGeo, cardMat);
  });

  const floorGeo = new PlaneGeometry(room.floorSize, room.floorSize);
  const floorMat = new MeshBasicMaterial({
    color: (preset ? new Color().setStyle(preset.ground) : horizon.clone()).multiplyScalar(
      room.floorColorIntensity,
    ),
    side: DoubleSide,
    toneMapped: false,
  });
  const floor = new Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = room.floorY;
  envScene.add(floor);
  disposables.push(floorGeo, floorMat);

  const pmrem = new PMREMGenerator(renderer);
  const renderTarget = pmrem.fromScene(envScene, cfg.pmremSigma, cfg.pmremNear, cfg.pmremFar);
  pmrem.dispose();
  for (const item of disposables) {
    item.dispose();
  }

  return {
    renderTarget,
    texture: renderTarget.texture,
    dispose() {
      renderTarget.dispose();
    },
  };
}

export function applyEnvironmentToScene(
  scene: Scene,
  env: EnvironmentHandle | null,
  theme: 'light' | 'dark',
  preset?: LabVisualPreset | null,
): void {
  const cfg = RENDER_CONFIG.environment;
  scene.environment = env?.texture ?? null;
  scene.environmentIntensity = preset
    ? theme === 'dark'
      ? cfg.envIntensityDark * 1.18
      : cfg.envIntensityLight * 1.05
    : theme === 'dark'
      ? cfg.envIntensityDark
      : cfg.envIntensityLight;
  scene.background = new Color().setStyle(
    preset ? preset.skyHorizon : tokens.color.themes[theme].bg,
  );
  if (preset) {
    scene.fog = new FogExp2(new Color(preset.fogColor).getHex(), preset.fogDensity);
    return;
  }
  const horizon = new Color()
    .setStyle(tokens.color.themes[theme].bg)
    .lerp(
      new Color().setStyle(tokens.color.themes[theme].border),
      RENDER_CONFIG.environmentRoom.fogHorizonMix,
    );
  scene.fog = new FogExp2(
    horizon.getHex(),
    theme === 'dark' ? cfg.fogDensityDark : cfg.fogDensityLight,
  );
}

export interface LightRig {
  readonly keyLight: DirectionalLight;
  readonly fillLight: HemisphereLight;
  readonly rimLight: PointLight;
  readonly applyTier: (tier: QualityTier) => void;
  readonly dispose: () => void;
}

export function createLightRig(
  theme: 'light' | 'dark',
  accentHex: string,
  tier: QualityTier,
  preset?: LabVisualPreset | null,
): LightRig {
  const cfg = RENDER_CONFIG.shadows;
  const keyColor = new Color().setStyle(
    preset ? preset.keyColor : theme === 'dark' ? cfg.keyColorDark : cfg.keyColorLight,
  );
  const keyLight = new DirectionalLight(
    keyColor,
    preset ? preset.keyIntensity : theme === 'dark' ? cfg.keyIntensityDark : cfg.keyIntensityLight,
  );
  keyLight.position.set(
    cfg.lightDistance,
    cfg.lightHeight,
    cfg.lightDistance * RENDER_CONFIG.environmentRoom.lightZFactor,
  );
  keyLight.target.position.set(0, 1, 0);

  const sky = new Color().setStyle(tokens.color.themes[theme].surface);
  const ground = new Color().setStyle(tokens.color.themes[theme].surfaceMuted);
  const fillLight = new HemisphereLight(
    sky,
    ground,
    theme === 'dark' ? cfg.hemisphereIntensityDark : cfg.hemisphereIntensityLight,
  );

  const rimLight = new PointLight(
    new Color().setStyle(accentHex),
    Math.min(cfg.rimIntensityMax, cfg.rimIntensity),
    RENDER_CONFIG.environmentRoom.rimDistance,
    2,
  );
  rimLight.position.set(
    RENDER_CONFIG.environmentRoom.rimPosition[0],
    RENDER_CONFIG.environmentRoom.rimPosition[1],
    RENDER_CONFIG.environmentRoom.rimPosition[2],
  );

  const applyTier = (nextTier: QualityTier) => {
    const tierConfig = TIER_CONFIG[nextTier];
    const shadowSize = tierConfig.shadowMapSize;
    if (shadowSize === 0) {
      keyLight.castShadow = false;
      rimLight.visible = false;
    } else {
      keyLight.castShadow = true;
      if (keyLight.shadow.mapSize.x !== shadowSize) {
        keyLight.shadow.mapSize.set(shadowSize, shadowSize);
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
      const radius = cfg.boundsRadiusM * (1 + cfg.margin);
      const cam = keyLight.shadow.camera;
      cam.left = -radius;
      cam.right = radius;
      cam.top = radius;
      cam.bottom = -radius;
      cam.near = cfg.near;
      cam.far = cfg.far;
      cam.updateProjectionMatrix();
      keyLight.shadow.bias = cfg.bias;
      keyLight.shadow.normalBias = cfg.normalBias;
      rimLight.visible = nextTier === 'high' || nextTier === 'ultra';
    }
  };
  applyTier(tier);

  return {
    keyLight,
    fillLight,
    rimLight,
    applyTier,
    dispose() {
      keyLight.shadow.map?.dispose();
      keyLight.shadow.map = null;
      keyLight.dispose();
      fillLight.dispose();
      rimLight.dispose();
    },
  };
}

export type { MeshStandardMaterial, PerspectiveCamera };
