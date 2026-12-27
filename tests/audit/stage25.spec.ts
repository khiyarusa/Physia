import { expect, test, type Locator, type Page } from '@playwright/test';

async function seed(page: Page, locale: 'en' | 'fa' = 'en') {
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

async function setRange(locator: Locator, value: string) {
  await locator.evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

test.describe('stage 25 model cards, formula reference and advanced parameters', () => {
  test('waves model card: one-click structured card fa/en, formula variable focuses its control', async ({
    page,
  }) => {
    await seed(page, 'en');
    await page.goto('/?debug=1&lab=waves&preset=lens-bench&tier=low#/play');
    await page.waitForSelector('[data-testid="wave-preset-name"]', { timeout: 60_000 });
    const left = page.locator('[data-testid="lab-tab-waves-left"]');
    if (await left.isVisible().catch(() => false)) await left.click();
    const card = page.locator('[data-testid="model-card"]').first();
    await expect(card).toBeVisible();
    await card.locator('summary').first().click();
    await expect(card.locator('[data-testid="model-card-model"]')).toBeVisible();
    await expect(card.locator('[data-testid="model-card-limits"]')).toBeVisible();
    await expect(card.locator('[data-testid="model-card-validation"]')).toBeVisible();
    await expect(card.locator('[data-testid="model-card-formula"]')).toContainText('1/f');
    await card.locator('[data-testid="model-card-var-f"]').click();
    await expect(page.locator('[data-testid="wave-lens-f"]')).toBeFocused();

    await seed(page, 'fa');
    await page.goto('/?debug=1&lab=waves&preset=lens-bench&tier=low#/play');
    await page.waitForSelector('[data-testid="wave-preset-name"]', { timeout: 60_000 });
    const leftFa = page.locator('[data-testid="lab-tab-waves-left"]');
    if (await leftFa.isVisible().catch(() => false)) await leftFa.click();
    const cardFa = page.locator('[data-testid="model-card"]').first();
    await expect(cardFa.locator('summary').first()).toContainText('کارت مدل');
  });

  test('electricity and thermo model cards are present, and van der Waals toggle is advanced-only', async ({
    page,
  }) => {
    await seed(page, 'en');
    await page.goto('/?debug=1&lab=electricity&preset=first-light&tier=low#/play');
    await page.waitForSelector('[data-testid="elec-preset-name"]', { timeout: 60_000 });
    const elecLeft = page.locator('[data-testid="lab-tab-electricity-left"]');
    if (await elecLeft.isVisible().catch(() => false)) await elecLeft.click();
    const elecCard = page.locator('[data-testid="model-card"]').first();
    await expect(elecCard).toBeVisible();
    await elecCard.locator('summary').first().click();
    await expect(elecCard.locator('[data-testid="model-card-model"]')).toBeVisible();
    await expect(elecCard.locator('[data-testid="model-card-reference"]')).toHaveCount(0);
    await expect(elecCard).toContainText('docs/deep/12');

    await page.goto('/?debug=1&lab=thermo&preset=squeeze-boyle&tier=low#/play');
    await page.waitForSelector('[data-testid="thermo-preset-name"]', { timeout: 60_000 });
    const thermoLeft = page.locator('[data-testid="lab-tab-thermo-left"]');
    if (await thermoLeft.isVisible().catch(() => false)) await thermoLeft.click();
    const thermoCard = page.locator('[data-testid="model-card"]').first();
    await expect(thermoCard).toBeVisible();
    await thermoCard.locator('summary').first().click();
    await expect(thermoCard.locator('[data-testid="model-card-validation"]')).toBeVisible();

    // van der Waals toggle hidden until Advanced is enabled
    await expect(page.locator('[data-testid="thermo-vdw-toggle"]')).toHaveCount(0);
    const tools = page.locator('[data-testid="lab-tab-thermo-tools"]');
    if (await tools.isVisible().catch(() => false)) await tools.click();
    await page.locator('[data-testid="thermo-advanced-toggle"]').click();
    await page.locator('[data-testid="thermo-vdw-toggle"]').check();
    await expect(page.locator('[data-testid="thermo-vdw-note"]')).toBeVisible();
    const pressure = page.locator('[data-testid="thermo-vdw-pressure"]');
    if (await pressure.isVisible().catch(() => false)) {
      await expect(pressure).not.toBeEmpty();
    }
  });

  test('relativity & quantum model card shows consistent icon and validation reference', async ({
    page,
  }) => {
    await seed(page, 'en');
    await page.goto('/?debug=1&lab=rq&preset=light-clock&tier=low#/play');
    await page.waitForSelector('[data-testid="rq-preset-name"]', { timeout: 60_000 });
    const left = page.locator('[data-testid="lab-tab-rq-left"]');
    if (await left.isVisible().catch(() => false)) await left.click();
    const inspector = page.locator('[data-testid="lab-tab-rq-inspector"]');
    if (await inspector.isVisible().catch(() => false)) await inspector.click();
    await page.waitForSelector('[data-testid="rq-model-card"]', { timeout: 60_000 });
    const card = page.locator('[data-testid="rq-model-card"]');
    await expect(card).toContainText('◈');
    await expect(card.locator('[data-testid="rq-model-shows"]')).toBeVisible();
    await expect(card.locator('[data-testid="rq-model-note"]')).toBeVisible();
    await expect(card.locator('[data-testid="rq-model-validation-ref"]')).toContainText(
      'docs/deep/12',
    );
  });

  test('Malus polarization panel: 0° = 100%, 60° = 25%, 90° = 0%', async ({ page }) => {
    await seed(page, 'en');
    await page.goto('/?debug=1&lab=waves&preset=lens-bench&tier=low#/play');
    await page.waitForSelector('[data-testid="wave-preset-name"]', { timeout: 60_000 });
    const left = page.locator('[data-testid="lab-tab-waves-left"]');
    if (await left.isVisible().catch(() => false)) await left.click();
    await expect(page.locator('[data-testid="wave-polarization-panel"]')).toBeVisible();
    const slider = page.locator('[data-testid="wave-polarization-angle"]');
    const readout = page.locator('[data-testid="wave-polarization-intensity"]');
    await setRange(slider, '0');
    await expect(readout).toContainText('100');
    await setRange(slider, '60');
    await expect(readout).toContainText('25');
    await setRange(slider, '90');
    await expect(readout).toContainText('0');
  });
  test('waves advanced damping toggle is progressive and rejects hidden default', async ({
    page,
  }) => {
    await seed(page, 'en');
    await page.goto('/?debug=1&lab=waves&preset=two-pebbles&tier=low#/play');
    await page.waitForSelector('[data-testid="wave-preset-name"]', { timeout: 60_000 });
    const left = page.locator('[data-testid="lab-tab-waves-left"]');
    if (await left.isVisible().catch(() => false)) await left.click();
    const tools = page.locator('[data-testid="lab-tab-waves-tools"]');
    if (await tools.isVisible().catch(() => false)) await tools.click();
    await expect(page.locator('[data-testid="wave-damping"]')).toHaveCount(0);
    await page.locator('[data-testid="wave-advanced-toggle"]').click();
    await expect(page.locator('[data-testid="wave-damping"]')).toBeVisible();
    await setRange(page.locator('[data-testid="wave-damping"]'), '0.05');
    await expect(page.locator('[data-testid="wave-advanced-toggle"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
