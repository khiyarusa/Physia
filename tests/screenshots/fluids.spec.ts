import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

async function openFluidScreenshot(
  page: Page,
  options: {
    readonly scene: string;
    readonly tier: Tier;
    readonly locale: Locale;
    readonly theme: Theme;
    readonly t: number;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', options.scene);
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', String(options.t));
  params.set('lab', 'fluids');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return errors;
}

const SCENES: readonly {
  readonly scene: string;
  readonly file: string;
  readonly preset: string;
  readonly mode: string;
  readonly t: number;
}[] = [
  { scene: 'fluid-tank', file: 'tank', preset: 'float-or-sink', mode: 'sph', t: 120 },
  { scene: 'fluid-pool', file: 'pool', preset: 'wave-pool', mode: 'heightfield', t: 180 },
  { scene: 'fluid-venturi', file: 'venturi', preset: 'bernoulli-venturi', mode: 'venturi', t: 100 },
];

const FIXTURES: readonly { readonly tier: Tier; readonly locale: Locale; readonly theme: Theme }[] =
  [
    { tier: 'low', locale: 'en', theme: 'light' },
    { tier: 'high', locale: 'en', theme: 'light' },
    { tier: 'low', locale: 'fa', theme: 'dark' },
    { tier: 'high', locale: 'fa', theme: 'dark' },
  ];

test.describe('stage 06 fluids screenshots', () => {
  for (const scene of SCENES) {
    for (const fixture of FIXTURES) {
      test(`fluid-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
        page,
      }) => {
        test.setTimeout(180_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const errors = await openFluidScreenshot(page, {
          scene: scene.scene,
          tier: fixture.tier,
          locale: fixture.locale,
          theme: fixture.theme,
          t: scene.t,
        });
        expect(errors).toEqual([]);
        await openPanel(page, 'fluids', 'left');
        await openPanel(page, 'fluids', 'inspector');
        await openPanel(page, 'fluids', 'tools');
        const bridge = await page.evaluate(() => {
          const b = (
            window as unknown as {
              __physiaFluid?: { preset: string; mode: string; stepIndex: number; fluid: number };
            }
          ).__physiaFluid;
          return b
            ? { preset: b.preset, mode: b.mode, stepIndex: b.stepIndex, fluid: b.fluid }
            : null;
        });
        expect(bridge?.preset).toBe(scene.preset);
        expect(bridge?.mode).toBe(scene.mode);
        expect(bridge?.stepIndex).toBeGreaterThan(0);
        await expect(page.locator('[data-testid="fluid-badge"]')).toBeVisible();
        await expect(page.locator('[data-testid="fluid-mode-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="fluid-view-bar"]')).toBeVisible();
        await expect(page.locator('[data-testid="fluid-experiment-card"]')).toBeVisible();
        await expect(page.locator('[data-testid="fluid-inspector"]')).toBeVisible();
        await expect(page.locator('[data-testid="fluid-loading"]')).toHaveCount(0);
        if (scene.mode === 'sph') {
          await expect(page.locator('[data-testid="fluid-particle-chip"]')).toBeVisible();
          await expect(page.locator('[data-testid="fluid-panel-float"]')).toBeVisible();
        } else if (scene.mode === 'heightfield') {
          await expect(page.locator('[data-testid="fluid-panel-wave"]')).toBeVisible();
          await expect(page.locator('[data-testid="fluid-wave-theory"]')).toContainText(
            /2[.,٫]21|۲[.,٫]۲۱/,
          );
          await expect(page.locator('[data-testid="fluid-wave-measured"]')).not.toContainText('—');
        } else {
          await expect(page.locator('[data-testid="fluid-venturi-measured"]')).toContainText('Pa');
          await expect(page.locator('[data-testid="fluid-venturi-analytic"]')).toContainText(
            '1500',
          );
        }
        await expect(page).toHaveScreenshot(
          `fluid-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
          {
            fullPage: false,
          },
        );
      });
    }
  }
});

async function seedEnglishSettings(page: Page) {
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
}

test.describe('stage 06 fluids interactions', () => {
  test('guided first pour: pour, predict wood and steel, drop both and verify Archimedes', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=fluids#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(
      () =>
        (window as unknown as { __physiaFluid?: { ready: boolean } }).__physiaFluid?.ready === true,
      undefined,
      { timeout: 30_000 },
    );
    await openPanel(page, 'fluids', 'left');
    await expect(page.locator('[data-testid="fluid-guided-title"]')).toContainText('Pour water');
    await page.locator('[data-testid="fluid-guided-action"]').click();
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaFluid?: { levelM: number } }).__physiaFluid?.levelM ??
              0,
          ),
        { timeout: 90_000 },
      )
      .toBeGreaterThanOrEqual(0.32);
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaFluid?: { guidedStep: number } }).__physiaFluid
                ?.guidedStep ?? 0,
          ),
        { timeout: 30_000 },
      )
      .toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-testid="fluid-guided-title"]')).toContainText('wood 600');
    await page.locator('[data-testid="fluid-guided-predict-float"]').click();
    await expect(page.locator('[data-testid="fluid-guided-title"]')).toContainText(
      'Drop the wood block',
    );
    await page.locator('[data-testid="fluid-guided-action"]').click();
    await expect(page.locator('[data-testid="fluid-guided-title"]')).toContainText('steel 7800');
    await page.locator('[data-testid="fluid-guided-predict-steel-sink"]').click();
    await expect(page.locator('[data-testid="fluid-guided-title"]')).toContainText(
      'Drop the steel ball',
    );
    await page.locator('[data-testid="fluid-guided-action"]').click();
    await expect(page.locator('[data-testid="fluid-guided-complete"]')).toBeVisible({
      timeout: 120_000,
    });
    await expect(page.locator('[data-testid="fluid-guided-verified"]')).toContainText(
      'Archimedes verified',
    );
    const state = await page.evaluate(
      () =>
        (window as unknown as { __physiaFluid?: { guidedStep: number; bodyCount: number } })
          .__physiaFluid,
    );
    expect(state?.guidedStep).toBe(5);
    expect(state?.bodyCount).toBe(2);
    expect(errors).toEqual([]);
  });

  test('float-or-sink prediction flow: density readout, correct/wrong feedback, drop body', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=fluids&preset=float-or-sink#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(
      () =>
        (window as unknown as { __physiaFluid?: { preset: string } }).__physiaFluid?.preset ===
        'float-or-sink',
      undefined,
      { timeout: 30_000 },
    );
    await openPanel(page, 'fluids', 'left');
    await page.locator('[data-testid="fluid-material-wood"]').click();
    await expect(page.locator('[data-testid="fluid-density-readout"]')).toContainText('0.6');
    await expect(page.locator('[data-testid="fluid-density-readout"]')).toContainText('60%');
    await page.locator('[data-testid="fluid-predict-float"]').click();
    await expect(page.locator('[data-testid="fluid-predict-result"]')).toContainText('Correct');
    await page.locator('[data-testid="fluid-material-steel"]').click();
    await expect(page.locator('[data-testid="fluid-density-readout"]')).toContainText('7.8');
    await page.locator('[data-testid="fluid-predict-float"]').click();
    await expect(page.locator('[data-testid="fluid-predict-result"]')).toContainText('Not yet');
    await page.locator('[data-testid="fluid-predict-sink"]').click();
    await expect(page.locator('[data-testid="fluid-predict-result"]')).toContainText('Correct');
    await page.locator('[data-testid="fluid-drop-selected"]').click();
    await expect
      .poll(async () => page.locator('[data-testid^="fluid-body-row-"]').count(), {
        timeout: 30_000,
      })
      .toBeGreaterThan(4);
    await expect(page.locator('[data-testid="fluid-bodies-table"]')).toContainText('steel');
    expect(errors).toEqual([]);
  });

  test('keyboard-only experiment 1: prediction, play/pause and probe sliders via keyboard', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=fluids&preset=float-or-sink#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(
      () =>
        (window as unknown as { __physiaFluid?: { preset: string } }).__physiaFluid?.preset ===
        'float-or-sink',
      undefined,
      { timeout: 30_000 },
    );
    await openPanel(page, 'fluids', 'left');
    await openPanel(page, 'fluids', 'inspector');
    const wood = page.locator('[data-testid="fluid-material-wood"]');
    await wood.focus();
    await page.keyboard.press('Enter');
    await expect(wood).toHaveAttribute('aria-pressed', 'true');
    const predict = page.locator('[data-testid="fluid-predict-float"]');
    await predict.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="fluid-predict-result"]')).toContainText('Correct');
    const play = page.locator('[data-testid="fluid-play-pause"]');
    await play.focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaFluid?: { stepIndex: number } }).__physiaFluid
                ?.stepIndex ?? 0,
          ),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0);
    await page.keyboard.press('Enter');
    const before = await page.locator('[data-testid="fluid-probe-x"]').inputValue();
    const slider = page.locator('[data-testid="fluid-probe-x"]');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const after = await slider.inputValue();
    expect(after).not.toBe(before);
    await expect(page.locator('[data-testid="fluid-probe-pressure"]')).toContainText('Pa');
    expect(errors).toEqual([]);
  });
});
