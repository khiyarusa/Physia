/**
 * Physia design tokens — single source of truth (docs/deep/13 §6–§8, §19).
 * `scripts/gen-tokens.mjs` generates src/styles/tokens.css from this file.
 * Components reference token names / CSS custom properties, never raw hex.
 *
 * Conflict note (recorded in PROGRESS.md): stage 00 §7.3 lists an older vector
 * palette and fa/en line-heights; deep/13 §7–§8 is the normative visual
 * contract, so deep/13 values are used here and `energy` is added from stage 00.
 */
export const tokens = {
  color: {
    neutral: {
      light: {
        50: '#F7F9FC',
        100: '#EEF2F8',
        200: '#DFE6F1',
        300: '#C9D4E5',
        400: '#A6B5CE',
        500: '#7E90AE',
        600: '#5A6B8C',
        700: '#3F4E6C',
        800: '#2B3854',
        900: '#1C2740',
        950: '#111A2E',
        1000: '#080D18',
      },
      dark: {
        50: '#F4F7FD',
        100: '#E4EAF6',
        200: '#C8D2E8',
        300: '#A5B3D1',
        400: '#8392B4',
        500: '#657596',
        600: '#4A5A7B',
        700: '#344260',
        800: '#232F4A',
        900: '#171F35',
        950: '#0F1526',
        1000: '#0B0F1A',
      },
    },
    themes: {
      light: {
        bg: '#F4F6FB',
        surface: '#FFFFFF',
        surfaceMuted: '#E8ECF5',
        text: '#14213D',
        textMuted: '#5A6B8C',
        border: '#D7DEEE',
        success: '#1F9D66',
        successText: '#157A4E',
        warning: '#D97706',
        warningText: '#9A5204',
        danger: '#D92D20',
        dangerText: '#B42318',
        info: '#2563EB',
        infoText: '#1D4ED8',
        accent: '#2563EB',
        onAccent: '#FFFFFF',
        focusRing: '#2563EB',
      },
      dark: {
        bg: '#0B0F1A',
        surface: '#151B2D',
        surfaceMuted: '#1E2740',
        text: '#EDF1FA',
        textMuted: '#9AA8C7',
        border: '#2A3552',
        success: '#2ECC8F',
        successText: '#2ECC8F',
        warning: '#F5A524',
        warningText: '#F5A524',
        danger: '#F97066',
        dangerText: '#F97066',
        info: '#5B8DEF',
        infoText: '#8AB4F8',
        accent: '#5B8DEF',
        onAccent: '#0B0F1A',
        focusRing: '#8AB4F8',
      },
    },
    /** One accent per lab (deep/13 §7). */
    labs: {
      mechanics: '#F97316',
      gravity: '#7C3AED',
      fluids: '#0284C7',
      waves: '#DB2777',
      electricity: '#EAB308',
      thermo: '#DC2626',
      relativity: '#0F766E',
      quantum: '#4F46E5',
      sandbox: '#16A34A',
    },
    /** Semantic vector/field colors, identical in every lab (deep/13 §7). */
    vectors: {
      default: {
        velocity: '#22C55E',
        acceleration: '#F59E0B',
        force: '#EF4444',
        momentum: '#8B5CF6',
        electricField: '#EAB308',
        magneticField: '#06B6D4',
        energy: '#F76B15',
        chargePositive: '#EF4444',
        chargeNegative: '#3B82F6',
      },
      /** Okabe–Ito based color-blind-safe variant palette. */
      colorBlind: {
        velocity: '#009E73',
        acceleration: '#56B4E9',
        force: '#D55E00',
        momentum: '#CC79A7',
        electricField: '#F0E442',
        magneticField: '#0072B2',
        energy: '#E69F00',
        chargePositive: '#D55E00',
        chargeNegative: '#0072B2',
      },
    },
  },
  spacing: {
    4: 4,
    8: 8,
    12: 12,
    16: 16,
    24: 24,
    32: 32,
    48: 48,
    64: 64,
  },
  /** Stage 20 spacious layout scale v2: generous gutters, canvas-first grid, panel safe areas. */
  layout: {
    gutters: {
      xs: 12,
      sm: 16,
      md: 24,
      lg: 32,
      xl: 48,
    },
    density: {
      comfortable: { gutter: 24, panelGap: 16, controlGap: 12, panelPadding: 16 },
      compact: { gutter: 16, panelGap: 12, controlGap: 8, panelPadding: 12 },
    },
    panel: {
      safeArea: 16,
      edgeInset: 12,
      maxWidth: 360,
      collapseHandle: 40,
    },
    canvas: {
      minViewportRatio: 0.75,
      homeMinViewportRatio: 0.8,
    },
    budgets: {
      visibleControlsLabMax: 12,
      homePrimaryChoicesMax: 3,
    },
    topBarHeight: 64,
    dockHeight: 40,
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    full: 9999,
  },
  elevation: {
    level1: '0 1px 2px rgba(8, 13, 24, 0.08), 0 2px 8px rgba(8, 13, 24, 0.06)',
    level2: '0 4px 12px rgba(8, 13, 24, 0.10), 0 12px 28px rgba(8, 13, 24, 0.08)',
    level3: '0 10px 30px rgba(8, 13, 24, 0.16), 0 24px 64px rgba(8, 13, 24, 0.14)',
    glass: {
      blurPx: 16,
      saturatePercent: 140,
      borderAlpha: 0.12,
      opacity: 0.72,
      opaqueFallback: 0.92,
    },
  },
  typography: {
    fontFa:
      "'Vazirmatn Variable', 'Inter Variable', system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif",
    fontEn:
      "'Inter Variable', 'Vazirmatn Variable', system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif",
    fontMono:
      "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
    scale: {
      caption: 12,
      body: 14,
      bodyLarge: 16,
      title: 20,
      headline: 28,
      display: 40,
    },
    weight: {
      regular: 400,
      emphasis: 600,
      display: 800,
    },
    lineHeight: {
      fa: 1.9,
      en: 1.5,
    },
  },
  motion: {
    duration: {
      fast: 120,
      base: 200,
      slow: 320,
    },
    easing: {
      springPanel: 'cubic-bezier(0.22, 1, 0.36, 1)',
      springPop: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      springDock: 'cubic-bezier(0.28, 1.3, 0.5, 1)',
      easeOut: 'ease-out',
      easeInOutCubic: 'cubic-bezier(0.65, 0, 0.35, 1)',
    },
    cameraDollyMs: 600,
    hintPulseMs: 1_200,
    starStaggerMs: 90,
    toastLifeMs: 4_000,
    skeletonShimmerMs: 1_400,
    spring: {
      panel: { stiffness: 260, damping: 28, mass: 1 },
      pop: { stiffness: 420, damping: 22, mass: 1 },
      dock: { stiffness: 320, damping: 26, mass: 1 },
    },
  },
  glass: {
    blurPx: 16,
    saturatePercent: 140,
    borderAlpha: 0.12,
    opacity: 0.72,
    opaqueFallback: 0.92,
  },
  zIndex: {
    background: 0,
    canvas: 1,
    overlay: 10,
    topBar: 20,
    dialog: 30,
    toast: 40,
    tooltip: 50,
  },
} as const;

export type DesignTokens = typeof tokens;
export type ThemeName = keyof typeof tokens.color.themes;
export type LabAccentId = keyof typeof tokens.color.labs;
export type VectorColorId = keyof typeof tokens.color.vectors.default;

/** Text-on-background pairs checked by the WCAG contrast unit test. */
export const CONTRAST_PAIRS = [
  { foreground: 'text', background: 'bg', largeOnly: false },
  { foreground: 'text', background: 'surface', largeOnly: false },
  { foreground: 'text', background: 'surfaceMuted', largeOnly: false },
  { foreground: 'textMuted', background: 'bg', largeOnly: false },
  { foreground: 'textMuted', background: 'surface', largeOnly: false },
  { foreground: 'textMuted', background: 'surfaceMuted', largeOnly: false },
  { foreground: 'successText', background: 'surfaceMuted', largeOnly: false },
  { foreground: 'warningText', background: 'surfaceMuted', largeOnly: false },
  { foreground: 'dangerText', background: 'surfaceMuted', largeOnly: false },
  { foreground: 'infoText', background: 'surfaceMuted', largeOnly: false },
  { foreground: 'successText', background: 'surface', largeOnly: false },
  { foreground: 'successText', background: 'bg', largeOnly: false },
  { foreground: 'warningText', background: 'surface', largeOnly: false },
  { foreground: 'warningText', background: 'bg', largeOnly: false },
  { foreground: 'dangerText', background: 'surface', largeOnly: false },
  { foreground: 'dangerText', background: 'bg', largeOnly: false },
  { foreground: 'infoText', background: 'surface', largeOnly: false },
  { foreground: 'infoText', background: 'bg', largeOnly: false },
  { foreground: 'onAccent', background: 'accent', largeOnly: false },
  { foreground: 'focusRing', background: 'bg', largeOnly: true },
  { foreground: 'focusRing', background: 'surface', largeOnly: true },
] as const;

export const SPACING_VALUES = Object.values(tokens.spacing);
export const TYPE_SCALE_VALUES = Object.values(tokens.typography.scale);
export const MOTION_DURATIONS = Object.values(tokens.motion.duration);
