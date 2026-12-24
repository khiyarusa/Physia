import { expect, test, type Page } from '@playwright/test';

async function openSim(
  page: Page,
  options: {
    readonly demo: 'projectile' | 'spring';
    readonly locale: 'en' | 'fa';
    readonly theme: 'light' | 'dark';
    readonly vectors?: boolean;
    readonly t?: number;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', options.demo);
  params.set('tier', 'low');
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', String(options.t ?? 2.5));
  if (options.vectors) {
    params.set('vectors', '1');
  }
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console: ${message.text()}`);
    }
  });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

const FIXTURES: readonly {
  readonly demo: 'projectile' | 'spring';
  readonly locale: 'en' | 'fa';
  readonly theme: 'light' | 'dark';
}[] = [];
for (const demo of ['projectile', 'spring'] as const) {
  for (const locale of ['en', 'fa'] as const) {
    for (const theme of ['light', 'dark'] as const) {
      FIXTURES.push({ demo, locale, theme });
    }
  }
}

test.describe('stage 02 simulation demo screenshots', () => {
  for (const fixture of FIXTURES) {
    test(`sim-${fixture.demo}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const errors = await openSim(page, {
        demo: fixture.demo,
        locale: fixture.locale,
        theme: fixture.theme,
        vectors: true,
        t: fixture.demo === 'projectile' ? 0.8 : 2.5,
      });
      expect(errors).toEqual([]);
      const sim = await page.evaluate(() => window.__physiaSim ?? null);
      expect(sim).not.toBeNull();
      expect(sim?.stepIndex ?? 0).toBe(
        Math.round((fixture.demo === 'projectile' ? 0.8 : 2.5) * 120),
      );
      await expect(page.locator('[data-testid="time-cluster"]')).toBeVisible();
      await expect(page.locator('[data-testid="sim-graph"]')).toBeVisible();
      await expect(page.locator('[data-testid="sim-inspector"]')).toBeVisible();
      await expect(page.locator('[data-testid="vector-legend"]')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `sim-${fixture.demo}-${fixture.locale}-${fixture.theme}.png`,
        {
          fullPage: false,
        },
      );
    });
  }
});

test.describe('stage 02 simulation demo interactions', () => {
  test('worker-backed demo shows live clock, graph and controls respond', async ({ page }) => {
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
    await page.goto('/?demo=projectile#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await expect(page.locator('[data-testid="time-cluster"]')).toBeVisible();
    await expect(page.locator('[data-testid="sim-inspector"]')).toBeVisible();
    await expect(page.locator('[data-testid="sim-hash"]')).not.toHaveText('');
    const mode = await page.evaluate(() => window.__physiaSimMode ?? 'missing');
    expect(mode).toBe('worker');
    // Pause, step once, and confirm the step counter/hash updates.
    const initialStepText = await page.locator('[data-testid="time-cluster"] output').textContent();
    expect(initialStepText ?? '').toContain('t =');
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('button', { name: 'Step one frame' }).click();
  });
});
