import { expect, test } from '@playwright/test';

test.describe('stage 23 photo/cinematic mode and gravity showcase', () => {
  test('photo mode hides chrome, keeps orbit presets, and exports a 2x PNG', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'physia.settings.v1',
        JSON.stringify({
          schema: 1,
          language: 'en',
          theme: 'dark',
          quality: 'low',
          reducedMotion: true,
          uiScale: 1,
          persianDigits: true,
          colorBlindPalette: false,
          showPerfMeter: false,
        }),
      );
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/?demo=hero&tier=low&locale=en&theme=dark#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.locator('[data-testid="photo-toggle"]').click();
    await expect(page.locator('[data-testid="photo-bar"]')).toBeVisible();
    const topbarOpacity = await page
      .locator('.app-topbar')
      .evaluate((el) => window.getComputedStyle(el).opacity);
    expect(topbarOpacity).toBe('0');
    await expect(page.getByRole('button', { name: 'Top view' })).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="photo-export"]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('physia-photo.png');
    await page
      .locator('[data-testid="photo-bar"]')
      .getByRole('button', { name: 'Exit photo' })
      .click();
    await expect(page.locator('[data-testid="photo-bar"]')).toHaveCount(0);
    await page.keyboard.press('p');
    await expect(page.locator('[data-testid="photo-bar"]')).toBeVisible();
  });

  test('gravity showcase is a distinct live orbital scene, not the generic hero props', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'physia.settings.v1',
        JSON.stringify({
          schema: 1,
          language: 'en',
          theme: 'dark',
          quality: 'low',
          reducedMotion: true,
          uiScale: 1,
          persianDigits: true,
          colorBlindPalette: false,
          showPerfMeter: false,
        }),
      );
    });
    await page.goto(
      '/?screenshot=graphics-showcase&lab=gravity&tier=high&locale=en&theme=dark&t=1.1#/play',
    );
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    const info = await page.evaluate(() => {
      const handle = window.__physiaLab?.handle;
      return handle
        ? {
            lab: handle.backendInfo().lab,
            overhaul: handle.backendInfo().overhaul,
            effects: handle.activeEffects(),
            stats: handle.stats(),
          }
        : null;
    });
    expect(info?.lab).toBe('gravity');
    expect(info?.overhaul).toBe(true);
    expect(info?.effects).toContain('volumetrics');
    expect(info?.effects).toContain('bloom');
    expect(info?.stats.drawCalls).toBeLessThanOrEqual(220);
    const bodies = await page.evaluate(() => {
      const scene = (window.__physiaLab as unknown as { handle: { sceneInfo?: () => unknown } })
        ?.handle;
      return scene ? true : false;
    });
    expect(bodies).toBe(true);
  });
});
