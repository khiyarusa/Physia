import {
  ACESFilmicToneMapping,
  Group,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  TubeGeometry,
  CircleGeometry,
  type Mesh as ThreeMesh,
  Vector3,
  CatmullRomCurve3,
  WebGLRenderer,
  type Material,
  type ShaderMaterial,
} from 'three';
import { effectEnabled, effectsForTier, type EffectId } from '../config/effects';
import { labFromLocationSearch, visualPreset, type VisualLabId } from '../config/lab-visuals';
import { ADAPTIVE_QUALITY, TIER_CONFIG, type QualityTier } from '../config/quality';
import { RENDER_CONFIG } from '../config/render';
import { clearActiveRenderer, setActiveRenderer } from '../state/active-lab';
import { isAttractBlocked } from '../state/activity';
import { AdaptiveQualityController } from './adaptive-quality';
import { BodyManager } from './body-manager';
import { CameraRig, type CameraPreset, type CameraState } from './camera-rig';
import { registerRendererDiagnostics } from './diagnostics';
import {
  applyEnvironmentToScene,
  createBackdrop,
  createEnvironment,
  createLightRig,
  type BackdropHandle,
  type EnvironmentHandle,
  type LightRig,
} from './environment';
import { createFloor, type FloorHandle } from './floor';
import { createGeometryCatalog } from './geometry-catalog';
import { createMaterialLibrary } from './materials';
import { createPostChain, type PostChainHandle } from './post';
import { createDefaultShaderRegistry } from './shader-registry';
import { TrailSystem } from './trails';
import { hasWebGpuApi } from './webgpu';
import type {
  RenderStats,
  RendererHandle,
  RendererOptions,
  SceneDescriptor,
  SceneProp,
  ScreenshotOpts,
} from './types';

const MS_PER_SECOND = RENDER_CONFIG.time.msPerSecond;
const CAM = RENDER_CONFIG.camera;
const TIMING = RENDER_CONFIG.timing;

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / RENDER_CONFIG.math.percentageScale) * sorted.length) - 1),
  );
  return sorted[index] ?? 0;
}

function applyCameraState(camera: PerspectiveCamera, state: CameraState): void {
  const sinPolar = Math.sin(state.polarRad);
  camera.position.set(
    state.target[0] + state.distanceM * sinPolar * Math.sin(state.azimuthRad),
    state.target[1] + state.distanceM * Math.cos(state.polarRad),
    state.target[2] + state.distanceM * sinPolar * Math.cos(state.azimuthRad),
  );
  camera.lookAt(state.target[0], state.target[1], state.target[2]);
}

export function createRenderer(options: RendererOptions): RendererHandle {
  const canvas = options.canvas;
  const screenshotMode = options.screenshotMode === true;
  const fixedDpr = options.fixedDpr ?? RENDER_CONFIG.screenshot.dpr;

  let currentTier: QualityTier = options.tier;
  let currentTheme: 'light' | 'dark' = options.theme;
  let currentAccent = options.accentHex;
  let reducedMotion = options.reducedMotion === true;
  let colorBlindPalette = options.colorBlindPalette === true;
  let selectedForDof: string | null = null;
  let disposed = false;
  let contextLost = false;
  let contextLosses = 0;
  let postFailed = false;
  let frameIndex = 0;
  let elapsed = 0;
  let lastFrameMs: number | null = null;
  let lastRenderedMs: number | null = null;
  let rafId: number | null = null;
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  let widthPx = 1;
  let heightPx = 1;
  let effectiveDpr = 1;
  let descriptor: SceneDescriptor | null = null;
  let firstInteractionFired = false;
  let shadowDirty = true;
  const initialLab: VisualLabId =
    options.lab ??
    labFromLocationSearch(typeof window === 'undefined' ? '' : window.location.search);
  let currentLab: VisualLabId = initialLab;
  let overhaul = options.overhaul === true;
  let effectOverrides: Partial<Record<EffectId, boolean>> = { ...(options.effectOverrides ?? {}) };
  let causticsMesh: ThreeMesh | null = null;
  let trails: TrailSystem | null = null;
  let lastTransforms: ReadonlyMap<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  > | null = null;

  const frameTimes: number[] = [];
  let frameCursor = 0;

  const renderer = new WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    stencil: false,
    depth: true,
    preserveDrawingBuffer: false,
    powerPreference:
      currentTier === 'high' || currentTier === 'ultra' ? 'high-performance' : 'default',
    failIfMajorPerformanceCaveat: false,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = currentTier !== 'potato';
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(CAM.fovDeg, 1, CAM.near, CAM.far);
  const rig = new CameraRig({ reducedMotion, fovDeg: CAM.fovDeg });
  const registry = createDefaultShaderRegistry();
  const rootGroup = new Group();
  rootGroup.name = 'physia-render-root';
  const bodyGroup = new Group();
  bodyGroup.name = 'physia-bodies';
  const propGroup = new Group();
  propGroup.name = 'physia-props';
  scene.add(rootGroup);
  rootGroup.add(bodyGroup, propGroup);

  const geometryCatalog = createGeometryCatalog();
  const materialLibrary = createMaterialLibrary(currentTier);
  let environment: EnvironmentHandle | null = null;
  let backdrop: BackdropHandle | null = null;
  let floor: FloorHandle | null = null;
  let lightRig: LightRig | null = null;
  let post: PostChainHandle | null = null;
  const bodyManager = new BodyManager(bodyGroup, geometryCatalog, materialLibrary);
  const spawnAnimationEnabled = () => !screenshotMode && !reducedMotion;
  bodyManager.setSpawnAnimationEnabled(spawnAnimationEnabled());
  let propMaterials: Material[] = [];
  let propGeometries: TubeGeometry[] = [];
  let resizeObserver: ResizeObserver | null = null;
  let windowResizeHandler: (() => void) | null = null;

  let sacrifice = {
    dprOffset: 0,
    ssaoEnabled: TIER_CONFIG[currentTier].ssao,
    bloomScaleFactor: 1,
    shadowThrottle: false,
  };
  const controller = new AdaptiveQualityController({
    initialTier: currentTier,
    override: options.adaptiveEnabled === false || screenshotMode ? currentTier : 'auto',
  });

  const requireTier = (tier: QualityTier) => TIER_CONFIG[tier];
  const activePreset = () => (overhaul ? visualPreset(currentLab) : null);

  const rebuildEnvironment = () => {
    const preset = activePreset();
    renderer.toneMappingExposure = preset ? preset.exposure : 1;
    environment?.dispose();
    environment = createEnvironment(renderer, currentTheme, currentAccent, preset);
    applyEnvironmentToScene(scene, environment, currentTheme, preset);
    const nextBackdrop = createBackdrop(
      registry,
      currentTheme,
      currentAccent,
      options.faultInjectShader === true,
      preset,
    );
    if (backdrop) {
      rootGroup.remove(backdrop.mesh);
      backdrop.dispose();
    }
    backdrop = nextBackdrop;
    rootGroup.add(backdrop.mesh);
    if (lightRig) {
      scene.remove(
        lightRig.keyLight,
        lightRig.keyLight.target,
        lightRig.fillLight,
        lightRig.rimLight,
      );
      lightRig.dispose();
      lightRig = null;
    }
    lightRig = createLightRig(currentTheme, currentAccent, currentTier, preset);
    scene.add(lightRig.keyLight, lightRig.keyLight.target, lightRig.fillLight, lightRig.rimLight);
  };

  const rebuildFloor = () => {
    if (!descriptor || !descriptor.floor) {
      if (floor) {
        rootGroup.remove(floor.group);
        floor.dispose();
        floor = null;
      }
      return;
    }
    if (floor) {
      rootGroup.remove(floor.group);
      floor.dispose();
    }
    floor = createFloor(
      renderer,
      registry,
      currentTier,
      currentTheme,
      currentAccent,
      descriptor.grid,
      options.faultInjectShader === true,
      activePreset(),
    );
    rootGroup.add(floor.group);
    floor.resize(widthPx * effectiveDpr, heightPx * effectiveDpr);
  };

  const disposeProps = () => {
    for (const mesh of [...propGroup.children]) {
      propGroup.remove(mesh);
    }
    for (const material of propMaterials) {
      material.dispose();
    }
    for (const geometry of propGeometries) {
      geometry.dispose();
    }
    propMaterials = [];
    propGeometries = [];
  };

  const buildProps = (props: readonly SceneProp[] | undefined) => {
    disposeProps();
    if (!props) {
      return;
    }
    for (const prop of props) {
      const points: Vector3[] = [];
      for (let i = 0; i < RENDER_CONFIG.geometry.springPoints; i += 1) {
        const t = i / (RENDER_CONFIG.geometry.springPoints - 1);
        const angle = t * Math.PI * 2 * prop.coils;
        points.push(
          new Vector3(
            Math.cos(angle) * prop.radius,
            t * prop.height,
            Math.sin(angle) * prop.radius,
          ),
        );
      }
      const curve = new CatmullRomCurve3(points);
      const geometry = new TubeGeometry(
        curve,
        RENDER_CONFIG.geometry.springTubeSegments,
        RENDER_CONFIG.geometry.springWireRadius,
        RENDER_CONFIG.geometry.springRadialSegments,
        false,
      );
      const material = new MeshStandardMaterial({
        color: prop.color,
        roughness: RENDER_CONFIG.materials.metalRoughness,
        metalness: 1,
        envMapIntensity: RENDER_CONFIG.materials.envMapIntensityDefault,
      });
      const mesh = new Mesh(geometry, material);
      mesh.name = `physia-prop-${prop.id}`;
      mesh.castShadow = true;
      mesh.position.set(
        RENDER_CONFIG.props.springStartX +
          propGroup.children.length * RENDER_CONFIG.props.springSpacingX,
        RENDER_CONFIG.props.springY,
        RENDER_CONFIG.props.springZ,
      );
      propGroup.add(mesh);
      propGeometries.push(geometry);
      propMaterials.push(material);
    }
  };

  const rebuildCaustics = () => {
    if (causticsMesh) {
      rootGroup.remove(causticsMesh);
      const geo = causticsMesh.geometry;
      const mat = causticsMesh.material;
      (Array.isArray(mat) ? mat : [mat]).forEach((m) => m.dispose());
      geo.dispose();
      causticsMesh = null;
    }
    if (
      !overhaul ||
      !descriptor ||
      !descriptor.floor ||
      !effectEnabled('caustics', currentTier, effectOverrides)
    )
      return;
    try {
      const geometry = new CircleGeometry(
        RENDER_CONFIG.caustics.radius,
        RENDER_CONFIG.floor.segments,
      );
      const material = registry.createMaterial('caustics', {
        faultInject: options.faultInjectShader === true,
      });
      material.uniforms.uColor!.value.setStyle(visualPreset(currentLab).causticColor);
      material.uniforms.uOpacity!.value = RENDER_CONFIG.caustics.opacity;
      const mesh = new Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = RENDER_CONFIG.floor.gridY * 1.5;
      mesh.renderOrder = 1;
      mesh.name = 'physia-caustics';
      rootGroup.add(mesh);
      causticsMesh = mesh;
    } catch {
      causticsMesh = null;
    }
  };

  const ensureTrails = () => {
    const wanted = overhaul && effectEnabled('trails', currentTier, effectOverrides);
    if (!wanted) {
      if (trails) {
        rootGroup.remove(trails.mesh);
        trails.dispose();
        trails = null;
      }
      return;
    }
    if (!trails) {
      trails = new TrailSystem({ color: visualPreset(currentLab).causticColor });
      rootGroup.add(trails.mesh);
    } else {
      trails.setColor(visualPreset(currentLab).causticColor);
    }
  };

  const buildPost = () => {
    post?.dispose();
    post = null;
    if (currentTier === 'potato' || postFailed) {
      return;
    }
    post = createPostChain(renderer, scene, camera, {
      tier: currentTier,
      widthPx,
      heightPx,
      dpr: effectiveDpr,
      ssaoEnabled: sacrifice.ssaoEnabled && effectEnabled('ssao', currentTier, effectOverrides),
      bloomScaleFactor: effectEnabled('bloom', currentTier, effectOverrides)
        ? sacrifice.bloomScaleFactor
        : 0,
      reducedMotion,
      grainEnabled:
        !screenshotMode && !reducedMotion && effectEnabled('grain', currentTier, effectOverrides),
      focusDistance: RENDER_CONFIG.post.dofFocusDefault,
      registry,
      volumetrics: overhaul && effectEnabled('volumetrics', currentTier, effectOverrides),
      shaftStrength: activePreset()?.shaftStrength ?? 0,
      dofEnabled: effectEnabled('dof', currentTier, effectOverrides),
      vignetteEnabled: effectEnabled('vignette', currentTier, effectOverrides),
    });
    if (post) {
      post.setSeed(screenshotMode ? 0 : frameIndex);
    }
  };

  const applySize = () => {
    const tierConfig = requireTier(currentTier);
    if (screenshotMode) {
      effectiveDpr = fixedDpr;
    } else {
      const rawDpr =
        typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
          ? window.devicePixelRatio
          : 1;
      const capped = Math.min(rawDpr, tierConfig.dprCap);
      effectiveDpr = Math.max(ADAPTIVE_QUALITY.dprFloor, capped - sacrifice.dprOffset);
    }
    const safeWidth = Math.max(TIMING.minCanvasPx, Math.round(widthPx));
    const safeHeight = Math.max(TIMING.minCanvasPx, Math.round(heightPx));
    renderer.setPixelRatio(effectiveDpr);
    renderer.setSize(safeWidth, safeHeight, false);
    camera.aspect = safeWidth / safeHeight;
    camera.updateProjectionMatrix();
    post?.setSize(safeWidth, safeHeight, effectiveDpr);
    floor?.resize(safeWidth * effectiveDpr, safeHeight * effectiveDpr);
  };

  const measureCanvas = () => {
    const rect = canvas.getBoundingClientRect();
    const nextWidth = rect.width > 0 ? rect.width : window.innerWidth;
    const nextHeight = rect.height > 0 ? rect.height : window.innerHeight;
    widthPx = Math.max(TIMING.minCanvasPx, nextWidth);
    heightPx = Math.max(TIMING.minCanvasPx, nextHeight);
  };

  const handleResize = (immediate: boolean) => {
    if (resizeTimer !== null) {
      clearTimeout(resizeTimer);
      resizeTimer = null;
    }
    const doResize = () => {
      if (disposed) {
        return;
      }
      measureCanvas();
      applySize();
      if (bodyManager) {
        // LOD depends on viewport height; recompute lazily next frame.
        bodyManager.updateLod(camera, heightPx * effectiveDpr, CAM.fovDeg);
      }
    };
    if (immediate || screenshotMode) {
      doResize();
    } else {
      resizeTimer = setTimeout(doResize, TIMING.resizeDebounceMs);
    }
  };

  const configureShadowMap = () => {
    const potato = currentTier === 'potato';
    renderer.shadowMap.enabled = !potato;
    renderer.shadowMap.autoUpdate = false;
    if (lightRig) {
      lightRig.keyLight.castShadow = !potato;
    }
    if (potato) {
      renderer.shadowMap.needsUpdate = false;
    }
  };

  const updateShadowForFrame = () => {
    configureShadowMap();
    if (currentTier === 'potato') {
      return;
    }
    const throttle =
      currentTier === 'low' || sacrifice.shadowThrottle
        ? RENDER_CONFIG.shadows.lowThrottleFrames
        : 1;
    const shouldUpdate = shadowDirty && frameIndex % throttle === 0;
    renderer.shadowMap.needsUpdate = shouldUpdate;
    if (shouldUpdate) {
      shadowDirty = false;
    }
  };

  const applySacrificeState = (next: typeof sacrifice) => {
    const postChanged =
      next.ssaoEnabled !== sacrifice.ssaoEnabled ||
      next.bloomScaleFactor !== sacrifice.bloomScaleFactor;
    sacrifice = next;
    if (postChanged) {
      buildPost();
    }
    applySize();
    configureShadowMap();
  };

  const handleAdaptiveEvent = (event: ReturnType<AdaptiveQualityController['recordFrame']>) => {
    if (!event) {
      return;
    }
    const previousTier = event.fromTier;
    applySacrificeState(controller.sacrifice());
    if (event.toTier !== currentTier) {
      currentTier = event.toTier;
      resizeTierResources(previousTier);
      options.onAdaptiveChange?.(
        {
          tier: currentTier,
          ladder: sacrifice,
        },
        previousTier,
      );
    }
  };

  const resizeTierResources = (previousTier: QualityTier) => {
    materialLibrary.setTier(currentTier);
    bodyManager.setMaterialLibrary(materialLibrary);
    bodyManager.refreshMaterials();
    bodyManager.setBlobShadows(
      currentTier === 'potato' ||
        (overhaul &&
          currentTier === 'low' &&
          effectEnabled('contactShadows', currentTier, effectOverrides)),
    );
    lightRig?.applyTier(currentTier);
    rebuildFloor();
    rebuildCaustics();
    ensureTrails();
    applySize();
    buildPost();
    shadowDirty = true;
    configureShadowMap();
    void previousTier;
  };

  const applyCamera = () => {
    applyCameraState(camera, rig.state());
  };

  const updateCameraAndLod = (dtMs: number, nowMs: number, allowAttract: boolean) => {
    rig.advance(dtMs, nowMs, allowAttract);
    applyCamera();
    bodyManager.updateLod(camera, heightPx * effectiveDpr, CAM.fovDeg);
    if (currentTier === 'potato') {
      bodyManager.updateBlobShadows();
    }
    if (selectedForDof) {
      const transform = bodyManager.getBodyTransform(selectedForDof);
      if (transform) {
        const [x, y, z] = transform.position;
        const distance = Math.hypot(
          x - camera.position.x,
          y - camera.position.y,
          z - camera.position.z,
        );
        post?.setFocusDistance(Math.max(CAM.near, distance));
      }
    }
  };

  const renderFrame = (dtSeconds: number) => {
    if (contextLost) {
      return;
    }
    renderer.info.reset();
    if (causticsMesh) {
      const mat = causticsMesh.material;
      if (!Array.isArray(mat) && 'uniforms' in mat) {
        const uniforms = (mat as { uniforms: Record<string, { value: number }> }).uniforms;
        if (uniforms.uTime) uniforms.uTime.value = elapsed;
      }
    }
    if (trails && lastTransforms) {
      trails.update(lastTransforms, dtSeconds);
    }
    updateShadowForFrame();
    if (post && !postFailed) {
      try {
        post.setSeed(screenshotMode ? 0 : frameIndex % RENDER_CONFIG.timing.seedModulo);
        post.render(dtSeconds);
      } catch (error) {
        console.warn('Physia post chain failed, falling back to direct rendering:', error);
        postFailed = true;
        post.dispose();
        post = null;
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        options.onShaderFallback?.('composite');
      }
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
    frameIndex += 1;
  };

  const handleFrame = (nowMs: number) => {
    if (disposed || contextLost) {
      return;
    }
    rafId = null;
    const fpsCap = controller.fpsCapNow();
    if (fpsCap !== null && lastRenderedMs !== null) {
      const minIntervalMs = MS_PER_SECOND / fpsCap;
      if (nowMs - lastRenderedMs < minIntervalMs) {
        if (!screenshotMode && !disposed) {
          rafId = requestAnimationFrame(handleFrame);
        }
        return;
      }
    }
    lastRenderedMs = nowMs;
    const dtMs =
      lastFrameMs === null
        ? MS_PER_SECOND / CAM.defaultStepFps
        : Math.min(CAM.dtClampSec * MS_PER_SECOND, Math.max(0, nowMs - lastFrameMs));
    lastFrameMs = nowMs;
    const dtSeconds = dtMs / MS_PER_SECOND;
    elapsed += dtSeconds;

    const frameStart = performance.now();
    options.onBeforeFrame?.(elapsed, dtSeconds);
    bodyManager.setAnimationTime(nowMs);
    updateCameraAndLod(dtMs, nowMs, !screenshotMode && !isAttractBlocked());
    renderFrame(dtSeconds);
    const frameMs = performance.now() - frameStart;
    pushFrameTime(frameMs);

    const decision = controller.recordFrame(nowMs, frameMs);
    handleAdaptiveEvent(decision);

    if (!screenshotMode && !disposed) {
      rafId = requestAnimationFrame(handleFrame);
    }
  };

  const pushFrameTime = (frameMs: number) => {
    if (!Number.isFinite(frameMs) || frameMs <= 0) {
      return;
    }
    if (frameTimes.length < RENDER_CONFIG.timing.frameRingSize) {
      frameTimes.push(frameMs);
    } else {
      frameTimes[frameCursor] = frameMs;
      frameCursor = (frameCursor + 1) % RENDER_CONFIG.timing.frameRingSize;
    }
  };

  const scheduleFrame = () => {
    if (disposed || screenshotMode || contextLost) {
      return;
    }
    if (rafId === null) {
      rafId = requestAnimationFrame(handleFrame);
    }
  };

  const handleVisibility = () => {
    if (typeof document === 'undefined') {
      return;
    }
    if (document.hidden) {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastFrameMs = null;
      lastRenderedMs = null;
    } else {
      lastFrameMs = null;
      lastRenderedMs = null;
      scheduleFrame();
    }
  };

  const handleWebGlContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    contextLosses += 1;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    options.onContextLost?.();
  };

  const rebuildAfterContextRestore = () => {
    const restoreStart = performance.now();
    // Three's WebGLRenderer re-initialises its GL context, properties and
    // attribute/program caches automatically on restore; CPU-backed textures
    // re-upload on next use. The only GPU-only generated content is the PMREM
    // environment render-target texture, so regenerate it and render a frame.
    environment?.dispose();
    environment = createEnvironment(renderer, currentTheme, currentAccent);
    applyEnvironmentToScene(scene, environment, currentTheme);
    frameIndex = 0;
    shadowDirty = true;
    applyCamera();
    bodyManager.updateLod(camera, heightPx * effectiveDpr, CAM.fovDeg);
    if (currentTier === 'potato') {
      bodyManager.updateBlobShadows();
    }
    renderFrame(0);
    const restoreMs = performance.now() - restoreStart;
    options.onContextRestored?.(restoreMs);
    scheduleFrame();
  };

  const handleWebGlContextRestored = () => {
    contextLost = false;
    rebuildAfterContextRestore();
  };

  const handleShaderError = (
    gl: WebGLRenderingContext,
    _program: WebGLProgram,
    glVertexShader: WebGLShader,
    glFragmentShader: WebGLShader,
  ) => {
    const vertexSource = gl.getShaderSource(glVertexShader);
    const fragmentSource = gl.getShaderSource(glFragmentShader);
    const entry = registry.matchFailedSource(vertexSource, fragmentSource);
    if (!entry) {
      console.error('Physia shader compile failure (unregistered shader).');
      return;
    }
    registry.markFailed(entry.id);
    console.warn(`Physia shader "${entry.id}" failed to compile; using fallback material.`);
    if (entry.id === 'composite') {
      postFailed = true;
      post?.dispose();
      post = null;
    } else {
      const fallback = registry.fallbackFor(entry.id);
      if (fallback) {
        scene.traverse((object) => {
          if (object instanceof Mesh) {
            const material = object.material;
            const materials = Array.isArray(material) ? material : [material];
            for (let i = 0; i < materials.length; i += 1) {
              const candidate = materials[i];
              if (candidate && candidate.userData.physiaShaderId === entry.id) {
                if (Array.isArray(material)) {
                  material[i] = fallback;
                } else {
                  object.material = fallback;
                }
                candidate.dispose();
              }
            }
          }
        });
      }
    }
    options.onShaderFallback?.(entry.id);
  };

  renderer.debug.onShaderError = handleShaderError;

  const initSceneGraph = () => {
    measureCanvas();
    applySize();
    rebuildEnvironment();
    rebuildCaustics();
    ensureTrails();
    buildPost();
    configureShadowMap();
  };
  initSceneGraph();

  canvas.addEventListener('webglcontextlost', handleWebGlContextLost);
  canvas.addEventListener('webglcontextrestored', handleWebGlContextRestored);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => handleResize(false));
    observer.observe(canvas);
    resizeObserver = observer;
  }
  windowResizeHandler = () => handleResize(false);
  window.addEventListener('resize', windowResizeHandler);

  if (screenshotMode) {
    applyCamera();
  } else {
    scheduleFrame();
  }

  const markInteraction = () => {
    rig.markInteraction();
    if (!firstInteractionFired) {
      firstInteractionFired = true;
      options.onFirstInteraction?.();
    }
  };

  const rendererString = (() => {
    try {
      const context = renderer.getContext();
      const debugInfo = context.getExtension('WEBGL_debug_renderer_info');
      if (!debugInfo) {
        return null;
      }
      const raw = context.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
      return typeof raw === 'string' ? raw : null;
    } catch {
      return null;
    }
  })();

  const unregisterDiagnostics = registerRendererDiagnostics(() => {
    if (disposed) {
      return null;
    }
    const snapshot = handle.stats();
    return {
      backend: snapshot.backend,
      rendererString,
      tier: snapshot.tier,
      ladder: {
        dprOffset: snapshot.ladderDprOffset,
        ssaoEnabled: snapshot.ladderSsao,
        bloomScaleFactor: snapshot.ladderBloomScale,
        shadowThrottle: snapshot.ladderShadowThrottle,
      },
      dpr: snapshot.dpr,
      canvasSize: [canvas.width, canvas.height] as const,
      drawCalls: snapshot.drawCalls,
      triangles: snapshot.triangles,
      programs: snapshot.programs,
      textures: snapshot.textures,
      geometries: snapshot.geometries,
      frameMsP50: snapshot.frameMsP50,
      frameMsP95: snapshot.frameMsP95,
      contextLosses: snapshot.contextLosses,
      controllerLog: controller.decisionLog().slice(-RENDER_CONFIG.controllerLog.diagnosticsTail),
    };
  });

  const handle: RendererHandle = {
    setScene(nextDescriptor) {
      const accentChanged = nextDescriptor.accentHex !== currentAccent;
      const themeChanged = nextDescriptor.theme !== currentTheme;
      descriptor = nextDescriptor;
      currentAccent = nextDescriptor.accentHex;
      if (themeChanged) {
        currentTheme = nextDescriptor.theme;
        rebuildEnvironment();
      } else if (accentChanged) {
        rebuildEnvironment();
      }
      bodyManager.setAnimationTime(performance.now());
      bodyManager.setBodies(nextDescriptor.bodies);
      buildProps(nextDescriptor.props);
      trails?.clear();
      rebuildFloor();
      rebuildCaustics();
      bodyManager.setBlobShadows(currentTier === 'potato');
      if (nextDescriptor.camera) {
        rig.setView({
          azimuthRad: nextDescriptor.camera.azimuthRad,
          polarRad: nextDescriptor.camera.polarRad,
          distanceM: nextDescriptor.camera.distanceM,
          target: nextDescriptor.camera.target,
        });
      }
      applySize();
      shadowDirty = true;
      configureShadowMap();
    },
    setTransforms(transforms) {
      bodyManager.setTransforms(transforms);
      lastTransforms = transforms;
      shadowDirty = true;
    },
    setVisualLab(lab) {
      if (lab === currentLab) return;
      currentLab = lab;
      if (overhaul) {
        rebuildEnvironment();
        rebuildFloor();
        rebuildCaustics();
        ensureTrails();
        buildPost();
      } else {
        ensureTrails();
      }
      shadowDirty = true;
    },
    setOverhaul(enabled) {
      if (enabled === overhaul) return;
      overhaul = enabled;
      rebuildEnvironment();
      rebuildFloor();
      rebuildCaustics();
      ensureTrails();
      applySize();
      buildPost();
      shadowDirty = true;
    },
    setEffectOverrides(overrides) {
      effectOverrides = { ...overrides };
      buildPost();
      rebuildCaustics();
      ensureTrails();
      shadowDirty = true;
    },
    activeEffects() {
      return effectsForTier(currentTier, effectOverrides);
    },
    visualLab() {
      return currentLab;
    },
    backendInfo() {
      return {
        backend: 'webgl2',
        webgpuApi: hasWebGpuApi(),
        lab: currentLab,
        overhaul,
      };
    },
    setTier(tier) {
      if (tier === currentTier) {
        return;
      }
      const previous = currentTier;
      currentTier = tier;
      controller.setOverride(tier);
      applySacrificeState(controller.sacrifice());
      resizeTierResources(previous);
    },
    focusOn(id) {
      const transform = bodyManager.getBodyTransform(id);
      const body = bodyManager.getBodyDescriptor(id);
      if (!transform || !body) {
        return;
      }
      selectedForDof = id;
      const radius = Math.max(body.size[0], body.size[1], body.size[2]) / 2;
      rig.focusOn(transform.position, radius, performance.now());
      markInteraction();
    },
    screenshot(opts: ScreenshotOpts) {
      return new Promise<Blob>((resolve, reject) => {
        if (opts.tier) {
          handle.setTier(opts.tier);
        }
        if (opts.width || opts.height) {
          widthPx = opts.width ?? widthPx;
          heightPx = opts.height ?? heightPx;
          applySize();
        }
        if (typeof opts.time === 'number') {
          elapsed = opts.time;
        }
        updateCameraAndLod(0, performance.now(), false);
        renderFrame(0);
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Unable to capture canvas screenshot.'));
          }
        }, 'image/png');
      });
    },
    stats(): RenderStats {
      const p50 = percentile(frameTimes, TIMING.ringPercentileP50);
      const p95 = percentile(frameTimes, TIMING.ringPercentileP95);
      const fps = p50 > 0 ? Math.min(TIMING.statsMaxFramesPerSecond, MS_PER_SECOND / p50) : 0;
      const memoryBytes =
        (post?.renderTargetBytes() ?? 0) +
        renderer.info.memory.geometries * RENDER_CONFIG.math.geometryEstimateBytes;
      return {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        programs: renderer.info.programs?.length ?? 0,
        textures: renderer.info.memory.textures,
        geometries: renderer.info.memory.geometries,
        dpr: effectiveDpr,
        frameMsP50: p50,
        frameMsP95: p95,
        tier: currentTier,
        bodyDrawCalls: bodyManager.bodyDrawCalls(),
        fps,
        backend: 'webgl2',
        contextLosses,
        gpuTimerMs: null,
        memoryEstimateMb: memoryBytes / RENDER_CONFIG.math.bytesPerMegabyte,
        ladderDprOffset: sacrifice.dprOffset,
        ladderSsao: sacrifice.ssaoEnabled,
        ladderBloomScale: sacrifice.bloomScaleFactor,
        ladderShadowThrottle: sacrifice.shadowThrottle,
      };
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      unregisterDiagnostics();
      clearActiveRenderer(handle);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (resizeTimer !== null) {
        clearTimeout(resizeTimer);
      }
      canvas.removeEventListener('webglcontextlost', handleWebGlContextLost);
      canvas.removeEventListener('webglcontextrestored', handleWebGlContextRestored);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      resizeObserver?.disconnect();
      if (windowResizeHandler) {
        window.removeEventListener('resize', windowResizeHandler);
      }
      post?.dispose();
      trails?.dispose();
      trails = null;
      if (causticsMesh) {
        causticsMesh.geometry.dispose();
        const mats = causticsMesh.material;
        (Array.isArray(mats) ? mats : [mats]).forEach((m) => m.dispose());
        causticsMesh = null;
      }
      bodyManager.dispose();
      disposeProps();
      floor?.dispose();
      backdrop?.dispose();
      environment?.dispose();
      lightRig?.dispose();
      geometryCatalog.dispose();
      materialLibrary.dispose();
      renderer.dispose();
    },
    renderAt(timeSeconds) {
      const start = performance.now();
      elapsed = timeSeconds;
      options.onBeforeFrame?.(timeSeconds, 0);
      bodyManager.setAnimationTime(performance.now());
      updateCameraAndLod(0, performance.now(), false);
      renderFrame(0);
      pushFrameTime(Math.max(performance.now() - start, RENDER_CONFIG.timing.minCanvasPx));
    },
    setTime(timeSeconds) {
      elapsed = timeSeconds;
    },
    setReducedMotion(next) {
      reducedMotion = next;
      rig.setReducedMotion(next);
      post?.setGrainEnabled(!next);
      bodyManager.setSpawnAnimationEnabled(spawnAnimationEnabled());
    },
    setTheme(theme) {
      if (theme === currentTheme) {
        return;
      }
      currentTheme = theme;
      rebuildEnvironment();
      rebuildFloor();
      shadowDirty = true;
      configureShadowMap();
    },
    setColorBlindPalette(enabled) {
      if (enabled === colorBlindPalette) {
        return;
      }
      colorBlindPalette = enabled;
      void colorBlindPalette;
      rebuildFloor();
    },
    resetView(preset: CameraPreset = 'iso') {
      rig.setPreset(preset);
      markInteraction();
    },
    orbitBy(deltaAzimuthRad, deltaPolarRad) {
      rig.orbit(deltaAzimuthRad, deltaPolarRad);
      markInteraction();
    },
    panBy(deltaX, deltaY) {
      rig.pan(deltaX, deltaY);
      markInteraction();
    },
    zoomBy(notches) {
      rig.zoomByWheel(notches);
      markInteraction();
    },
    setQualityOverride(override) {
      controller.setOverride(override);
      if (override !== 'auto' && override !== currentTier) {
        handle.setTier(override);
      }
    },
    setBatteryInfo(info) {
      controller.setBattery(info);
    },
    controllerLog() {
      return controller.decisionLog();
    },
    isAttractIdle() {
      return !screenshotMode && !isAttractBlocked() && rig.idleTimeMs() >= CAM.attractIdleMs;
    },
    setSelectedForDof(id) {
      selectedForDof = id;
    },
    getCanvas() {
      return canvas;
    },
    projectToScreen(point) {
      if (typeof point[0] !== 'number' || !Number.isFinite(point[0] + point[1] + point[2])) {
        return null;
      }
      camera.updateMatrixWorld();
      const vector = new Vector3(point[0], point[1], point[2]).project(camera);
      return {
        x: (vector.x * RENDER_CONFIG.math.easeHalf + RENDER_CONFIG.math.easeHalf) * widthPx,
        y: (-vector.y * RENDER_CONFIG.math.easeHalf + RENDER_CONFIG.math.easeHalf) * heightPx,
        visible: vector.z > -1 && vector.z < 1,
      };
    },
    screenToRay(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return null;
      }
      const ndcX =
        ((clientX - rect.left) / rect.width) * RENDER_CONFIG.math.easeHalf -
        RENDER_CONFIG.math.easeHalf;
      const ndcY =
        RENDER_CONFIG.math.easeHalf -
        ((clientY - rect.top) / rect.height) * RENDER_CONFIG.math.easeHalf;
      camera.updateMatrixWorld();
      const point = new Vector3(ndcX, ndcY, RENDER_CONFIG.math.easeHalf).unproject(camera);
      const origin: [number, number, number] = [
        camera.position.x,
        camera.position.y,
        camera.position.z,
      ];
      const dx = point.x - camera.position.x;
      const dy = point.y - camera.position.y;
      const dz = point.z - camera.position.z;
      const length = Math.hypot(dx, dy, dz) || 1;
      return {
        origin,
        direction: [dx / length, dy / length, dz / length],
      };
    },
  };

  void buildPost;
  setActiveRenderer(handle);
  return handle;
}

export type { ShaderMaterial };
