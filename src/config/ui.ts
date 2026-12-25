/** Stage 13 UI polish, motion, modes, palette, onboarding and attract config. */
export const UI_CONFIG = {
  springs: {
    gentle: { stiffness: 420, damping: 41, mass: 1 },
    snappy: { stiffness: 700, damping: 53, mass: 1 },
    playful: { stiffness: 320, damping: 26, mass: 1 },
  },
  motion: {
    maxSubstepMs: 8,
    settleEpsilon: 0.01,
    settleVelocityEpsilon: 0.05,
    reducedFadeMs: 80,
    panelSlidePx: 12,
    dialogScaleFrom: 0.97,
    toastSlideMs: 220,
    labSwitchMs: 450,
    modeStaggerMs: 30,
    modeStaggerCapMs: 180,
    valueFlashMs: 300,
    pulseMs: 1600,
    pulseLoops: 3,
  },
  palette: {
    maxResults: 24,
    indexTargetEntries: 2000,
    openBudgetMs: 50,
    queryBudgetMs: 8,
    recentCap: 8,
    recentStorageKey: 'physia.palette.recent.v1',
  },
  attract: {
    defaultDelaySec: 45,
    fpsCap: 30,
    minDelaySec: 10,
    maxDelaySec: 300,
  },
  onboarding: {
    storageKey: 'physia.onboarding.v1',
    steps: ['welcome', 'probe', 'record'] as readonly string[],
  },
  layout: {
    compactTargetPx: 36,
    comfortableTargetPx: 40,
    minPanelWidthPx: 320,
  },
  budgets: {
    panelOpenMs: 50,
    paletteOpenMs: 50,
    paletteQueryMs: 8,
    modeToggleMs: 120,
    labSwitchMs: 450,
    longTaskMs: 50,
    regressionRatio: 0.1,
  },
} as const;

export type UiSpringPreset = keyof typeof UI_CONFIG.springs;
export type AppMode = 'beginner' | 'advanced';
export type DensitySetting = 'comfortable' | 'compact';
