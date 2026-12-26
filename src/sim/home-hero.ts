import { HOME_HERO_CONFIG } from '../config/home';

export interface HeroBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
}

export interface HeroStar {
  x: number;
  y: number;
  size: number;
  alpha: number;
}

/** Deterministic mulberry32 generator for the home hero star field. */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createHeroBodies(count: number): HeroBody[] {
  const cfg = HOME_HERO_CONFIG;
  const bodies: HeroBody[] = [];
  for (let i = 0; i < count; i += 1) {
    const radius = cfg.radii[i] ?? cfg.radii[cfg.radii.length - 1] ?? 0.2;
    const angle = cfg.angles[i] ?? 0;
    const speed = Math.sqrt(cfg.gm / Math.max(radius, cfg.minOrbitRadius));
    bodies.push({
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius * cfg.visual.ellipseAspect,
      vx: -Math.sin(angle) * speed,
      vy: Math.cos(angle) * speed * cfg.visual.ellipseAspect,
      radius: cfg.bodyPx[i] ?? 2.5,
      hue: (i * cfg.hueStep + cfg.hueStart) % 360,
    });
  }
  return bodies;
}

export function stepHeroBodies(bodies: readonly HeroBody[], dt: number): void {
  const { gm, softening } = HOME_HERO_CONFIG;
  for (const body of bodies) {
    const r2 = body.x * body.x + body.y * body.y + softening;
    const invR3 = 1 / (r2 * Math.sqrt(r2));
    const ax = -gm * body.x * invR3;
    const ay = -gm * body.y * invR3;
    body.vx += ax * dt;
    body.vy += ay * dt;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
  }
}

export function advanceHeroBodies(bodies: readonly HeroBody[], seconds: number): void {
  const cfg = HOME_HERO_CONFIG;
  const step = cfg.fixedStepSec;
  let remaining = seconds;
  let guard = 0;
  while (remaining > 1e-9 && guard < cfg.maxStepGuard) {
    const dt = Math.min(step, remaining);
    stepHeroBodies(bodies, dt);
    remaining -= dt;
    guard += 1;
  }
}

export function createHeroStars(count: number): HeroStar[] {
  const rng = createSeededRandom(HOME_HERO_CONFIG.seed);
  const stars: HeroStar[] = [];
  const visual = HOME_HERO_CONFIG.visual;
  for (let i = 0; i < count; i += 1) {
    stars.push({
      x: rng(),
      y: rng(),
      size: visual.starSizeBase + rng() * visual.starSizeRange,
      alpha: visual.starAlphaBase + rng() * visual.starAlphaRange,
    });
  }
  return stars;
}
