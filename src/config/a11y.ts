/** Stage 16 accessibility, i18n and bidi thresholds (single typed source). */
export const A11Y_CONFIG = {
  contrast: {
    textMin: 4.5,
    largeMin: 3,
    largeTextPx: 24,
    largeBoldPx: 19,
  },
  targets: {
    comfortablePx: 40,
    compactPx: 36,
  },
  motion: {
    maxFlashesPerSecond: 3,
    coachPulseLoopsMax: 3,
    announceThrottleMs: 500,
  },
  scale: {
    min: 0.8,
    max: 1.5,
    steps: [0.8, 0.9, 1, 1.1, 1.25, 1.5] as readonly number[],
  },
  bidi: {
    isolateStart: '\u2068',
    isolateEnd: '\u2069',
  },
  locale: {
    persianCalendar: 'fa-IR-u-ca-persian',
  },
  audit: {
    maxHardcodedStringsInNewUi: 0,
    requiredLandmarks: ['banner', 'main'],
    minLaunchableLabs: 8,
  },
} as const;

export type A11yConfig = typeof A11Y_CONFIG;
