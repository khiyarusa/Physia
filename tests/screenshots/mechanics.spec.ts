import { expect, test, type Page } from '@playwright/test';
import { EXPERIMENTS } from '../../src/labs/mechanics/experiments';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'high';

async function openMechanics(
  page: Page,
  options: {
    readonly scene: string;
    readonly route: 'play' | 'learn';
    readonly tier: Tier;
    readonly locale: 'en' | 'fa';
    readonly theme: 'light' | 'dark';
    readonly t: number;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', options.scene);
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', String(options.t));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}#/${options.route}`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

const STARTER_FIXTURES: readonly {
  readonly tier: Tier;
  readonly locale: 'en' | 'fa';
  readonly theme: 'light' | 'dark';
}[] = [
  { tier: 'low', locale: 'en', theme: 'light' },
  { tier: 'high', locale: 'en', theme: 'light' },
  { tier: 'low', locale: 'fa', theme: 'dark' },
  { tier: 'high', locale: 'fa', theme: 'dark' },
];

const EXP_START_TIMES: Readonly<Record<string, number>> = {
  'projectile-range': 0.8,
  'bounce-restitution': 0.5,
  'incline-slip': 0.8,
  'elastic-collision': 0.7,
  'inelastic-collision': 0.7,
  'pendulum-period': 0.8,
  'spring-oscillator': 0.5,
  'torque-balance': 0.4,
  'center-of-mass': 0.6,
  'friction-stop': 0.4,
};

test.describe('stage 03 mechanics screenshots', () => {
  for (const fixture of STARTER_FIXTURES) {
    test(`mech-starter-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const errors = await openMechanics(page, {
        scene: 'mechanics-starter',
        route: 'play',
        tier: fixture.tier,
        locale: fixture.locale,
        theme: fixture.theme,
        t: 0.8,
      });
      expect(errors).toEqual([]);
      const bridge = await page.evaluate(() => window.__physiaMechanics ?? null);
      expect(bridge?.solver).toBe('rapier');
      expect(bridge?.stepIndex).toBe(Math.round(0.8 * 120));
      await expect(page.locator('[data-testid="mech-badge"]')).toBeVisible();
      await expect(page.locator('[data-testid="time-cluster"]')).toBeVisible();
      await expect(page.locator('[data-testid="lab-tab-mechanics-inspector"]')).toBeVisible();
      await expect(page.locator('[data-testid="mech-energy"]')).toBeVisible();
      await expect(page.locator('[data-testid="lab-tab-mechanics-tools"]')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `mech-starter-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }

  for (const experiment of EXPERIMENTS) {
    test(`mech-exp-${experiment.id}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const time = EXP_START_TIMES[experiment.id] ?? 0.6;
      const errors = await openMechanics(page, {
        scene: `mechanics-exp-${experiment.id}`,
        route: 'play',
        tier: 'low',
        locale: 'en',
        theme: 'light',
        t: time,
      });
      expect(errors).toEqual([]);
      const bridge = await page.evaluate(() => window.__physiaMechanics ?? null);
      expect(bridge?.experimentId).toBe(experiment.id);
      expect(bridge?.stepIndex).toBe(Math.round(time * 120));
      await expect(page.locator('[data-testid="mech-experiment-card"]')).toBeVisible();
      await expect(page.locator('[data-testid="mech-checks"]')).toBeVisible();
      await expect(page.locator('[data-testid="lab-tab-mechanics-inspector"]')).toBeVisible();
      await expect(page.locator('[data-testid="mech-energy"]')).toBeVisible();
      await expect(page).toHaveScreenshot(`mech-exp-${experiment.id}.png`, { fullPage: false });
    });
  }

  for (const fixture of [
    { tier: 'low' as const, locale: 'en' as const, theme: 'light' as const },
    { tier: 'high' as const, locale: 'fa' as const, theme: 'dark' as const },
  ]) {
    test(`mech-fbd-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const errors = await openMechanics(page, {
        scene: 'mechanics-fbd',
        route: 'play',
        tier: fixture.tier,
        locale: fixture.locale,
        theme: fixture.theme,
        t: 1.0,
      });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="mech-legend"]')).toBeVisible();
      await openPanel(page, 'mechanics', 'inspector');
      await expect(page.locator('[data-testid="mech-fbd-toggle"]')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.locator('[data-testid="mech-fbd-note"]')).toBeVisible();
      await expect(page.locator('[data-testid="mech-components"]')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `mech-fbd-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }

  for (const fixture of [
    { tier: 'low' as const, locale: 'en' as const, theme: 'light' as const },
    { tier: 'high' as const, locale: 'fa' as const, theme: 'dark' as const },
  ]) {
    test(`learn-paths-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const params = new URLSearchParams();
      params.set('screenshot', 'learn-paths');
      params.set('tier', fixture.tier);
      params.set('locale', fixture.locale);
      params.set('theme', fixture.theme);
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`console: ${message.text()}`);
      });
      await page.goto(`/?${params.toString()}#/learn`);
      await page.waitForSelector('[data-testid="learn-stage"]', { timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="learn-paths"]')).toBeVisible();
      await expect(page.locator('[data-testid="learn-path-school"]')).toBeVisible();
      await expect(page.locator('[data-testid="learn-path-university"]')).toBeVisible();
      await expect(page.locator('[data-testid="learn-path-curious"]')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `learn-paths-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }
});

test.describe('stage 03 mechanics interactions', () => {
  test('beginner scenario: open Play, grab and throw a ball, open experiment 1 and complete step 1', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const started = Date.now();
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
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto('/?debug=1#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(
      () =>
        typeof window.__physiaMechanics?.project === 'function' &&
        window.__physiaMechanics.solver === 'rapier',
      undefined,
      { timeout: 60_000 },
    );
    // Slow motion keeps the ball near its queried screen position on SwiftShader CI runners.
    await page.locator('[data-testid="mech-speed"]').selectOption('0.1');
    await page.waitForTimeout(400);
    const point = await page.evaluate(
      () => window.__physiaMechanics?.project?.('starter-ball-0') ?? null,
    );
    expect(point).not.toBeNull();
    if (!point) return;
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.move(point.x + 70, point.y - 35, { steps: 8 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaMechanics?.selectedId ?? null), {
        timeout: 30_000,
      })
      .toBe('starter-ball-0');

    await page.locator('[data-testid="mech-open-experiments"]').click();
    await expect(page.locator('[data-testid="mech-overview"]')).toBeVisible();
    await page.locator('[data-experiment-id="projectile-range"]').click();
    await expect(page.locator('[data-testid="mech-experiment-card"]')).toBeVisible();
    await expect(page.locator('[data-testid="mech-current-step"]')).toContainText('Press play');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('[data-testid="mech-current-step"]')).toContainText('Set the angle');
    expect(Date.now() - started).toBeLessThan(300_000);
    expect(errors).toEqual([]);
  });

  test('worker-backed simulation advances, pause holds, step advances and missions dialog opens', async ({
    page,
  }) => {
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
            reducedMotion: true,
            uiScale: 1,
            persianDigits: true,
            colorBlindPalette: false,
            showPerfMeter: false,
          }),
        );
      }
    });
    await page.goto('/?debug=1#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(() => (window.__physiaMechanics?.stepIndex ?? 0) > 0, undefined, {
      timeout: 90_000,
    });
    await page.locator('[data-testid="mech-play-pause"]').click();
    await expect(page.locator('[data-testid="mech-play-pause"]')).toHaveAttribute(
      'aria-label',
      'Play',
    );
    await page.waitForTimeout(500);
    const pausedStep = await page.evaluate(() => window.__physiaMechanics?.stepIndex ?? 0);
    await page.waitForTimeout(800);
    const pausedStepLater = await page.evaluate(() => window.__physiaMechanics?.stepIndex ?? 0);
    expect(pausedStepLater).toBeLessThanOrEqual(pausedStep + 1);
    await page.locator('[data-testid="mech-step"]').click();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaMechanics?.stepIndex ?? 0))
      .toBeGreaterThan(pausedStepLater);
    await page.locator('[data-testid="mech-mission-button"]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('[data-mission-id="projectile-range"]')).toBeVisible();
    await expect(page.locator('[data-mission-id="sandbox-tower"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
