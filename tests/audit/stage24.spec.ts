import { expect, test, type Page } from '@playwright/test';

async function seedLowMotion(page: Page, locale: 'en' | 'fa' = 'en') {
  await page.addInitScript((lang) => {
    localStorage.setItem(
      'physia.settings.v1',
      JSON.stringify({
        schema: 1,
        language: lang,
        theme: 'dark',
        quality: 'low',
        reducedMotion: true,
        uiScale: 1,
        persianDigits: true,
        colorBlindPalette: false,
        showPerfMeter: false,
      }),
    );
  }, locale);
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

test.describe('stage 24 physics depth panels and controls', () => {
  test('slingshot, Roche and transit presets expose their panels', async ({ page }) => {
    await seedLowMotion(page);
    await page.goto('/?debug=1&lab=gravity&preset=slingshot-assist&tier=low#/play');
    await page.waitForSelector('[data-testid="grav-stage"][data-preset="slingshot-assist"]', {
      timeout: 60_000,
    });
    const tab1 = page.locator('[data-testid="lab-tab-gravity-inspector"]');
    if (await tab1.isVisible().catch(() => false)) await tab1.click();
    await expect(page.locator('[data-testid="grav-slingshot-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="grav-slingshot-boost"]')).toBeVisible();

    await page.goto('/?debug=1&lab=gravity&preset=roche-limit&tier=low#/play');
    await page.waitForSelector('[data-testid="grav-stage"][data-preset="roche-limit"]', {
      timeout: 60_000,
    });
    const tab2 = page.locator('[data-testid="lab-tab-gravity-inspector"]');
    if (await tab2.isVisible().catch(() => false)) await tab2.click();
    await expect(page.locator('[data-testid="grav-roche-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="grav-roche-fluid"]')).not.toBeEmpty();
    await expect(page.locator('[data-testid="grav-roche-rigid"]')).not.toBeEmpty();

    await page.goto('/?debug=1&lab=gravity&preset=exoplanet-transit&tier=low#/play');
    await page.waitForSelector('[data-testid="grav-stage"][data-preset="exoplanet-transit"]', {
      timeout: 60_000,
    });
    const tab3 = page.locator('[data-testid="lab-tab-gravity-inspector"]');
    if (await tab3.isVisible().catch(() => false)) await tab3.click();
    await expect(page.locator('[data-testid="grav-transit-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="grav-transit-graph"]')).toBeVisible();
    await expect(page.locator('[data-testid="grav-transit-depth"]')).toContainText('1.56');
    await expect(page.locator('[data-testid="grav-transit-flux"]')).not.toBeEmpty();
  });

  test('fluid model controls tune viscosity model, viscosity/surface tension live', async ({
    page,
  }) => {
    await seedLowMotion(page);
    await page.goto('/?debug=1&lab=fluids&preset=vortex-dye&tier=low#/play');
    await page.waitForSelector('[data-testid="fluid-preset-name"]', { timeout: 60_000 });
    const tab = page.locator('[data-testid="lab-tab-fluids-inspector"]');
    if (await tab.isVisible().catch(() => false)) await tab.click();
    await expect(page.locator('[data-testid="fluid-model-controls"]')).toBeVisible();
    await expect(page.locator('[data-testid="fluid-alpha"]')).toBeVisible();
    await page.locator('[data-testid="fluid-viscosity-model"]').selectOption('morris');
    await expect(page.locator('[data-testid="fluid-viscosity"]')).toBeVisible();
    await page.locator('[data-testid="fluid-surface-tension"]').fill('0.04');
    await page.locator('[data-testid="fluid-viscosity-model"]').selectOption('artificial');
    await expect(page.locator('[data-testid="fluid-alpha"]')).toBeVisible();
  });

  test('new mechanic experiments show prediction and what-to-notice in fa and en', async ({
    page,
  }) => {
    for (const locale of ['en', 'fa'] as const) {
      await seedLowMotion(page, locale);
      await page.goto(
        `/?screenshot=mechanics-exp-atwood-machine&tier=low&locale=${locale}&theme=dark&t=0.6#/play`,
      );
      await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
      await expect(page.locator('[data-testid="mech-experiment-card"]')).toBeVisible();
      await expect(page.locator('[data-testid="mech-prediction"]')).toBeVisible();
      await expect(page.locator('[data-testid="mech-what-to-notice"]')).toBeVisible();
    }
  });
});
