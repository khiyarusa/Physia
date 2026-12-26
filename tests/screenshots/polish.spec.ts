import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'medium';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

const REPORT_DIR = path.resolve('test-results/ui-bench');

async function seedSettings(
  page: Page,
  options: {
    readonly locale?: Locale;
    readonly theme?: Theme;
    readonly mode?: 'beginner' | 'advanced';
  } = {},
) {
  await page.addInitScript((opts) => {
    const key = 'physia.settings.v1';
    if (window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          schema: 1,
          language: opts.locale ?? 'en',
          theme: opts.theme ?? 'light',
          quality: 'low',
          reducedMotion: false,
          uiScale: 1,
          persianDigits: opts.locale === 'fa',
          colorBlindPalette: false,
          showPerfMeter: false,
          mode: opts.mode ?? 'beginner',
        }),
      );
    }
  }, options);
}

async function openShot(
  page: Page,
  options: {
    readonly tier: Tier;
    readonly locale: Locale;
    readonly theme: Theme;
    readonly onboarding?: boolean;
    readonly mode?: 'beginner' | 'advanced';
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', 'mechanics-starter');
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', '0.8');
  if (options.onboarding) params.set('onboarding', '1');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await seedSettings(page, {
    locale: options.locale,
    theme: options.theme,
    ...(options.mode ? { mode: options.mode } : {}),
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return { errors };
}

async function openPaletteViaShortcut(page: Page) {
  await page.keyboard.press('Control+K');
  await page.waitForSelector('[data-testid="palette"]', { timeout: 10_000 });
  await page.waitForFunction(() => typeof window.__physiaPaletteOpenMs === 'number', null, {
    timeout: 5000,
  });
}

declare global {
  interface Window {
    __physiaPaletteOpenMs?: number;
    __physiaPaletteQueryMs?: number;
  }
}

test.describe('stage 13 polish screenshots', () => {
  for (const fixture of [
    { tier: 'low' as const, locale: 'en' as const, theme: 'light' as const },
    { tier: 'medium' as const, locale: 'fa' as const, theme: 'dark' as const },
  ]) {
    test(`polish-palette-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openShot(page, fixture);
      expect(errors).toEqual([]);
      await openPaletteViaShortcut(page);
      await page
        .locator('[data-testid="palette-input"]')
        .fill(fixture.locale === 'fa' ? 'اصطکاک' : 'friction');
      await expect(page.locator('[data-testid="palette-item-glossary.friction"]')).toBeVisible();
      await page.waitForTimeout(200);
      await expect(page).toHaveScreenshot(
        `polish-palette-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });

    test(`polish-help-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openShot(page, fixture);
      expect(errors).toEqual([]);
      await page.keyboard.press('F1');
      await expect(page.locator('[data-testid="help-dialog"]')).toBeVisible();
      await page.locator('[data-testid="help-search"]').fill(fixture.locale === 'fa' ? '' : 'fit');
      await page.waitForTimeout(200);
      await expect(page).toHaveScreenshot(
        `polish-help-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });

    test(`polish-settings-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openShot(page, fixture);
      expect(errors).toEqual([]);
      await openPaletteViaShortcut(page);
      await page.locator('[data-testid="palette-input"]').fill('settings');
      await page.locator('[data-testid="palette-item-setting.settings"]').click();
      await expect(page.locator('[role="dialog"] [data-testid="settings-mode"]')).toBeVisible();
      await page.locator('[role="dialog"] [data-testid="settings-mode"]').scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await expect(page).toHaveScreenshot(
        `polish-settings-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });

    test(`polish-coach-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openShot(page, { ...fixture, onboarding: true });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="coach-mark"]')).toBeVisible();
      await expect(page.locator('[data-testid="coach-mark"]')).toHaveAttribute(
        'data-step',
        'welcome',
      );
      await expect(page).toHaveScreenshot(
        `polish-coach-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });

    test(`polish-mode-advanced-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openShot(page, { ...fixture, mode: 'advanced' });
      expect(errors).toEqual([]);
      await openPanel(page, 'mechanics', 'inspector');
      await openPanel(page, 'mechanics', 'tools');
      await expect(page.locator('[data-testid="mech-inspector"]')).toBeVisible();
      await expect(page.locator('.mech-dock__row--advanced')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `polish-mode-advanced-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }
});

test.describe('stage 13 polish interactions and budgets', () => {
  test('palette fa/en search, open/query traces, mode toggle and scene preservation', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedSettings(page, { locale: 'en', theme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto(
      '/?screenshot=mechanics-starter&tier=medium&locale=en&theme=light&t=0.8&debug=1#/play',
    );
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    const hashBefore = await page.evaluate(() => window.__physiaMechanics?.hash ?? null);
    const openSamples: number[] = [];
    const querySamples: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      await page.evaluate(() => {
        delete window.__physiaPaletteOpenMs;
        delete window.__physiaPaletteQueryMs;
      });
      await page.keyboard.press('Control+K');
      await page.waitForSelector('[data-testid="palette"]');
      await page.waitForFunction(() => typeof window.__physiaPaletteOpenMs === 'number', null, {
        timeout: 5000,
      });
      const openMs = await page.evaluate(() => window.__physiaPaletteOpenMs ?? 0);
      openSamples.push(openMs);
      const input = page.locator('[data-testid="palette-input"]');
      await input.fill(i % 2 === 0 ? 'friction' : 'اصطکاک');
      await expect(page.locator('[data-testid="palette-item-glossary.friction"]')).toBeVisible();
      await page.waitForFunction(() => typeof window.__physiaPaletteQueryMs === 'number', null, {
        timeout: 5000,
      });
      const queryMs = await page.evaluate(() => window.__physiaPaletteQueryMs ?? 0);
      querySamples.push(queryMs);
      if (i < 5) {
        await page.keyboard.press('Escape');
        await expect(page.locator('[data-testid="palette"]')).toHaveCount(0);
      }
    }
    await page.locator('[data-testid="palette-input"]').fill('estekak');
    await expect(page.locator('[data-testid="palette-item-glossary.friction"]')).toBeVisible();
    await page.locator('[data-testid="palette-input"]').press('Enter');
    await expect(page.locator('[data-testid="help-dialog"]')).toBeVisible();
    await expect(page.locator('[data-testid="help-term-friction"]')).toBeVisible();
    await page.keyboard.press('Escape');

    // Mode toggle via M keeps the scene hash unchanged and persists.
    await page.locator('[data-testid="mech-stage"]').focus();
    await page.keyboard.press('m');
    await expect(page.locator('.toast')).toContainText(/Advanced/i);
    const mode = await page.evaluate(() => {
      const raw = window.localStorage.getItem('physia.settings.v1');
      return raw ? (JSON.parse(raw) as { mode?: string }).mode : null;
    });
    expect(mode).toBe('advanced');
    const hashAfter = await page.evaluate(() => window.__physiaMechanics?.hash ?? null);
    expect(hashAfter).toBe(hashBefore);
    await page.keyboard.press('m');
    expect(
      await page.evaluate(
        () => JSON.parse(window.localStorage.getItem('physia.settings.v1') ?? '{}').mode,
      ),
    ).toBe('beginner');

    const sort = (values: number[]) => [...values].sort((a, b) => a - b);
    const openSorted = sort(openSamples);
    const querySorted = sort(querySamples);
    const median = (values: number[]) => values[Math.floor(values.length / 2)] ?? 0;
    const report = {
      paletteOpenMs: Number(median(openSorted).toFixed(2)),
      paletteOpenP95Ms: Number((openSorted[Math.floor(openSorted.length * 0.95)] ?? 0).toFixed(2)),
      paletteQueryMs: Number(median(querySorted).toFixed(2)),
      paletteQueryP95Ms: Number(
        (querySorted[Math.floor(querySorted.length * 0.95)] ?? 0).toFixed(2),
      ),
      samples: { open: openSamples.length, query: querySamples.length },
    };
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(path.join(REPORT_DIR, 'palette.json'), JSON.stringify(report, null, 2));
    expect(report.paletteOpenMs).toBeLessThanOrEqual(50);
    expect(report.paletteQueryMs).toBeLessThanOrEqual(8);
    expect(errors).toEqual([]);
  });

  test('panel open trace and theme switch mid-recording preserve the recording', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedSettings(page, { locale: 'en', theme: 'light' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto('/?demo=projectile&debug=1#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.waitForSelector('[data-testid="data-launcher"]');
    const panelOpenMs = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const button = document.querySelector<HTMLButtonElement>('[data-testid="data-launcher"]');
          if (!button) {
            resolve(9999);
            return;
          }
          const start = performance.now();
          const observer = new MutationObserver(() => {
            if (document.querySelector('[data-testid="data-panel"]')) {
              observer.disconnect();
              resolve(performance.now() - start);
            }
          });
          observer.observe(document.body, { childList: true, subtree: true });
          button.click();
          setTimeout(() => {
            observer.disconnect();
            resolve(performance.now() - start);
          }, 2000);
        }),
    );
    await expect(page.locator('[data-testid="data-panel"]')).toBeVisible();
    await page.locator('[data-testid="data-one-tap-example"]').click();
    await page.locator('[data-testid="data-record"]').click();
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Recording');
    await page.waitForFunction(
      () => {
        const text = document.querySelector('[data-testid="data-samples"]')?.textContent ?? '';
        const match = text.match(/(\d+)\s+samples/);
        return match ? Number(match[1]) >= 6 : false;
      },
      null,
      { timeout: 30_000 },
    );
    await openPaletteViaShortcut(page);
    await page.locator('[data-testid="palette-input"]').fill('toggle theme');
    await page.locator('[data-testid="palette-item-setting.theme"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Recording');
    const sessionStatus = await page.evaluate(() => window.__physiaData?.session()?.status ?? null);
    expect(sessionStatus).toBe('recording');
    await page.locator('[data-testid="data-stop"]').click();
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Stopped');
    const reportPath = path.join(REPORT_DIR, 'panel.json');
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(
      reportPath,
      JSON.stringify({ panelOpenMs: Number(panelOpenMs.toFixed(2)) }, null, 2),
    );
    expect(panelOpenMs).toBeLessThanOrEqual(50);
    expect(errors).toEqual([]);
  });

  test('coach marks resume after reload, skip for session, and restart from Help', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedSettings(page, { locale: 'en' });
    await page.goto(
      '/?screenshot=mechanics-starter&tier=low&locale=en&theme=light&t=0.8&onboarding=1&debug=1#/play',
    );
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveAttribute(
      'data-step',
      'welcome',
    );
    await page.locator('[data-testid="coach-next"]').click();
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveAttribute('data-step', 'probe');
    await page.reload();
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveAttribute('data-step', 'probe');
    await page.locator('[data-testid="coach-skip"]').click();
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveCount(0);
    await page.locator('[data-testid="mech-stage"]').focus();
    await page.keyboard.press('F1');
    await expect(page.locator('[data-testid="help-dialog"]')).toBeVisible();
    await page.locator('[data-testid="help-restart-tour"]').click();
    await expect(page.locator('[data-testid="coach-mark"]')).toBeVisible();
    await page.locator('[data-testid="coach-dismiss"]').click();
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveCount(0);
    await page.reload();
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await expect(page.locator('[data-testid="coach-mark"]')).toHaveCount(0);
  });
});
