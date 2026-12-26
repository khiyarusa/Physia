/**
 * Performance and bundle budgets — imported by CI scripts so there is one
 * definition and no copies in YAML.
 */
export const BUDGETS = {
  bundle: {
    initialJsGzipKb: 350,
    initialCssGzipKb: 60,
    fontsTotalKb: 300,
  },
  startup: {
    fcpMs: 1_500,
    interactiveMs: 2_500,
    coldStartMs: 3_000,
    ciCpuThrottleRate: 4,
  },
  runtime: {
    fpsMediumTarget: 60,
    fpsPotatoFloor: 30,
    frameBudgetMs: 16.6,
    idleCpuPercentMax: 2,
    shellRamMbMax: 250,
  },
  ci: {
    wallTimeTargetMin: 12,
  },
  desktop: {
    windowsInstallerMbMax: 25,
  },
  renderer: {
    chunkMaxGzipKb: 450,
    heroDrawCallsLowMax: 60,
    heroDrawCallsMediumMax: 80,
    heroTrianglesLowMax: 250_000,
    heroTrianglesMediumMax: 600_000,
    instancingBodyDrawCallsMax: 6,
    cpuFrameP95MsMax: 6,
    potatoFrameBudgetMs: 33.3,
    gpuMemoryGrowthRatioMax: 0.05,
    contextRestoreBudgetMs: 2_000,
    perfRegressionRatioMax: 0.1,
  },
} as const;

export type Budgets = typeof BUDGETS;

/**
 * Stage 20 frozen v2 budgets. Baselines are measured on the CI weak profile and
 * recorded in docs/qa/v2-baselines.json + PROGRESS.md. Later v2 stages may
 * tighten these numbers, never loosen them without a written PROGRESS note.
 */
export const V2_BUDGETS = {
  frozenAt: 'stage-20',
  startup: {
    coldStartMs: 3_000,
    interactiveMs: 2_500,
    ciFcpMs: 1_500,
    ciInteractiveMs: 1_500,
  },
  fps: {
    heroFpsFloor: { potato: 30, low: 40, medium: 50, high: 60, ultra: 60 },
    heaviestLabFpsFloor: { potato: 30, low: 35, medium: 40, high: 50, ultra: 60 },
  },
  bundle: {
    initialJsGzipKbMax: 200,
    initialCssGzipKbMax: 30,
    fontsTotalKbMax: 300,
    rendererChunkGzipKbMax: 450,
    perLabUiChunkGzipKbMax: 220,
    solverChunkGzipKbMax: 1_800,
    totalGzipKbMax: 650,
  },
  memory: {
    heapAfterTourMbMax: 600,
    heapPeakMbMax: 600,
    leakSlopeMbPerMinMax: 0.5,
    longestTaskMsMax: 50,
  },
  screenshot: {
    maxDiffPixelRatio: 0.001,
  },
  layout: {
    canvasMinRatio: 0.75,
    visibleControlsLabMax: 12,
    homePrimaryChoicesMax: 3,
    idleRafMax: 0,
    contrastNormalMin: 4.5,
    contrastLargeMin: 3,
  },
  regressionRatioMax: 0.05,
  installers: {
    windowsSetupMbMax: 25,
    windowsMsiMbMax: 25,
    macosDmgMbMax: 25,
    linuxAppImageMbMax: 120,
    linuxDebMbMax: 25,
  },
  wasm: {
    coreMaxGzipKb: 120,
    coreMaxRawKb: 300,
    solverChunkMaxGzipKb: 1_800,
  },
} as const;

export type V2Budgets = typeof V2_BUDGETS;
