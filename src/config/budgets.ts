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
