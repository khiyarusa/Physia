import { useEffect, useLayoutEffect, useRef } from 'react';
import { HOME_HERO_CONFIG, type HomeHeroTier } from '../config/home';
import {
  advanceHeroBodies,
  createHeroBodies,
  createHeroStars,
  stepHeroBodies,
  type HeroBody as Body,
  type HeroStar as Star,
} from '../sim/home-hero';
import { readScreenshotParams } from './screenshot-mode';

interface HomeHeroSceneProps {
  readonly paused: boolean;
  readonly reducedMotion: boolean;
  readonly tier: HomeHeroTier;
}

const FULL_CIRCLE_RAD = Math.PI * 2;
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const DEFAULT_DPR = 1;

export function HomeHeroScene({ paused, reducedMotion, tier }: HomeHeroSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bodiesRef = useRef<Body[] | null>(null);
  const trailsRef = useRef<Float32Array[]>([]);
  const starsRef = useRef<Star[]>([]);
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const pausedRef = useRef(paused);
  const reducedRef = useRef(reducedMotion);

  useLayoutEffect(() => {
    pausedRef.current = paused;
    reducedRef.current = reducedMotion;
  }, [paused, reducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cfg = HOME_HERO_CONFIG;
    const visual = cfg.visual;
    const count = Math.min(cfg.bodyCount[tier] ?? cfg.bodyCount.medium, cfg.radii.length);
    const bodies = createHeroBodies(count);
    // Warm up deterministically so the first frame is already a stable orbit.
    advanceHeroBodies(bodies, cfg.warmupSec);
    bodiesRef.current = bodies;
    const trailLength = cfg.trailLength;
    const trails = bodies.map(() => new Float32Array(trailLength * 2));
    for (let b = 0; b < bodies.length; b += 1) {
      const body = bodies[b];
      const trail = trails[b];
      if (!body || !trail) continue;
      for (let i = 0; i < trailLength; i += 1) {
        trail[i * 2] = body.x;
        trail[i * 2 + 1] = body.y;
      }
    }
    trailsRef.current = trails;

    const starCount = cfg.stars[tier] ?? cfg.stars.medium;
    const stars: Star[] = createHeroStars(starCount);
    starsRef.current = stars;

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || DEFAULT_DPR, cfg.dprCap);
      sizeRef.current = { width, height, dpr };
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    const render = () => {
      const { width, height, dpr } = sizeRef.current;
      if (width <= 0 || height <= 0) return;
      const dark = document.documentElement.dataset.theme === 'dark';
      const scale = Math.min(width, height) * visual.bodyCountScale;
      const cx = width * visual.centerX;
      const cy = height * visual.centerY;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Seeded star field.
      for (const star of starsRef.current) {
        ctx.globalAlpha =
          star.alpha * (dark ? visual.starThemeAlphaDark : visual.starThemeAlphaLight);
        ctx.fillStyle = dark ? visual.starColorDark : visual.starColorLight;
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * height, star.size, 0, FULL_CIRCLE_RAD);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Orbit rings.
      ctx.lineWidth = 1;
      for (let i = 0; i < bodies.length; i += 1) {
        const r = (cfg.radii[i] ?? cfg.radii[0]!) * scale;
        ctx.strokeStyle = dark
          ? `hsla(${visual.orbitHueBase + i * visual.orbitHueStep}, ${visual.orbitSatDark}%, ${visual.orbitLightDark}%, ${visual.orbitStrokeDark})`
          : `hsla(${visual.orbitHueLightBase + i * visual.orbitHueLightStep}, ${visual.orbitSatLight}%, ${visual.orbitLightLight}%, ${visual.orbitStrokeLight})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, r, r * visual.ellipseAspect, 0, 0, FULL_CIRCLE_RAD);
        ctx.stroke();
      }

      // Central glow.
      const coreRadius = scale * visual.coreRadius;
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreRadius);
      core.addColorStop(0, dark ? 'rgba(255, 214, 140, 0.95)' : 'rgba(235, 124, 40, 0.75)');
      core.addColorStop(
        visual.coreStopInner,
        dark
          ? `rgba(255, 154, 77, ${visual.coreGlowAlphaDark})`
          : `rgba(235, 124, 40, ${visual.coreGlowAlphaLight})`,
      );
      core.addColorStop(1, TRANSPARENT);
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, FULL_CIRCLE_RAD);
      ctx.fill();

      // Trails and bodies.
      for (let b = 0; b < bodies.length; b += 1) {
        const body = bodies[b];
        const trail = trailsRef.current[b];
        if (!body || !trail) continue;
        ctx.lineCap = 'round';
        for (let i = 0; i < trailLength - 1; i += 1) {
          const x1 = cx + (trail[i * 2] ?? 0) * scale;
          const y1 = cy + (trail[i * 2 + 1] ?? 0) * scale;
          const x2 = cx + (trail[(i + 1) * 2] ?? 0) * scale;
          const y2 = cy + (trail[(i + 1) * 2 + 1] ?? 0) * scale;
          const alpha = (i / trailLength) * (dark ? visual.trailAlphaDark : visual.trailAlphaLight);
          ctx.strokeStyle = `hsla(${body.hue}, ${visual.trailSat}%, ${dark ? visual.trailLightDark : visual.trailLightLight}%, ${alpha})`;
          ctx.lineWidth = visual.trailWidth;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        const bx = cx + body.x * scale;
        const by = cy + body.y * scale;
        const haloRadius = body.radius * visual.haloRadius;
        const halo = ctx.createRadialGradient(bx, by, 0, bx, by, haloRadius);
        halo.addColorStop(
          0,
          `hsla(${body.hue}, ${visual.bodySatBright}%, ${dark ? visual.bodyLightDark : visual.bodyLightLight}%, ${visual.haloAlpha})`,
        );
        halo.addColorStop(1, TRANSPARENT);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(bx, by, haloRadius, 0, FULL_CIRCLE_RAD);
        ctx.fill();
        ctx.fillStyle = dark
          ? `hsl(${body.hue}, ${visual.bodySatBright}%, ${visual.bodyLightDark}%)`
          : `hsl(${body.hue}, ${visual.bodySatMuted}%, ${visual.bodyLightLight}%)`;
        ctx.beginPath();
        ctx.arc(bx, by, body.radius, 0, FULL_CIRCLE_RAD);
        ctx.fill();
      }
    };

    const recordTrails = () => {
      for (let b = 0; b < bodies.length; b += 1) {
        const trail = trailsRef.current[b];
        const body = bodies[b];
        if (!body || !trail) continue;
        trail.copyWithin(0, 2);
        trail[(trailLength - 1) * 2] = body.x;
        trail[(trailLength - 1) * 2 + 1] = body.y;
      }
    };

    const staticMode =
      paused ||
      reducedRef.current ||
      readScreenshotParams(window.location.search).active ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (staticMode) {
      render();
      // Theme switches still update the static frame.
      const observer = new MutationObserver(render);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
      return () => {
        observer.disconnect();
        window.removeEventListener('resize', resize);
      };
    }

    let frame = 0;
    let last = 0;
    let accumulator = 0;
    const minFrameMs = cfg.msPerSecond / cfg.fpsCap;
    const loop = (now: number) => {
      frame = window.requestAnimationFrame(loop);
      if (pausedRef.current || document.hidden) {
        last = now;
        return;
      }
      if (last === 0) {
        last = now;
        render();
        return;
      }
      const elapsed = now - last;
      if (elapsed < minFrameMs) return;
      last = now;
      const deltaSec = Math.min(elapsed / cfg.msPerSecond, cfg.maxFrameDeltaSec);
      accumulator += deltaSec;
      let steps = 0;
      while (accumulator >= cfg.fixedStepSec && steps < cfg.maxStepsPerFrame) {
        stepHeroBodies(bodies, cfg.fixedStepSec);
        accumulator -= cfg.fixedStepSec;
        steps += 1;
      }
      if (steps > 0) recordTrails();
      render();
    };
    frame = window.requestAnimationFrame(loop);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [tier, reducedMotion, paused]);

  return (
    <canvas
      ref={canvasRef}
      className="home-hero-scene"
      data-testid="home-hero-scene"
      aria-hidden="true"
    />
  );
}
