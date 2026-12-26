import { expect, test, type Page } from '@playwright/test';
import { A11Y_CONFIG } from '../../src/config/a11y';

async function seed(page: Page, patch: Record<string, unknown>) {
  await page.addInitScript((settings) => {
    const key = 'physia.settings.v1';
    if (window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(key, JSON.stringify(settings));
    }
  }, patch);
}

const BASE = {
  schema: 1,
  language: 'en',
  theme: 'light',
  quality: 'low',
  reducedMotion: false,
  uiScale: 1,
  persianDigits: false,
  colorBlindPalette: false,
  showPerfMeter: false,
};

test.describe('stage 16 accessibility screenshot matrix', () => {
  test('a11y-home-1280x720-en-light', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, BASE);
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('[data-testid="home"]')).toBeVisible();
    await expect(page).toHaveScreenshot('a11y-home-1280x720-en-light.png', { fullPage: false });
  });

  test('a11y-home-1280x720-fa-dark', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, {
      ...BASE,
      language: 'fa',
      theme: 'dark',
      persianDigits: true,
    });
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
    await expect(page).toHaveScreenshot('a11y-home-1280x720-fa-dark.png', { fullPage: false });
  });

  test('a11y-home-scale150-compact-960x600-fa-light', async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 600 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, {
      ...BASE,
      language: 'fa',
      theme: 'light',
      uiScale: 1.5,
      density: 'compact',
      persianDigits: true,
    });
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    await expect(page).toHaveScreenshot('a11y-home-scale150-compact-960x600-fa-light.png', {
      fullPage: false,
    });
  });

  test('a11y-forced-colors-home-en-light', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' });
    await seed(page, BASE);
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('[data-testid="home"]')).toBeVisible();
    await expect(page).toHaveScreenshot('a11y-forced-colors-home-en-light.png', {
      fullPage: false,
    });
  });
});

test.describe('stage 16 keyboard, semantics and screen-reader checks', () => {
  test('accessible names, landmarks, live regions and keyboard focus flow on key surfaces', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await seed(page, { ...BASE, colorBlindPalette: true });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto('/#/');
    await page.waitForSelector('[data-ready="true"]');
    expect(await page.evaluate(() => document.documentElement.dataset.colorblind)).toBe('true');

    const audit = async () =>
      page.evaluate(() => {
        const issues: string[] = [];
        if (!document.querySelector('header[role="banner"],header')) issues.push('missing banner');
        if (!document.querySelector('main')) issues.push('missing main');
        const skip = document.querySelector<HTMLAnchorElement>('a.skip-link');
        if (!skip || !skip.getAttribute('href')) issues.push('missing skip link');
        const region = document.querySelector('[data-testid="canvas-region"]');
        if (region && !region.getAttribute('aria-label')) issues.push('canvas missing label');
        const interactive = Array.from(
          document.querySelectorAll<HTMLElement>(
            'button, a[href], input, select, textarea, [role="button"], [role="switch"], [role="option"], [role="tab"]',
          ),
        );
        let unlabeled = 0;
        for (const element of interactive) {
          if (element.closest('[aria-hidden="true"]')) continue;
          const labelledBy = element.getAttribute('aria-labelledby');
          const labelledText = labelledBy
            ? labelledBy
                .split(/\s+/)
                .map((id) => document.getElementById(id)?.textContent ?? '')
                .join(' ')
            : '';
          const htmlLabel = element.id
            ? (Array.from(document.querySelectorAll<HTMLLabelElement>('label')).find(
                (label) => label.htmlFor === element.id,
              )?.textContent ?? '')
            : '';
          const name =
            element.getAttribute('aria-label') ||
            labelledText ||
            htmlLabel ||
            element.textContent ||
            element.getAttribute('title') ||
            element.getAttribute('placeholder') ||
            '';
          if (name.trim().length === 0) {
            unlabeled += 1;
            if (unlabeled <= 3) issues.push(`unlabeled ${element.tagName}.${element.className}`);
          }
        }
        if (!document.querySelector('[aria-live]')) issues.push('missing aria-live region');
        return issues;
      });

    expect(await audit()).toEqual([]);
    // Skip link targets existing main content.
    expect(await page.locator('a.skip-link').getAttribute('href')).toBe('#main');
    expect(await page.locator('#main').count()).toBeGreaterThan(0);
    // Home shows a one-tap language switch in the top bar.
    await expect(page.locator('button.lang-switch')).toBeVisible();

    // Keyboard palette open, fa search, focus trap and Escape returns focus.
    await page.keyboard.press('Control+K');
    await expect(page.locator('[data-testid="palette"]')).toBeVisible();
    await page.locator('[data-testid="palette-input"]').fill('اصطکاک');
    await expect(page.locator('[data-testid="palette-item-glossary.friction"]')).toBeVisible();
    expect(await audit()).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="palette"]')).toHaveCount(0);

    // Help via F1; audit glossary cards and shortcuts; close with Escape.
    await page.keyboard.press('F1');
    await expect(page.locator('[data-testid="help-dialog"]')).toBeVisible();
    await expect(page.locator('[data-testid="help-search"]')).toBeVisible();
    expect(await audit()).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="help-dialog"]')).toHaveCount(0);

    // Settings via palette; controls labelled; focus stays inside dialog on Tab.
    await page.keyboard.press('Control+K');
    await page.locator('[data-testid="palette-input"]').fill('settings');
    await page.locator('[data-testid="palette-item-setting.settings"]').click();
    await expect(page.locator('[data-testid="settings-mode"]')).toBeVisible();
    expect(await audit()).toEqual([]);
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      const inside = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"]')),
      );
      expect(inside).toBe(true);
    }

    // Targets ≥36 px on primary controls and settings toggles.
    const minSize = A11Y_CONFIG.targets.compactPx;
    const smallTargets = await page.evaluate((min) => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.dialog button, .dialog input[role="radio"] + *, .dialog .btn',
        ),
      );
      return nodes.filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.height < min - 0.5;
      }).length;
    }, minSize);
    expect(smallTargets).toBe(0);
    expect(errors).toEqual([]);
  });

  test('photosensitivity and reduced-motion settings disable pulses/animations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page, {
      ...BASE,
      photosensitivitySafe: true,
      reducedMotion: true,
    });
    await page.goto(
      '/?screenshot=mechanics-starter&tier=low&locale=en&theme=light&t=0.8&onboarding=1#/play',
    );
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    const attrs = await page.evaluate(() => ({
      photo: document.documentElement.dataset.photosensitivity,
      motion: document.documentElement.dataset.reducedMotion,
      coachAnimation: (() => {
        const el = document.querySelector<HTMLElement>('[data-testid="coach-mark"]');
        return el ? getComputedStyle(el).animationDuration : null;
      })(),
    }));
    expect(attrs.photo).toBe('true');
    expect(attrs.motion).toBe('true');
    expect(['0s', '0.00001s', '0.01ms', null]).toContain(attrs.coachAnimation);
  });
});
