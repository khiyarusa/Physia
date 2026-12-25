import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { DATA_CONFIG } from '../../src/config/data';

type Tier = 'low' | 'medium';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

const REPORT_DIR = path.resolve('test-results/data-bench');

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
          persianDigits: false,
          colorBlindPalette: false,
          showPerfMeter: false,
        }),
      );
    }
  });
}

async function openDataFixture(
  page: Page,
  options: {
    readonly tier: Tier;
    readonly locale: Locale;
    readonly theme: Theme;
    readonly data: string;
    readonly demo: string;
    readonly dock?: 'floating' | 'bottom' | 'side';
    readonly dual?: boolean;
    readonly fit?: boolean;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', 'mechanics-starter');
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('t', '0.8');
  params.set('data', options.data);
  params.set('data-demo', options.demo);
  if (options.dock) params.set('dock', options.dock);
  if (options.dual) params.set('dual', '1');
  params.set('date', '2026-12-25');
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
          persianDigits: false,
          colorBlindPalette: false,
          showPerfMeter: false,
          mode: 'advanced',
        }),
      );
    }
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
  await page.waitForSelector('[data-testid="data-panel"]', { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  return { errors };
}

const FLOATING_FIXTURES: readonly {
  readonly tier: Tier;
  readonly locale: Locale;
  readonly theme: Theme;
}[] = [
  { tier: 'low', locale: 'en', theme: 'light' },
  { tier: 'low', locale: 'fa', theme: 'dark' },
  { tier: 'medium', locale: 'en', theme: 'dark' },
  { tier: 'medium', locale: 'fa', theme: 'light' },
];

test.describe('stage 12 data panel screenshots', () => {
  for (const fixture of FLOATING_FIXTURES) {
    test(`data-graph-floating-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openDataFixture(page, {
        ...fixture,
        data: 'open',
        demo: 'freefall',
        dual: true,
      });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="data-panel"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-graph-canvas"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-legend"] .data-chip__main')).toHaveCount(2);
      await expect(page.locator('[data-testid="data-rate-note"]')).not.toBeEmpty();
      const ratio = await page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>('[data-testid="data-panel"]');
        if (!panel) return 1;
        const rect = panel.getBoundingClientRect();
        return (rect.width * rect.height) / (window.innerWidth * window.innerHeight);
      });
      expect(ratio).toBeLessThanOrEqual(0.202);
      await expect(page).toHaveScreenshot(
        `data-graph-floating-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }

  const DOCK_FIXTURES: readonly {
    readonly dock: 'bottom' | 'side';
    readonly tier: Tier;
    readonly locale: Locale;
    readonly theme: Theme;
  }[] = [
    { dock: 'bottom', tier: 'low', locale: 'fa', theme: 'dark' },
    { dock: 'bottom', tier: 'medium', locale: 'en', theme: 'light' },
    { dock: 'side', tier: 'low', locale: 'en', theme: 'light' },
    { dock: 'side', tier: 'medium', locale: 'fa', theme: 'dark' },
  ];

  for (const fixture of DOCK_FIXTURES) {
    test(`data-graph-docked-${fixture.dock}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openDataFixture(page, {
        tier: fixture.tier,
        locale: fixture.locale,
        theme: fixture.theme,
        data: 'open',
        demo: 'freefall',
        dock: fixture.dock,
        dual: true,
      });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="data-panel"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-graph-canvas"]')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `data-graph-docked-${fixture.dock}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }

  for (const fixture of [
    { tier: 'low' as const, locale: 'en' as const, theme: 'light' as const },
    { tier: 'medium' as const, locale: 'fa' as const, theme: 'dark' as const },
  ]) {
    test(`data-fit-inline-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openDataFixture(page, {
        ...fixture,
        data: 'fit',
        demo: 'freefall',
        dual: true,
      });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="data-tab-analysis"]')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await expect(page.locator('[data-testid="fit-result"]')).toBeVisible();
      await expect(page.locator('[data-testid="fit-verdict"]')).not.toBeEmpty();
      await expect(page).toHaveScreenshot(
        `data-fit-inline-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });

    test(`data-report-preview-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
      page,
    }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openDataFixture(page, {
        ...fixture,
        data: 'report',
        demo: 'freefall',
        dual: true,
      });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="report-dialog"]')).toBeVisible();
      const frame = page.frameLocator('[data-testid="report-preview"]');
      await expect(frame.locator('h1')).toBeVisible();
      await expect(frame.locator('footer')).toContainText('@mozrd');
      await expect(frame.locator('footer')).toContainText('@angosht0');
      await expect(page).toHaveScreenshot(
        `data-report-preview-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });

    test(`data-empty-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 1280, height: 800 });
      const { errors } = await openDataFixture(page, {
        ...fixture,
        data: 'open',
        demo: 'empty',
      });
      expect(errors).toEqual([]);
      await expect(page.locator('[data-testid="data-empty"]')).toBeVisible();
      await expect(page.locator('[data-testid="data-one-tap-example"]')).toBeVisible();
      await expect(page).toHaveScreenshot(
        `data-empty-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
        { fullPage: false },
      );
    });
  }
});

test.describe('stage 12 data interactions', () => {
  test('beginner keyboard-only: one-tap probe → record → pause/resume/stop → fit → CSV → report', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto('/?demo=projectile&debug=1#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await page.locator('[data-testid="data-launcher"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="data-empty"]')).toBeVisible();
    await page.locator('[data-testid="data-one-tap-example"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-legend"] .data-chip__main')).toHaveCount(1);
    await page.locator('[data-testid="data-record"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Recording');
    await page.waitForFunction(
      () => {
        const node = document.querySelector('[data-testid="data-samples"]');
        const match = node?.textContent?.match(/(\d+)\s+samples/);
        return match ? Number(match[1]) >= 8 : false;
      },
      { timeout: 30_000 },
    );
    await page.locator('[data-testid="data-pause"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Paused');
    const pausedText = await page.locator('[data-testid="data-samples"]').textContent();
    const pausedSamples = pausedText?.match(/(\d+)\s+samples/)?.[1] ?? '';
    await page.waitForTimeout(400);
    const pausedAfter = await page.locator('[data-testid="data-samples"]').textContent();
    expect(pausedAfter?.match(/(\d+)\s+samples/)?.[1] ?? '').toBe(pausedSamples);
    await page.locator('[data-testid="data-resume"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Recording');
    await page.locator('[data-testid="data-stop"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-status"]')).toHaveText('Stopped');

    const snapshot = await page.evaluate(() => window.__physiaData?.seriesSnapshot() ?? []);
    expect(snapshot.length).toBeGreaterThan(0);
    expect(snapshot[0]?.t.length ?? 0).toBeGreaterThanOrEqual(8);
    expect(snapshot[0]?.t.every((v) => Number.isFinite(v))).toBe(true);
    const session = await page.evaluate(() => window.__physiaData?.session() ?? null);
    expect(session?.droppedSamples).toBe(0);
    expect(session?.status).toBe('stopped');

    // Fit via keyboard.
    await page.locator('[data-testid="data-tab-analysis"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="analysis-model"]').selectOption('quadratic');
    await page.locator('[data-testid="analysis-fit"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="fit-result"]')).toBeVisible();
    await expect(page.locator('[data-testid="fit-verdict"]')).not.toBeEmpty();
    await expect(page.locator('[data-testid="analysis-residuals"]')).toBeVisible();

    // CSV download via keyboard.
    await page.locator('[data-testid="data-tab-export"]').focus();
    await page.keyboard.press('Enter');
    const csvDownloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="export-csv"]').focus();
    await page.keyboard.press('Enter');
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/);
    const csvPath = await csvDownload.path();
    const csvText = fs.readFileSync(csvPath, 'utf8');
    expect(csvText.startsWith('# Physia export v1')).toBe(true);
    expect(csvText).toContain('# columns: t_s,');
    expect(csvText).toContain('_body_y_m');

    // Report with human conclusion and HTML download.
    await page.locator('[data-testid="open-report"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="report-dialog"]')).toBeVisible();
    await page
      .locator('[data-testid="report-conclusion"]')
      .fill('g is about 9.81 m/s² from the quadratic fit.');
    const frame = page.frameLocator('[data-testid="report-preview"]');
    await expect(frame.locator('body')).toContainText('g is about 9.81');
    const htmlDownloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="report-download"]').focus();
    await page.keyboard.press('Enter');
    const htmlDownload = await htmlDownloadPromise;
    expect(htmlDownload.suggestedFilename()).toMatch(/\.html$/);
    const htmlText = fs.readFileSync(await htmlDownload.path(), 'utf8');
    expect(htmlText).toContain('@mozrd');
    expect(htmlText).toContain('g is about 9.81');
    expect(htmlText).toContain('dir="ltr"');
    expect(errors).toEqual([]);
  });

  test('graph keyboard cursor, pin, table view, log guard and CSV import with Persian digits', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { errors } = await openDataFixture(page, {
      tier: 'low',
      locale: 'en',
      theme: 'light',
      data: 'open',
      demo: 'freefall',
      dual: true,
    });
    expect(errors).toEqual([]);
    const canvas = page.locator('[data-testid="data-graph-canvas"]');
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-testid="data-readout"]')).toBeVisible();
    await expect(page.locator('[data-testid="data-readout"]')).toContainText('y position');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="data-unpin"]')).toBeVisible();
    await page.locator('[data-testid="data-view-table"]').click();
    await expect(page.locator('[data-testid="data-table-view"]')).toBeVisible();
    await expect(page.locator('[data-testid="data-table-view"] tbody tr')).toHaveCount(16);
    await page.locator('[data-testid="data-view-time"]').click();
    await page.locator('[data-testid="data-log-y"]').check();
    await expect(page.locator('[data-testid="data-log-y"]')).toBeChecked();
    await page.locator('[data-testid="data-log-y"]').uncheck();

    // Import CSV with Persian digits and a unit declaration (mm → m).
    await page.locator('[data-testid="data-tab-export"]').click();
    await page.locator('[data-testid="open-import"]').click();
    await expect(page.locator('[data-testid="import-dialog"]')).toBeVisible();
    await page
      .locator('[data-testid="import-text"]')
      .fill('# comment\nt_s;h_mm\n۰;۱۰۰۰\n۰٫۵;۸۷۵\n۱;۷۵۰\n');
    await page.locator('[data-testid="import-quantity-1"]').selectOption('body.y');
    await page.locator('[data-testid="import-unit-1"]').fill('mm');
    await expect(page.locator('[data-testid="import-dialog"]')).toContainText('normalized');
    await page.locator('[data-testid="import-confirm"]').click();
    await expect(page.locator('[data-testid="import-dialog"]')).toBeHidden();
    const imported = await page.evaluate(() =>
      (window.__physiaData?.seriesSnapshot() ?? []).filter((s) => s.source === 'imported'),
    );
    expect(imported).toHaveLength(1);
    expect(imported[0]?.v[0]).toBeCloseTo(1, 9);
    expect(imported[0]?.v[2]).toBeCloseTo(0.75, 9);

    // Bad rows are reported by line number, never silently dropped.
    await page.locator('[data-testid="open-import"]').click();
    await page.locator('[data-testid="import-text"]').fill('t_s,y_m\n0,1\nbad,2\n2,nope\n3,3\n');
    await expect(page.locator('[data-testid="import-errors"]')).toContainText('line 3');
    await expect(page.locator('[data-testid="import-errors"]')).toContainText('line 4');
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });

  test('instruments share the probe bus: stopwatch, gauge, vector/energy readout and ruler', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { errors } = await openDataFixture(page, {
      tier: 'low',
      locale: 'en',
      theme: 'light',
      data: 'instruments',
      demo: 'freefall',
    });
    expect(errors).toEqual([]);
    await expect(page.locator('[data-testid="data-tab-instruments"]')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.locator('[data-testid="stopwatch-start"]').click();
    await page.locator('[data-testid="stopwatch-lap"]').click();
    await expect(page.locator('[data-testid="stopwatch-laps"] li')).toHaveCount(1);
    await page.locator('[data-testid="instrument-tab-gauge"]').click();
    await expect(page.locator('[data-testid="instrument-gauge"] svg')).toBeVisible();
    await page.locator('[data-testid="instrument-tab-vector"]').click();
    await expect(page.locator('[data-testid="instrument-vector"]')).toContainText('m/s');
    await page.locator('[data-testid="instrument-tab-energy"]').click();
    await expect(page.locator('[data-testid="instrument-energy"]')).toContainText('J');
    await page.locator('[data-testid="instrument-tab-ruler"]').click();
    await page.locator('[data-testid="tool-ruler"]').click();
    await expect(page.locator('[data-testid="instrument-pick-hint"]')).toBeVisible();
    await page.mouse.click(500, 420);
    await page.mouse.click(720, 470);
    await expect(page.locator('[data-testid="ruler-result"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="ruler-result"]')).toContainText('m');
  });

  test('graph redraw and CSV budget bench via debug bridge, writes graph bench report', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const { errors } = await openDataFixture(page, {
      tier: 'medium',
      locale: 'en',
      theme: 'light',
      data: 'open',
      demo: 'freefall',
    });
    expect(errors).toEqual([]);
    const graph = await page.evaluate(() => window.__physiaData?.graphRedrawBench(12) ?? null);
    const cold = await page.evaluate(() => window.__physiaData?.graphColdRedrawBench(8) ?? null);
    expect(graph).not.toBeNull();
    expect(graph?.series).toBe(8);
    expect(graph?.points).toBe(80_000);
    expect(cold).not.toBeNull();
    const report = {
      graphP50Ms: Number(graph!.p50.toFixed(3)),
      graphP95Ms: Number(graph!.p95.toFixed(3)),
      graphBudgetMs: DATA_CONFIG.benchmark.graphRedrawBudgetMs,
      series: graph!.series,
      points: graph!.points,
      graphColdP50Ms: Number(cold!.p50.toFixed(3)),
      graphColdP95Ms: Number(cold!.p95.toFixed(3)),
      rendererNote: 'headless Chromium SwiftShader (software Canvas2D)',
    };
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(path.join(REPORT_DIR, 'graph.json'), JSON.stringify(report, null, 2));
    // Medium graph redraw budget (stage 12 §14) is 4 ms; gate on p50 because headless host
    // scheduling inflates p95 (a trivial 1 ms loop measured 15 ms p95 locally). p95 is recorded
    // in the report and tracked against the committed baseline.
    expect(graph!.p50).toBeLessThanOrEqual(DATA_CONFIG.benchmark.graphRedrawBudgetMs);
  });
});
