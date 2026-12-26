import { HalfFloatType, UnsignedByteType, Vector2, WebGLRenderTarget } from 'three';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { TIER_CONFIG, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import type { ShaderRegistry } from './shader-registry';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';

export interface PostChainOptions {
  readonly tier: QualityTier;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly dpr: number;
  readonly ssaoEnabled: boolean;
  readonly bloomScaleFactor: number;
  readonly reducedMotion: boolean;
  readonly grainEnabled: boolean;
  readonly focusDistance: number;
  readonly registry: ShaderRegistry;
  readonly volumetrics?: boolean;
  readonly shaftStrength?: number;
  readonly dofEnabled?: boolean;
  readonly vignetteEnabled?: boolean;
}

export interface PostChainHandle {
  readonly render: (deltaSeconds: number) => void;
  readonly setSize: (widthPx: number, heightPx: number, dpr: number) => void;
  readonly setFocusDistance: (distance: number) => void;
  readonly setGrainEnabled: (enabled: boolean) => void;
  readonly setSeed: (seed: number) => void;
  readonly passNames: readonly string[];
  readonly renderTargetBytes: () => number;
  readonly dispose: () => void;
}

interface DisposablePass {
  dispose?: () => void;
}

/**
 * Post chain per tier (deep/01 §7):
 * Low FXAA; Medium FXAA + bloom; High MSAA4 + bloom + SSAO; Ultra adds DOF.
 * Potato returns null (renderer direct with ACES tone mapping).
 */
export function createPostChain(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  options: PostChainOptions,
): PostChainHandle | null {
  const { tier } = options;
  const tierConfig = TIER_CONFIG[tier];
  if (tier === 'potato') {
    return null;
  }
  const cfg = RENDER_CONFIG.post;

  const samples = tierConfig.antialias === 'msaa4' ? cfg.msaaSamples : 0;
  const target = new WebGLRenderTarget(1, 1, {
    type: tier === 'low' ? UnsignedByteType : HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
    samples,
  });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1);
  const passes: {
    name: string;
    pass: DisposablePass & { enabled: boolean; renderToScreen?: boolean };
  }[] = [];
  const passNames: string[] = [];

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass as never);
  passNames.push('render');
  passes.push({ name: 'render', pass: renderPass as never });

  let ssaoPass: SSAOPass | null = null;
  if (cfg && options.ssaoEnabled && tierConfig.ssao) {
    ssaoPass = new SSAOPass(scene, camera, 1, 1);
    ssaoPass.kernelRadius = cfg.ssaoKernelRadius;
    ssaoPass.minDistance = cfg.ssaoMinDistance;
    ssaoPass.maxDistance = cfg.ssaoMaxDistance;
    composer.addPass(ssaoPass as never);
    passNames.push('ssao');
    passes.push({ name: 'ssao', pass: ssaoPass as never });
  }

  let bloomPass: UnrealBloomPass | null = null;
  let bloomScale = options.bloomScaleFactor;
  if (tierConfig.bloom && options.bloomScaleFactor > 0) {
    const baseScale =
      tier === 'ultra' ? cfg.bloomResolutionScaleFull : cfg.bloomResolutionScaleHalf;
    bloomScale = baseScale * options.bloomScaleFactor;
    const strength = tier === 'medium' ? cfg.bloomStrengthMedium : cfg.bloomStrengthHigh;
    bloomPass = new UnrealBloomPass(
      new Vector2(1, 1),
      strength,
      cfg.bloomRadius,
      cfg.bloomThreshold,
    );
    composer.addPass(bloomPass as never);
    passNames.push('bloom');
    passes.push({ name: 'bloom', pass: bloomPass as never });
  }

  let volumetricsPass: ShaderPass | null = null;
  if (options.volumetrics && (tier === 'high' || tier === 'ultra')) {
    try {
      const shaftMaterial = options.registry.createMaterial('volumetrics');
      shaftMaterial.uniforms.uStrength!.value = options.shaftStrength ?? 0.22;
      volumetricsPass = new ShaderPass(shaftMaterial);
      composer.addPass(volumetricsPass as never);
      passNames.push('volumetrics');
      passes.push({ name: 'volumetrics', pass: volumetricsPass as never });
    } catch {
      volumetricsPass = null;
    }
  }

  let bokehPass: BokehPass | null = null;
  if (tierConfig.dof && tier === 'ultra' && options.dofEnabled !== false) {
    bokehPass = new BokehPass(scene, camera, {
      focus: options.focusDistance,
      aperture: cfg.dofAperture,
      maxblur: cfg.dofMaxBlur,
    });
    composer.addPass(bokehPass as never);
    passNames.push('dof');
    passes.push({ name: 'dof', pass: bokehPass as never });
  }

  const outputPass = new OutputPass();
  composer.addPass(outputPass as never);
  passNames.push('output');
  passes.push({ name: 'output', pass: outputPass as never });

  const compositeMaterial = options.registry.createMaterial('composite');
  compositeMaterial.uniforms.uVignette!.value =
    options.vignetteEnabled === false ? 0 : cfg.vignette;
  compositeMaterial.uniforms.uGrain!.value =
    options.reducedMotion || !options.grainEnabled ? 0 : cfg.grain;
  compositeMaterial.uniforms.uSeed!.value = 0;
  const compositePass = new ShaderPass(compositeMaterial);
  composer.addPass(compositePass as never);
  passNames.push('composite');
  passes.push({ name: 'composite', pass: compositePass as never });

  if (tierConfig.antialias === 'fxaa') {
    const fxaaPass = new FXAAPass();
    composer.addPass(fxaaPass as never);
    passNames.push('fxaa');
    passes.push({ name: 'fxaa', pass: fxaaPass as never });
  }

  let currentWidth = 1;
  let currentHeight = 1;
  let currentDpr = 1;

  const applySizes = () => {
    composer.setPixelRatio(currentDpr);
    composer.setSize(currentWidth, currentHeight);
    if (ssaoPass) {
      ssaoPass.setSize(
        Math.max(
          1,
          Math.round(currentWidth * currentDpr * RENDER_CONFIG.post.bloomResolutionScaleHalf),
        ),
        Math.max(
          1,
          Math.round(currentHeight * currentDpr * RENDER_CONFIG.post.bloomResolutionScaleHalf),
        ),
      );
    }
    if (bloomPass) {
      bloomPass.setSize(
        Math.max(1, Math.round(currentWidth * currentDpr * bloomScale)),
        Math.max(1, Math.round(currentHeight * currentDpr * bloomScale)),
      );
    }
  };

  const setSize = (widthPx: number, heightPx: number, dpr: number) => {
    currentWidth = Math.max(1, widthPx);
    currentHeight = Math.max(1, heightPx);
    currentDpr = Math.max(1, dpr);
    applySizes();
  };
  setSize(options.widthPx, options.heightPx, options.dpr);

  return {
    render(deltaSeconds) {
      composer.render(deltaSeconds);
    },
    setSize,
    setFocusDistance(distance) {
      if (bokehPass) {
        const focusUniform = (bokehPass.uniforms as Record<string, { value: number }>).focus;
        if (focusUniform) {
          focusUniform.value = distance;
        }
      }
    },
    setGrainEnabled(enabled) {
      compositeMaterial.uniforms.uGrain!.value = options.reducedMotion || !enabled ? 0 : cfg.grain;
    },
    setSeed(seed) {
      compositeMaterial.uniforms.uSeed!.value = seed;
    },
    passNames,
    renderTargetBytes() {
      // Estimate of composer + pass targets (deep/01 §17).
      const pixels = currentWidth * currentHeight * currentDpr * currentDpr;
      const mem = RENDER_CONFIG.post.memory;
      const bytesPerPixel = tier === 'low' ? mem.lowBytesPerPixel : mem.highBytesPerPixel;
      const base = pixels * bytesPerPixel * 2; // read + write
      const bloom = bloomPass
        ? pixels * bloomScale * bloomScale * bytesPerPixel * mem.bloomTargets
        : 0;
      const ssao = ssaoPass ? pixels * mem.ssaoScale * mem.ssaoBytes : 0;
      const dof = bokehPass ? pixels * mem.dofBytes : 0;
      return base + bloom + ssao + dof;
    },
    dispose() {
      for (const { pass } of passes) {
        pass.dispose?.();
      }
      composer.dispose();
    },
  };
}
