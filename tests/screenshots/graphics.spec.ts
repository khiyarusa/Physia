import { expect, test, type Page } from '@playwright/test';
import { TIER_CONFIG } from '../../src/config/quality';

type Tier = 'potato' | 'high' | 'ultra';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

const FIXTURES: readonly {
  readonly lab: string;
  readonly tier: Tier;
  readonly locale: Locale;
  readonly theme: Theme;
}[] = [
  { lab: 'mechanics', tier: 'high', locale: 'en', theme: 'light' },
  { lab: 'gravity', tier: 'high', locale: 'fa', theme: 'dark' },
  { lab: 'fluids', tier: 'high', locale: 'en', theme: 'light' },
  { lab: 'waves', tier: 'high', locale: 'fa', theme: 'dark' },
  { lab: 'electricity', tier: 'high', locale: 'en', theme: 'light' },
  { lab: 'thermo', tier: 'high', locale: 'fa', theme: 'dark' },
  { lab: 'rq', tier: 'high', locale: 'fa', theme: 'dark' },
  { lab: 'sandbox', tier: 'high', locale: 'en', theme: 'light' },
  { lab: 'mechanics', tier: 'potato', locale: 'en', theme: 'light' },
  { lab: 'gravity', tier: 'potato', locale: 'fa', theme: 'dark' },
  { lab: 'gravity', tier: 'ultra', locale: 'en', theme: 'dark' },
];

async function openShowcase(
  page: Page,
  options: {
    readonly lab: string;
    readonly tier: Tier;
    readonly locale: Locale;
    readonly theme: Theme;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', 'graphics-showcase');
  params.set('lab', options.lab);
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', '1.1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  return { errors };
}

test.describe('stage 14 graphics overhaul showcase screenshots', () => {
  for (const fixture of FIXTURES) {
    test(`graphics-showcase-${fixture.lab}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openShowcase(page, fixture);
      expect(errors).toEqual([]);
      const info = await page.evaluate(() => {
        const handle = window.__physiaLab?.handle;
        return handle
          ? {
              backend: handle.backendInfo(),
              effects: handle.activeEffects(),
              stats: handle.stats(),
            }
          : null;
      });
      expect(info).not.toBeNull();
      expect(info?.backend.backend).toBe('webgl2');
      expect(info?.backend.lab).toBe(fixture.lab);
      expect(info?.backend.overhaul).toBe(true);
      const budget = TIER_CONFIG[fixture.tier];
      expect(info!.stats.drawCalls).toBeLessThanOrEqual(budget.maxDrawCalls);
      expect(info!.stats.triangles).toBeLessThanOrEqual(budget.maxTriangles);
      if (fixture.tier === 'high') {
        expect(info?.effects).toContain('volumetrics');
        expect(info?.effects).toContain('caustics');
        expect(info?.effects).toContain('trails');
        expect(info?.effects).toContain('bloom');
        expect(info?.effects).toContain('ssao');
      }
      if (fixture.tier === 'potato') {
        expect(info?.effects).toContain('trails');
        expect(info?.effects).not.toContain('bloom');
        expect(info?.effects).not.toContain('volumetrics');
      }
      await expect(page).toHaveScreenshot(
        `graphics-showcase-${fixture.lab}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }
});

test.describe('stage 14 graphics effects interaction', () => {
  test('effect overrides toggle passes and tiers keep effects within budgets', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { errors } = await openShowcase(page, {
      lab: 'fluids',
      tier: 'high',
      locale: 'en',
      theme: 'dark',
    });
    expect(errors).toEqual([]);
    const before = await page.evaluate(() => window.__physiaLab?.handle.activeEffects() ?? []);
    expect(before).toContain('caustics');
    expect(before).toContain('volumetrics');
    await page.evaluate(() => {
      window.__physiaLab?.handle.setEffectOverrides({ caustics: false, trails: false });
      window.__physiaLab?.renderAt(1.1);
    });
    const after = await page.evaluate(() => window.__physiaLab?.handle.activeEffects() ?? []);
    expect(after).not.toContain('caustics');
    expect(after).not.toContain('trails');
    await page.evaluate(() => {
      window.__physiaLab?.handle.setVisualLab('gravity');
      window.__physiaLab?.renderAt(1.1);
    });
    const lab = await page.evaluate(() => window.__physiaLab?.handle.visualLab() ?? '');
    expect(lab).toBe('gravity');
    const noErrors = errors.filter((line) => !line.includes('favicon'));
    expect(noErrors).toEqual([]);
  });
});
