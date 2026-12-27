import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function openSandbox(page: Page) {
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
  await page.goto('/?debug=1#/build');
  await page.waitForSelector('[data-testid="sandbox-stage"]');
  await page.waitForFunction(() => typeof window.__physiaSandbox?.docHash === 'string');
  await page.locator('[data-testid="sandbox-more-tools"]').click();
  return errors;
}

test.describe('stage 17 robustness flows in the sandbox', () => {
  test('corrupt scene upload is refused with a human message and leaves the current scene intact', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors = await openSandbox(page);
    const before = await page.evaluate(() => window.__physiaSandbox?.docHash ?? '');
    const input = page.locator('input[type="file"]');
    await input.setInputFiles({
      name: 'broken.physia.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schemaVersion": 3, "name": "Broken", '),
    });
    await expect(page.locator('.toast').last()).toContainText('Could not open scene');
    await expect(page.locator('.toast').last()).toContainText('damaged');
    expect(await page.evaluate(() => window.__physiaSandbox?.docHash ?? '')).toBe(before);
    expect(errors).toEqual([]);
  });

  test('a valid scene from a newer Physia loads with an honest warning', async ({ page }) => {
    test.setTimeout(180_000);
    const errors = await openSandbox(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save file' }).click();
    const download = await downloadPromise;
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const doc = JSON.parse(fs.readFileSync(filePath!, 'utf8')) as Record<string, unknown>;
    doc.schemaVersion = 9;
    doc.name = 'Future scene';
    const input = page.locator('input[type="file"]');
    await input.setInputFiles({
      name: 'future.physia.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(doc)),
    });
    await expect(page.locator('.toast').filter({ hasText: 'newer Physia' })).toBeVisible();
    expect(errors).toEqual([]);
  });
  test('rapid lab switching and resize storm leaves labs alive without errors', async ({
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
            persianDigits: false,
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
    const labs: readonly [string, string][] = [
      ['mechanics', 'mech-stage'],
      ['gravity', 'grav-stage'],
      ['fluids', 'fluid-stage'],
      ['waves', 'wave-stage'],
      ['electricity', 'elec-stage'],
      ['thermo', 'thermo-stage'],
      ['rq', 'rq-stage'],
    ];
    for (const [lab, stage] of labs) {
      await page.goto(`/?debug=1&lab=${lab}#/play`);
      await page.waitForSelector(`[data-testid="${stage}"]`, { timeout: 60_000 });
      await page.setViewportSize({ width: 1024, height: 640 });
      await page.waitForTimeout(80);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.waitForTimeout(80);
    }
    await expect(page.locator('[data-testid="rq-stage"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
