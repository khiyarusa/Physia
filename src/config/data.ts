/** Stage 12 data, graphs, measurement & reports typed config. */
export const DATA_CONFIG = {
  sampling: {
    defaultPeriodSec: 1 / 60,
    periodsSec: [1 / 240, 1 / 120, 1 / 60, 1 / 30, 1 / 10, 0.25, 0.5, 1] as readonly number[],
    minPeriodSec: 1 / 240,
    maxPeriodSec: 1,
    maxSamplePeriods: 120000,
    chunkSamples: 256,
    defaultDurationSec: 12,
    maxMarkers: 200,
  },
  tiers: {
    potato: { maxSeries: 6, samplesPerSeries: 120000, memoryBytes: 24e6, graphMaxMs: 6 },
    low: { maxSeries: 8, samplesPerSeries: 240000, memoryBytes: 48e6, graphMaxMs: 5 },
    medium: { maxSeries: 12, samplesPerSeries: 600000, memoryBytes: 96e6, graphMaxMs: 4 },
    high: { maxSeries: 16, samplesPerSeries: 1200000, memoryBytes: 192e6, graphMaxMs: 3 },
    ultra: { maxSeries: 16, samplesPerSeries: 1200000, memoryBytes: 192e6, graphMaxMs: 3 },
  },
  graph: {
    maxTicks: 8,
    maxPointsPerPixel: 2,
    defaultWidthPx: 520,
    defaultHeightPx: 280,
    minWidthPx: 280,
    minHeightPx: 180,
    palette: [
      '#38bdf8',
      '#f472b6',
      '#facc15',
      '#4ade80',
      '#a78bfa',
      '#fb923c',
      '#22d3ee',
      '#e879f9',
    ] as readonly string[],
    colorBlindPalette: [
      '#0072B2',
      '#E69F00',
      '#009E73',
      '#CC79A7',
      '#56B4E9',
      '#D55E00',
      '#F0E442',
      '#000000',
    ] as readonly string[],
    dashPatterns: [[], [6, 4], [2, 3], [8, 3, 2, 3]] as readonly (readonly number[])[],
    r2VeryGood: 0.99,
    r2Roughly: 0.95,
  },
  fits: {
    minPointsLinear: 2,
    minPointsQuadratic: 3,
    minPointsExponential: 3,
    minPointsPower: 3,
    minPointsSine: 16,
    lmMaxIterations: 50,
    lmRelativeTolerance: 1e-10,
    lmStepEps: 1e-6,
    singularRelativeThreshold: 1e-12,
    sineMaxFrequencyHz: 50,
  },
  csv: {
    version: 1,
    significantDigits: 8,
    maxImportBytes: 5 * 1024 * 1024,
    maxImportRows: 200000,
    maxReportedRowErrors: 20,
  },
  report: {
    maxTableSeries: 16,
    maxRowsPreview: 8,
    maxPageSeriesTableRows: 16,
  },
  instruments: {
    rulerMaxTicks: 12,
    protractorStepDeg: 15,
    stopwatchMaxLaps: 20,
    gaugeMaxWidthPx: 160,
  },
  quantities: {
    defaultUncertaintyFraction: 0,
    maxProbes: 16,
  },
  benchmark: {
    sceneId: 'bench-data-8series',
    seriesCount: 8,
    durationSec: 60,
    sampleHz: 240,
    recorderBudgetMs: 0.25,
    fitBudgetMs: 120,
    csvRows: 600000,
  },
  docs: {
    sampleRatesNote:
      'Sampling occurs after completed fixed simulation steps; t is that step sim time.',
    modelLimitsNote:
      'Values are simulated from Physia models; model limits are documented in the app and docs. No physical instrument was used.',
  },
} as const;

export type DataTier = keyof typeof DATA_CONFIG.tiers;
export type FitModelId = 'linear' | 'quadratic' | 'exponential' | 'power' | 'sine';
