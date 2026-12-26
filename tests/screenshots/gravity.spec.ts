import { openPanel } from './panel-utils';
import { expect, test, type Page } from '@playwright/test';

type Tier = 'low' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

async function openGravityScreenshot(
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
  params.set('lab', 'gravity');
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
  readonly t: number;
  readonly bodies: number;
}[] = [
  { scene: 'gravity-editor', file: 'editor', preset: 'editor', t: 140, bodies: 2 },
  { scene: 'gravity-solar', file: 'solar', preset: 'full-solar', t: 220, bodies: 9 },
  { scene: 'gravity-galaxy', file: 'galaxy', preset: 'galaxy-collision', t: 2, bodies: 10_000 },
];

const FIXTURES: readonly { readonly tier: Tier; readonly locale: Locale; readonly theme: Theme }[] =
  [
    { tier: 'low', locale: 'en', theme: 'light' },
    { tier: 'high', locale: 'en', theme: 'light' },
    { tier: 'low', locale: 'fa', theme: 'dark' },
    { tier: 'high', locale: 'fa', theme: 'dark' },
  ];

test.describe('stage 05 gravity screenshots', () => {
  for (const scene of SCENES) {
    for (const fixture of FIXTURES) {
      test(`grav-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
        page,
      }) => {
        test.setTimeout(180_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const errors = await openGravityScreenshot(page, {
          scene: scene.scene,
          tier: fixture.tier,
          locale: fixture.locale,
          theme: fixture.theme,
          t: scene.t,
        });
        expect(errors).toEqual([]);
        const bridge = await page.evaluate(() => {
          const b = window.__physiaGravity;
          return b
            ? {
                preset: b.preset,
                bodies: b.bodies,
                stepIndex: b.stepIndex,
                method: b.method,
                hash: b.hash,
              }
            : null;
        });
        expect(bridge?.preset).toBe(scene.preset);
        expect(bridge?.bodies).toBe(scene.bodies);
        expect(bridge?.stepIndex).toBe(scene.t);
        await openPanel(page, 'gravity', 'left');
        await openPanel(page, 'gravity', 'inspector');
        await expect(page.locator('[data-testid="grav-badge"]')).toBeVisible();
        await expect(page.locator('[data-testid="grav-scale-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="grav-time-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="grav-method-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="grav-softening-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="grav-inspector"]')).toBeVisible();
        await expect(page.locator('[data-testid="grav-loading"]')).toHaveCount(0);
        if (scene.scene === 'gravity-editor') {
          await expect(page.locator('[data-testid="grav-prediction-line"]')).toBeVisible();
          await expect(page.locator('[data-testid="grav-kepler-section"]')).toBeVisible();
          await expect(page.locator('[data-testid="grav-model-tags"]')).toContainText(
            /visual model|مدل دیداری/,
          );
        } else if (scene.scene === 'gravity-solar') {
          await expect(page.locator('[data-testid="grav-grid"]')).toBeVisible();
          await expect(page.locator('[data-testid="grav-bodies"]')).toBeVisible();
          await expect(page.locator('[data-testid="grav-kepler-section"]')).toBeVisible();
        } else {
          await expect(page.locator('[data-testid="grav-galaxy-canvas"]')).toBeVisible();
          await expect(page.locator('[data-testid="grav-galaxy-note"]')).toContainText(
            /10,000|۱۰٬۰۰۰|۱۰,۰۰۰/,
          );
          await expect(page.locator('[data-testid="grav-scale-chip"]')).toContainText(/kpc/);
        }
        await expect(page).toHaveScreenshot(
          `grav-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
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
    window.localStorage.removeItem('physia.gravity.guided.v1');
  });
}

test.describe('stage 05 gravity interactions', () => {
  test('guided first orbit: place, make circular, play, read Kepler numbers and verify Kepler III', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=gravity#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(() => window.__physiaGravity?.ready === true, undefined, {
      timeout: 30_000,
    });
    await openPanel(page, 'gravity', 'left');
    await openPanel(page, 'gravity', 'inspector');
    await expect(page.locator('[data-testid="grav-guided-card"]')).toBeVisible();
    await expect(page.locator('[data-testid="grav-guided-title"]')).toContainText('Place a planet');
    await page.locator('[data-testid="grav-guided-action"]').click();
    await expect.poll(async () => page.evaluate(() => window.__physiaGravity?.bodies)).toBe(2);
    await expect(page.locator('[data-testid="grav-guided-title"]')).toContainText(
      'sideways velocity',
    );
    await page.locator('[data-testid="grav-make-circular"]').click();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.kepler?.e ?? 1), {
        timeout: 30_000,
      })
      .toBeLessThan(0.01);
    await expect(page.locator('[data-testid="grav-guided-title"]')).toContainText('Press Play');
    await page.locator('[data-testid="grav-guided-action"]').click();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.stepIndex ?? 0), {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    await expect(page.locator('[data-testid="grav-guided-title"]')).toContainText('orbit numbers');
    await page.locator('[data-testid="grav-guided-action"]').click();
    await expect(page.locator('[data-testid="grav-guided-title"]')).toContainText('Kepler');
    await page.locator('[data-testid="grav-guided-action"]').click();
    await expect(page.locator('[data-testid="grav-guided-complete"]')).toBeVisible({
      timeout: 20_000,
    });
    const kepler = await page.evaluate(() => window.__physiaGravity?.kepler ?? null);
    expect(kepler?.bound).toBe(true);
    expect(kepler?.period ?? 0).toBeGreaterThan(10_000_000);
    await expect(page.locator('[data-testid="grav-kep-a"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('preset dialog opens real files, Earth–Moon runs and Hohmann readouts match §6.9', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=gravity#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(() => window.__physiaGravity?.ready === true, undefined, {
      timeout: 30_000,
    });
    await openPanel(page, 'gravity', 'inspector');
    await openPanel(page, 'gravity', 'tools');
    await page.locator('[data-testid="grav-presets-dock"]').click();
    await expect(page.locator('[data-testid="grav-preset-dialog"]')).toBeVisible();
    await expect(page.locator('[data-testid="grav-preset-dialog"] [data-preset-id]')).toHaveCount(
      10,
    );
    await page.locator('[data-testid="grav-preset-earth-moon"]').click();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.preset), { timeout: 30_000 })
      .toBe('earth-moon');
    await expect.poll(async () => page.evaluate(() => window.__physiaGravity?.bodies)).toBe(3);
    const before = await page.evaluate(() => window.__physiaGravity?.simTime ?? 0);
    await page.locator('[data-testid="grav-play-pause"]').click();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.simTime ?? 0), {
        timeout: 30_000,
      })
      .toBeGreaterThan(before + 1000);
    await page.locator('[data-testid="grav-play-pause"]').click();
    await expect(page.locator('[data-testid="grav-scale-chip"]')).toContainText('100,000 km');
    await page.locator('[data-testid="grav-presets-dock"]').click();
    await page.locator('[data-testid="grav-preset-hohmann-leo-geo"]').click();
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.preset), { timeout: 30_000 })
      .toBe('hohmann-leo-geo');
    await expect(page.locator('[data-testid="grav-hohmann-dv1"]')).toContainText('2.4 km/s');
    await expect(page.locator('[data-testid="grav-hohmann-dv2"]')).toContainText('1.46 km/s');
    await expect(page.locator('[data-testid="grav-hohmann-transfer"]')).toContainText('5.3 h');
    await page.locator('[data-testid="grav-hohmann-burn1"]').click();
    await expect(page.locator('[data-testid="grav-hohmann-applied"]')).toContainText('2.4 km/s');
    await page.locator('[data-testid="grav-hohmann-burn2"]').click();
    await expect(page.locator('[data-testid="grav-hohmann-message"]')).toContainText(
      'Wait until the satellite is near GEO radius',
    );
    expect(errors).toEqual([]);
  });

  test('keyboard-only orbit creation via numeric velocity entry yields a bound circular-ish orbit', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=gravity&preset=guided#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(() => window.__physiaGravity?.ready === true, undefined, {
      timeout: 30_000,
    });
    // Keyboard activation of Place body, then Enter on the canvas places at the focal point
    await openPanel(page, 'gravity', 'tools');
    await openPanel(page, 'gravity', 'inspector');
    const placeBtn = page.locator('[data-testid="grav-tool-place"]');
    await placeBtn.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => page.evaluate(() => window.__physiaGravity?.tool)).toBe('place');
    await page.locator('[data-testid="grav-stage"]').focus();
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.bodies), { timeout: 30_000 })
      .toBe(2);
    // Numeric velocity entry (circular speed at the placed radius)
    const vx = page.locator('[data-testid="grav-field-vx"]');
    const vy = page.locator('[data-testid="grav-field-vy"]');
    const vz = page.locator('[data-testid="grav-field-vz"]');
    await vx.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('0');
    await vy.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('0');
    await vz.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('24550');
    await page.keyboard.press('Enter');
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.kepler?.e ?? 1), {
        timeout: 30_000,
      })
      .toBeLessThan(0.05);
    const kepler = await page.evaluate(() => window.__physiaGravity?.kepler ?? null);
    expect(kepler?.bound).toBe(true);
    await expect(page.locator('[data-testid="grav-kep-period"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('drag velocity prediction matches the flown path for one two-body period', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=gravity&preset=editor#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForFunction(
      () =>
        window.__physiaGravity?.ready === true &&
        (window.__physiaGravity?.predictionPoints ?? 0) > 10,
      undefined,
      { timeout: 30_000 },
    );
    const point = await page.evaluate(
      () => window.__physiaGravity?.project('editor-planet') ?? null,
    );
    expect(point).not.toBeNull();
    if (!point) return;
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 35, point.y + 20, { steps: 6 });
    await page.waitForTimeout(200);
    await expect
      .poll(async () => page.evaluate(() => window.__physiaGravity?.predictionPoints ?? 0))
      .toBeGreaterThan(10);
    await page.mouse.up();
    await page.waitForTimeout(500);
    const prediction = await page.evaluate(
      () =>
        (window as unknown as { __physiaGravityPrediction?: number[][] })
          .__physiaGravityPrediction ?? [],
    );
    expect(prediction.length).toBeGreaterThan(40);
    const before = await page.evaluate(() => window.__physiaGravity?.simTime ?? 0);
    const kepler = await page.evaluate(() => window.__physiaGravity?.kepler ?? null);
    expect(kepler?.bound).toBe(true);
    await page.locator('[data-testid="grav-speed"]').selectOption('10000000');
    await page.locator('[data-testid="grav-play-pause"]').click();
    const flown: number[][] = [];
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const sample = await page.evaluate(() => ({
        pos: window.__physiaGravity?.bodyPosition('editor-planet') ?? null,
        t: window.__physiaGravity?.simTime ?? 0,
      }));
      if (sample.pos) flown.push([...sample.pos]);
      if (sample.t > before + (kepler?.period ?? 0) * 1.05) break;
      await page.waitForTimeout(120);
    }
    await page.locator('[data-testid="grav-play-pause"]').click();
    expect(flown.length).toBeGreaterThan(4);
    let maxMin = 0;
    for (const p of flown) {
      let best = Infinity;
      for (const q of prediction) {
        const d = Math.hypot(
          (p[0] ?? 0) - (q[0] ?? 0),
          (p[1] ?? 0) - (q[1] ?? 0),
          (p[2] ?? 0) - (q[2] ?? 0),
        );
        if (d < best) best = d;
      }
      if (best > maxMin) maxMin = best;
    }
    const tolerance = 0.06 * (kepler?.a ?? 1);
    expect(maxMin).toBeLessThan(tolerance);
    expect(errors).toEqual([]);
  });
});
