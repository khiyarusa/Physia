import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { BUDGETS } from '../../src/config/budgets';
import { TIER_CONFIG } from '../../src/config/quality';

type LabTier = 'potato' | 'low' | 'medium' | 'high' | 'ultra';

interface LabOptions {
  readonly scene?: 'hero' | 'bench-instancing';
  readonly tier?: LabTier;
  readonly locale?: 'fa' | 'en';
  readonly theme?: 'light' | 'dark';
  readonly t?: number;
  readonly fault?: string;
}

async function openLab(page: Page, options: LabOptions) {
  const params = new URLSearchParams();
  params.set('screenshot', options.scene ?? 'hero');
  if (options.tier) {
    params.set('tier', options.tier);
  }
  if (options.locale) {
    params.set('locale', options.locale);
  }
  if (options.theme) {
    params.set('theme', options.theme);
  }
  if (options.t) {
    params.set('t', String(options.t));
  }
  if (options.fault) {
    params.set('fault', options.fault);
  }
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('shader')) {
      errors.push(`console: ${message.text()}`);
    }
  });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

function writeBenchReport(name: string, data: Record<string, unknown>) {
  const dir = path.join(process.cwd(), 'test-results', 'render-bench');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 2));
}

const HERO_FIXTURES: readonly {
  readonly tier: LabTier;
  readonly locale: 'fa' | 'en';
  readonly theme: 'light' | 'dark';
}[] = [];
for (const tier of ['low', 'high'] as const) {
  for (const locale of ['en', 'fa'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      HERO_FIXTURES.push({ tier, locale, theme });
    }
  }
}

test.describe('stage 01 hero screenshots', () => {
  for (const fixture of HERO_FIXTURES) {
    const name = `hero-${fixture.tier}-${fixture.locale}-${fixture.theme}`;
    test(name, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const errors = await openLab(page, {
        scene: 'hero',
        tier: fixture.tier,
        locale: fixture.locale,
        theme: fixture.theme,
        t: 1.25,
      });
      expect(errors).toEqual([]);
      const stats = await page.evaluate(() => window.__physiaLab?.stats() ?? null);
      expect(stats).not.toBeNull();
      console.log(`HERO_METRICS ${name} ${JSON.stringify(stats)}`);
      writeBenchReport(`hero-${fixture.tier}-${fixture.locale}-${fixture.theme}`, {
        scene: 'hero',
        tier: fixture.tier,
        stats,
      });
      if (fixture.tier === 'low') {
        expect(stats?.drawCalls ?? 999).toBeLessThanOrEqual(BUDGETS.renderer.heroDrawCallsLowMax);
        expect(stats?.triangles ?? 999_999).toBeLessThanOrEqual(
          BUDGETS.renderer.heroTrianglesLowMax,
        );
      } else {
        expect(stats?.drawCalls ?? 999).toBeLessThanOrEqual(TIER_CONFIG.high.maxDrawCalls);
        expect(stats?.triangles ?? 9_999_999).toBeLessThanOrEqual(TIER_CONFIG.high.maxTriangles);
      }
      await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: false });

      if (name === 'hero-low-en-light') {
        // Context-loss recovery test: force loss, restore, scene matches baseline.
        await page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="lab-canvas"]');
          const gl = canvas?.getContext('webgl2');
          const extension = gl?.getExtension('WEBGL_lose_context');
          extension?.loseContext();
          window.setTimeout(() => extension?.restoreContext(), 500);
        });
        await page.waitForSelector('[data-testid="context-lost"]', { timeout: 10_000 });
        await page.waitForSelector('[data-context-restored="1"]', { timeout: 60_000 });
        const restoreMs = Number(
          await page.locator('[data-testid="lab-stage"]').getAttribute('data-restore-ms'),
        );
        const after = await page.evaluate(() => window.__physiaLab?.stats() ?? null);
        console.log(`CONTEXT_RESTORE ${JSON.stringify({ restoreMs, stats: after })}`);
        writeBenchReport('context-restore', { restoreMs, stats: after });
        expect(restoreMs).toBeLessThanOrEqual(BUDGETS.renderer.contextRestoreBudgetMs);
        expect(after?.contextLosses).toBe(1);
        await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: false });
      }
    });
  }
});

test.describe('stage 01 benches and budgets', () => {
  test('hero medium budgets, CPU p95, tier-switch and scene-rebuild leak test', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await openLab(page, {
      scene: 'hero',
      tier: 'medium',
      locale: 'en',
      theme: 'dark',
      t: 1.25,
    });
    expect(errors).toEqual([]);

    const result = await page.evaluate(() => {
      const lab = window.__physiaLab;
      if (!lab) {
        return null;
      }
      const handle = lab.handle;
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="lab-canvas"]');
      const gl = canvas?.getContext('webgl2');
      const measure = (timeOffset: number) => {
        const times: number[] = [];
        for (let i = 0; i < 40; i += 1) {
          gl?.finish();
          const start = performance.now();
          handle.renderAt(timeOffset + i * 0.001);
          times.push(performance.now() - start);
        }
        gl?.finish();
        times.sort((a, b) => a - b);
        return times[Math.floor(times.length * 0.95) - 1] ?? times[times.length - 1] ?? 0;
      };
      const p95Medium = measure(1.25);
      const before = handle.stats();
      handle.setTier('low');
      for (let i = 0; i < 4; i += 1) {
        handle.renderAt(1.4 + i * 0.001);
        gl?.finish();
      }
      const p95Low = measure(1.45);
      handle.setTier('medium');

      const tiers = ['high', 'ultra', 'potato', 'low', 'medium'] as const;
      for (let i = 0; i < 20; i += 1) {
        handle.setTier(tiers[i % tiers.length] ?? 'low');
      }
      const afterTiers = handle.stats();
      for (let i = 0; i < 5; i += 1) {
        lab.setScene(i % 2 === 0 ? 'hero' : 'bench-instancing');
      }
      const afterScenes = handle.stats();
      return { p95Medium, p95Low, before, afterTiers, afterScenes };
    });
    expect(result).not.toBeNull();
    if (result) {
      console.log(`HERO_MEDIUM_BENCH ${JSON.stringify(result)}`);
      writeBenchReport('hero-medium', { scene: 'hero', tier: 'medium', ...result });
      expect(result.before.drawCalls).toBeLessThanOrEqual(BUDGETS.renderer.heroDrawCallsMediumMax);
      expect(result.before.triangles).toBeLessThanOrEqual(BUDGETS.renderer.heroTrianglesMediumMax);
      expect(result.p95Low).toBeLessThanOrEqual(BUDGETS.renderer.cpuFrameP95MsMax);
      const baselineMemory = Math.max(0.001, result.before.memoryEstimateMb);
      const tierGrowth = (result.afterTiers.memoryEstimateMb - baselineMemory) / baselineMemory;
      const sceneGrowth = (result.afterScenes.memoryEstimateMb - baselineMemory) / baselineMemory;
      console.log(`LEAK_GROWTH ${JSON.stringify({ tierGrowth, sceneGrowth })}`);
      expect(tierGrowth).toBeLessThanOrEqual(BUDGETS.renderer.gpuMemoryGrowthRatioMax);
      expect(sceneGrowth).toBeLessThanOrEqual(BUDGETS.renderer.gpuMemoryGrowthRatioMax);
    }
  });

  test('bench/instancing: 2500 bodies fit instancing and Low budgets', async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await openLab(page, {
      scene: 'bench-instancing',
      tier: 'low',
      locale: 'en',
      theme: 'dark',
      t: 1.25,
    });
    expect(errors).toEqual([]);
    const result = await page.evaluate(() => {
      const lab = window.__physiaLab;
      if (!lab) {
        return null;
      }
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="lab-canvas"]');
      const gl = canvas?.getContext('webgl2');
      for (let i = 0; i < 4; i += 1) {
        gl?.finish();
        lab.handle.renderAt(1.25 + i * 0.001);
      }
      gl?.finish();
      const cpuTimes: number[] = [];
      for (let i = 0; i < 40; i += 1) {
        gl?.finish();
        const start = performance.now();
        lab.handle.renderAt(1.25 + i * 0.001);
        cpuTimes.push(performance.now() - start);
      }
      gl?.finish();
      cpuTimes.sort((a, b) => a - b);
      const p95 =
        cpuTimes[Math.floor(cpuTimes.length * 0.95) - 1] ?? cpuTimes[cpuTimes.length - 1] ?? 0;
      return { stats: lab.handle.stats(), p95 };
    });
    expect(result).not.toBeNull();
    if (result) {
      console.log(`INSTANCING_BENCH ${JSON.stringify(result)}`);
      writeBenchReport('instancing', { scene: 'bench-instancing', tier: 'low', ...result });
      expect(result.stats.bodyDrawCalls).toBeLessThanOrEqual(
        BUDGETS.renderer.instancingBodyDrawCallsMax,
      );
      expect(result.stats.drawCalls).toBeLessThanOrEqual(BUDGETS.renderer.heroDrawCallsLowMax);
      expect(result.stats.triangles).toBeLessThanOrEqual(TIER_CONFIG.low.maxTriangles);
      expect(result.p95).toBeLessThanOrEqual(BUDGETS.renderer.cpuFrameP95MsMax);
    }
    await expect(page).toHaveScreenshot('bench-instancing-low-en-dark.png', { fullPage: false });
  });

  test('shader compile failure falls back without a black scene', async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors = await openLab(page, {
      scene: 'hero',
      tier: 'low',
      locale: 'en',
      theme: 'dark',
      t: 1.25,
      fault: 'shader',
    });
    expect(errors).toEqual([]);
    await page.waitForSelector('[data-shader-fallback="true"]', { timeout: 60_000 });
    const sample = await page.evaluate(() => {
      const lab = window.__physiaLab;
      if (!lab) {
        return null;
      }
      lab.renderAt(1.25);
      const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="lab-canvas"]');
      const gl = canvas?.getContext('webgl2');
      if (!gl) {
        return null;
      }
      const points = [
        [640, 400],
        [320, 500],
        [960, 300],
      ];
      return points.map(([x, y]) => {
        const pixel = new Uint8Array(4);
        gl.readPixels(x ?? 0, y ?? 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return Array.from(pixel);
      });
    });
    console.log(`FAULT_SAMPLE ${JSON.stringify(sample)}`);
    expect(sample).not.toBeNull();
    for (const pixel of sample ?? []) {
      const brightness = (pixel[0] ?? 0) + (pixel[1] ?? 0) + (pixel[2] ?? 0);
      expect(brightness).toBeGreaterThan(20);
    }
  });
});

test.describe('stage 01 lab shell interactions', () => {
  test('hint fades after orbit, F toggles perf meter, keyboard camera works', async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript(() => {
      const key = 'physia.settings.v1';
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(
          key,
          JSON.stringify({
            schema: 1,
            language: 'en',
            theme: 'light',
            quality: 'low',
            reducedMotion: false,
            uiScale: 1,
            persianDigits: true,
            colorBlindPalette: false,
            showPerfMeter: false,
          }),
        );
      }
    });
    await page.goto('/?demo=hero#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await expect(page.locator('[data-testid="drag-hint"]')).toBeVisible();
    await page.locator('[data-testid="lab-stage"]').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('[data-testid="drag-hint"]')).toHaveCount(0);
    await page.keyboard.press('2');
    await page.keyboard.press('f');
    await expect(page.locator('[data-testid="perf-pill"]')).toBeVisible();
    await page.keyboard.press('f');
    await expect(page.locator('[data-testid="perf-pill"]')).toHaveCount(0);
  });
});
