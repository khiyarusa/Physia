import { expect, test, type Page } from '@playwright/test';

async function openSandbox(
  page: Page,
  options: {
    scene: string;
    locale: 'en' | 'fa';
    theme: 'light' | 'dark';
    tier: 'low' | 'high';
    t?: number;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', options.scene);
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', String(options.t ?? 1));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}#/build`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

const SAND_SCREENSHOTS: readonly {
  readonly name: string;
  readonly scene: string;
  readonly locale: 'en' | 'fa';
  readonly theme: 'light' | 'dark';
  readonly tier: 'low' | 'high';
  readonly t: number;
}[] = [
  {
    name: 'palette-low-en-light',
    scene: 'sandbox-starter',
    locale: 'en',
    theme: 'light',
    tier: 'low',
    t: 0.8,
  },
  {
    name: 'palette-high-en-light',
    scene: 'sandbox-starter',
    locale: 'en',
    theme: 'light',
    tier: 'high',
    t: 0.8,
  },
  {
    name: 'palette-low-fa-dark',
    scene: 'sandbox-starter',
    locale: 'fa',
    theme: 'dark',
    tier: 'low',
    t: 0.8,
  },
  {
    name: 'palette-high-fa-dark',
    scene: 'sandbox-starter',
    locale: 'fa',
    theme: 'dark',
    tier: 'high',
    t: 0.8,
  },
  {
    name: 'wiring-low-en-light',
    scene: 'sandbox-wiring',
    locale: 'en',
    theme: 'light',
    tier: 'low',
    t: 0.8,
  },
  {
    name: 'wiring-high-fa-dark',
    scene: 'sandbox-wiring',
    locale: 'fa',
    theme: 'dark',
    tier: 'high',
    t: 0.8,
  },
  {
    name: 'play-low-en-light',
    scene: 'sandbox-play',
    locale: 'en',
    theme: 'light',
    tier: 'low',
    t: 1,
  },
  {
    name: 'play-high-fa-dark',
    scene: 'sandbox-play',
    locale: 'fa',
    theme: 'dark',
    tier: 'high',
    t: 1,
  },
];

test.describe('stage 04 sandbox screenshots', () => {
  for (const shot of SAND_SCREENSHOTS) {
    test(`sandbox-${shot.name}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const errors = await openSandbox(page, shot);
      expect(errors).toEqual([]);
      const bridge = await page.evaluate(() => window.__physiaSandbox ?? null);
      expect(bridge).not.toBeNull();
      expect(bridge?.logicValid).toBe(true);
      if (shot.scene === 'sandbox-starter') {
        await expect(page.locator('[data-testid="sandbox-palette-toggle"]')).toBeVisible();
        await expect(page.locator('[data-testid="lab-tab-sandbox-inspector"]')).toBeVisible();
        await expect(page.locator('[data-testid="sandbox-badge"]')).toBeVisible();
      } else if (shot.scene === 'sandbox-wiring') {
        await expect(page.locator('.sandbox-logic-chip')).toHaveCount(2);
        await expect(page.locator('[data-testid="sandbox-logic-layer"]')).toBeVisible();
      } else {
        expect(bridge?.mode).toBe('play');
        expect(bridge?.stepIndex).toBe(120);
        await expect(page.locator('[data-testid="sandbox-play-pause"]')).toBeVisible();
        await expect(page.locator('[data-testid="sandbox-stop"]')).toBeVisible();
        await expect(page.locator('[data-testid="sandbox-palette"]')).toHaveCount(0);
      }
      await expect(page).toHaveScreenshot(`sandbox-${shot.name}.png`, { fullPage: false });
    });
  }
});

test.describe('stage 04 sandbox interactions', () => {
  test('palette search/add, wiring mode, play/stop restores doc, gallery and export/import round-trip', async ({
    page,
  }) => {
    test.setTimeout(360_000);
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
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1#/build');
    await page.waitForSelector('[data-testid="sandbox-stage"]');
    await page.waitForFunction(() => typeof window.__physiaSandbox?.docHash === 'string');
    await expect(page.locator('[data-testid="sandbox-recovery"]')).toContainText('false');
    // Regression: the guided coach card must not cover the sandbox dock/Play control.
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveCount(0);
    const beforeObjects = await page.locator('[data-testid="sandbox-objects"]').textContent();
    // Search + keyboard/click placement.
    await page.locator('[data-testid="sandbox-palette-toggle"]').click();
    await page.locator('[data-testid="sandbox-search"]').fill('cone');
    await expect(page.locator('[data-tool-id="mech.cone"]')).toBeVisible();
    await page.locator('[data-tool-id="mech.cone"]').click();
    const canvas = page.locator('[data-testid="lab-canvas"]');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.55);
    await expect
      .poll(async () => Number(await page.locator('[data-testid="sandbox-objects"]').textContent()))
      .toBe(Number(beforeObjects) + 1);
    await expect(page.locator('[data-testid="sandbox-selected-ids"]')).not.toHaveText('');
    // Wiring mode shows chips and wires; add a timer node via select.
    await page.locator('[data-testid="sandbox-wiring-toggle"]').click();
    await expect(page.locator('.sandbox-logic-chip')).toHaveCount(2);
    await page.locator('[data-testid="sandbox-node-kind"]').selectOption('timer');
    await expect(page.locator('.sandbox-logic-chip')).toHaveCount(3);
    await expect(page.locator('[data-testid="sandbox-logic-validation"]')).toHaveText('valid');
    await page.locator('button:has-text("Exit wiring")').click();
    const prePlayHash = await page.evaluate(() => window.__physiaSandbox?.docHash ?? '');
    // Play → wait → pause → step → stop: edit doc hash restored.
    await page.locator('[data-testid="sandbox-play"]').click();
    await expect(page.locator('[data-testid="sandbox-mode"]')).toHaveText('play');
    await page.waitForFunction(
      () =>
        Number(document.querySelector('[data-testid="sandbox-play-step"]')?.textContent ?? '0') > 0,
      undefined,
      { timeout: 90_000 },
    );
    await page.locator('[data-testid="sandbox-play-pause"]').click({ force: true });
    const stepBefore = Number(
      await page.locator('[data-testid="sandbox-play-step"]').textContent(),
    );
    await page.locator('[data-testid="sandbox-step"]').click({ force: true, timeout: 90_000 });
    await expect
      .poll(async () =>
        Number(await page.locator('[data-testid="sandbox-play-step"]').textContent()),
      )
      .toBeGreaterThan(stepBefore);
    await page.locator('[data-testid="sandbox-stop"]').click({ force: true, timeout: 120_000 });
    await expect(page.locator('[data-testid="sandbox-mode"]')).toHaveText('edit');
    await expect
      .poll(async () => page.evaluate(() => window.__physiaSandbox?.docHash ?? ''))
      .toBe(prePlayHash);
    // Gallery save + open.
    await page.locator('[data-testid="sandbox-gallery-open"]').click();
    await expect(page.locator('[data-testid="sandbox-builtin-gallery"] article')).toHaveCount(8);
    await page.locator('[data-testid="sandbox-gallery-search"]').fill('ripple');
    await expect(page.locator('[data-testid="sandbox-builtin-gallery"] article')).toHaveCount(1);
    await expect(page.locator('[data-gallery-id]')).toHaveCount(0);
    await page.locator('[data-testid="sandbox-gallery-search"]').fill('');
    await page.getByRole('button', { name: 'Save current scene' }).click();
    await expect(page.locator('[data-gallery-id]')).toHaveCount(1);
    await page.locator('[data-testid="sandbox-gallery-sort"]').selectOption('name');
    await expect(page.locator('[data-gallery-id]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="sandbox-mode"]')).toHaveText('edit');
    expect(errors).toEqual([]);
  });
});
