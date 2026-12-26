/**
 * Home hero "living lab" scene configuration (stage 22).
 * A real, deterministic Newtonian orbital simulation rendered on a 2D canvas:
 * semi-implicit Euler integration at a fixed timestep, seeded initial bodies,
 * and view-only trails. No wall clock is read by the integrator.
 */
export const HOME_HERO_CONFIG = {
  seed: 0x5eed21,
  /** Fixed simulation step in seconds. */
  fixedStepSec: 1 / 120,
  /** Maximum simulation time advanced per rendered frame (tab-switch guard). */
  maxFrameDeltaSec: 0.1,
  /** Render frame cap on home (weak systems first). */
  fpsCap: 30,
  /** Device pixel ratio cap for the decorative canvas. */
  dprCap: 1.5,
  /** Gravitational parameter (dimensionless simulation units). */
  gm: 1.9,
  softening: 0.045,
  /** Trail ring-buffer length per body. */
  trailLength: 34,
  /** Seconds of simulation warm-up before first frame (stable orbits). */
  warmupSec: 4,
  /** Body counts by quality tier. */
  bodyCount: { potato: 3, low: 4, medium: 5, high: 6, ultra: 6 },
  /** Orbital radii (normalized to min(viewport width, height)). */
  radii: [0.15, 0.23, 0.31, 0.4, 0.49, 0.58],
  /** Angular start offsets in radians. */
  angles: [0.4, 2.6, 4.1, 1.2, 5.3, 3.4],
  /** Visual radii in CSS pixels before DPR scaling. */
  bodyPx: [3.2, 2.2, 2.8, 2.4, 3.4, 2.6],
  /** Star field density by tier (decorative seeded dots). */
  stars: { potato: 24, low: 40, medium: 64, high: 88, ultra: 104 },
  /** Simulation guards and orbital geometry. */
  minOrbitRadius: 0.05,
  maxStepGuard: 600,
  maxStepsPerFrame: 16,
  msPerSecond: 1000,
  /** Deterministic body colours. */
  hueStart: 18,
  hueStep: 47,
  /** Visual layout (view-only, never physics). */
  visual: {
    ellipseAspect: 0.62,
    centerX: 0.5,
    centerY: 0.52,
    orbitalRadiusScale: 0.5,
    bodyCountScale: 0.5,
    starSizeBase: 0.6,
    starSizeRange: 1.8,
    starAlphaBase: 0.18,
    starAlphaRange: 0.5,
    starThemeAlphaDark: 0.85,
    starColorDark: '#dbeafe',
    starColorLight: '#3b4a6b',
    starThemeAlphaLight: 0.35,
    orbitStrokeDark: 0.14,
    orbitStrokeLight: 0.13,
    orbitHueBase: 200,
    orbitHueStep: 24,
    orbitHueLightBase: 215,
    orbitHueLightStep: 18,
    orbitSatDark: 80,
    orbitLightDark: 72,
    orbitSatLight: 55,
    orbitLightLight: 38,
    coreRadius: 0.16,
    coreStopInner: 0.35,
    coreGlowAlphaDark: 0.28,
    coreGlowAlphaLight: 0.18,
    trailAlphaDark: 0.45,
    trailAlphaLight: 0.32,
    trailSat: 85,
    trailLightDark: 70,
    trailLightLight: 42,
    trailWidth: 1.2,
    haloRadius: 4,
    haloAlpha: 0.55,
    bodyLightDark: 76,
    bodyLightLight: 40,
    bodySatBright: 92,
    bodySatMuted: 78,
    screenOpacity: 0.92,
    reducedOpacity: 0.88,
  },
} as const;

/** Home shell display config. */
export const HOME_UI_CONFIG = {
  recentShown: 3,
} as const;

export type HomeHeroTier = keyof typeof HOME_HERO_CONFIG.bodyCount;
