import { expect, test, type Page } from '@playwright/test';

async function seedEnglish(page: Page) {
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

test.describe('stage 22 spacious shell, search and responsive', () => {
  test('home shows living simulation canvas and exactly 3 primary choices', async ({ page }) => {
    await seedEnglish(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await expect(page.locator('[data-testid="home-choice-play"]')).toBeVisible();
    await expect(page.locator('[data-testid="home-choice-learn"]')).toBeVisible();
    await expect(page.locator('[data-testid="home-choice-build"]')).toBeVisible();
    await expect(page.locator('[data-testid^="home-choice-"]')).toHaveCount(3);
    const hero = page.locator('[data-testid="home-hero-scene"]');
    await expect(hero).toBeVisible();
    const box = await hero.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(300);
    expect(box?.height ?? 0).toBeGreaterThan(200);
  });

  test('palette searches labs, experiments and missions in en/fa and suggests on zero results', async ({
    page,
  }) => {
    await seedEnglish(page);
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await page.keyboard.press('Control+K');
    await expect(page.locator('[data-testid="palette"]')).toBeVisible();
    const input = page.locator('[data-testid="palette-input"]');
    await input.fill('double slit');
    await expect(
      page.locator('[data-testid="palette-item-experiment.waves.double-slit-tank"]'),
    ).toBeVisible({ timeout: 15_000 });
    await input.fill('جفت‌شکاف');
    await expect(
      page.locator('[data-testid="palette-item-experiment.waves.double-slit-tank"]'),
    ).toBeVisible({ timeout: 15_000 });
    await input.fill('دو شکاف');
    await expect(page.locator('[data-testid="palette-group-mission"]')).toBeVisible();
    await input.fill('gravvity');
    await expect(page.locator('[data-testid="palette-empty"]')).toBeVisible();
    await expect(page.locator('[data-testid="palette-suggestion-lab.gravity"]')).toBeVisible();
    await page.locator('[data-testid="palette-suggestion-lab.gravity"]').click();
    await expect(page.locator('[data-testid="palette"]')).toHaveCount(0);
    await expect.poll(async () => page.url()).toContain('lab=gravity');
  });

  test('settings search filters sections, section reset restores defaults, clear local data works', async ({
    page,
  }) => {
    await seedEnglish(page);
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.locator('[data-testid="settings-section-language"]')).toBeVisible();
    const search = page.locator('[data-testid="settings-search"]');
    await search.fill('persian');
    await expect(page.locator('[data-testid="settings-section-language"]')).toBeVisible();
    await expect(page.locator('[data-testid="settings-section-graphics"]')).toHaveCount(0);
    await search.fill('zzzzz-no-setting');
    await expect(page.locator('[data-testid="settings-empty"]')).toBeVisible();
    await search.fill('motion');
    await expect(page.locator('[data-testid="settings-section-motion"]')).toBeVisible();
    const reduced = page.getByRole('switch', { name: 'Reduce motion' });
    await reduced.click();
    await expect(reduced).toHaveAttribute('aria-checked', 'true');
    await page.locator('[data-testid="settings-reset-motion"]').click();
    await expect(reduced).toHaveAttribute('aria-checked', 'false');
    await search.fill('data');
    await expect(page.locator('[data-testid="settings-section-data"]')).toBeVisible();
    await page.evaluate(() =>
      window.localStorage.setItem('physia:recents:v1', '{"schema":1,"entries":[]}'),
    );
    const clear = page.locator('[data-testid="settings-clear-local"]');
    await clear.click();
    await expect(clear).toContainText(/again/i);
    await clear.click();
    expect(await page.evaluate(() => window.localStorage.getItem('physia:recents:v1'))).toBeNull();
  });

  test('home continue-where-you-left-off strip records and reopens a lab', async ({ page }) => {
    await seedEnglish(page);
    await page.goto('/?screenshot=gravity-solar&tier=potato&lab=gravity#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.evaluate(() => {
      window.location.hash = '#/';
    });
    await expect(page.locator('[data-testid="home-recents"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="home-recent-0"]')).toContainText('Gravity');
    await page.locator('[data-testid="home-recent-0"]').click();
    await expect.poll(async () => page.url()).toContain('lab=gravity');
  });

  test('narrow window turns an opened panel into a bottom sheet and keeps 1024x640 overflow clean', async ({
    page,
  }) => {
    await seedEnglish(page);
    await page.setViewportSize({ width: 800, height: 600 });
    await page.goto('/?screenshot=gravity-solar&tier=potato&lab=gravity#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.locator('[data-testid="lab-tab-gravity-left"]').click();
    const panel = page.locator('[data-testid="grav-left"]');
    await expect(panel).toBeVisible();
    const rect = await panel.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.width).toBeGreaterThan(600);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(600);
    expect(rect!.y).toBeGreaterThan(250);

    await page.locator('[data-testid="lab-switcher-button"]').click();
    await expect(page.locator('[data-testid="lab-switcher"]')).toBeVisible();
    await expect(page.locator('[data-testid="lab-switcher-fluids"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="lab-switcher"]')).toHaveCount(0);

    await page.setViewportSize({ width: 1024, height: 640 });
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
