import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { PERF_BUDGETS, leakSlopeMbPerMin } from '../../src/config/performance';

const REPORT_DIR = path.resolve('test-results/perf');

async function seedMeter(page: Page) {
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
          showPerfMeter: true,
        }),
      );
    }
  });
}

test.describe('stage 15 performance soak and UI trace', () => {
  test('steady heap soak, long-task trace and performance meter', async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedMeter(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.goto(
      '/?screenshot=mechanics-starter&tier=low&locale=en&theme=light&t=0.8&data=open&data-demo=freefall&debug=1#/play',
    );
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    await expect(page.locator('[data-testid="perf-overlay"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid="perf-fps"]')).toContainText('fps');

    await expect(page.locator('[data-testid="data-panel"]')).toBeVisible();
    await page.locator('[data-testid="data-close"]').click();
    await expect(page.locator('[data-testid="data-panel"]')).toHaveCount(0);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');
    await page.evaluate(() => {
      const w = window as Window & { __perfLongTasks?: number[] };
      w.__perfLongTasks = [];
      try {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            w.__perfLongTasks!.push(entry.duration);
          }
        });
        observer.observe({ entryTypes: ['longtask'] });
      } catch {
        // longtask entry type unavailable
      }
    });

    // Warm-up interaction trace: palette open/query/close and data panel open/close.
    await page.keyboard.press('Control+K');
    await page.waitForSelector('[data-testid="palette"]');
    await page.locator('[data-testid="palette-input"]').fill('friction');
    await expect(page.locator('[data-testid="palette-item-glossary.friction"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid="palette"]')).toHaveCount(0);
    await page.locator('[data-testid="data-launcher"]').click();
    await expect(page.locator('[data-testid="data-panel"]')).toBeVisible();
    await page.locator('[data-testid="data-close"]').click();
    await expect(page.locator('[data-testid="data-panel"]')).toHaveCount(0);

    const samples: { tSec: number; heapMb: number }[] = [];
    const start = Date.now();
    for (let i = 0; i < 15; i += 1) {
      await cdp.send('HeapProfiler.collectGarbage');
      const metrics = (await cdp.send('Performance.getMetrics')) as {
        metrics: { name: string; value: number }[];
      };
      const heap = metrics.metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
      samples.push({ tSec: (Date.now() - start) / 1000, heapMb: heap / (1024 * 1024) });
      await page.waitForTimeout(1000);
    }
    const leak = leakSlopeMbPerMin(samples);
    const heaps = samples.map((s) => s.heapMb);
    const heapPeakMb = Math.max(...heaps);
    const heapStartMb = heaps[0] ?? 0;
    const longTasks = await page.evaluate(
      () => (window as Window & { __perfLongTasks?: number[] }).__perfLongTasks ?? [],
    );
    const longestLongTaskMs = longTasks.length > 0 ? Math.max(...longTasks) : 0;
    const report = {
      schema: 1,
      scene: 'mechanics-starter',
      profile: 'headless SwiftShader low',
      samples: samples.length,
      heapStartMb: Number(heapStartMb.toFixed(2)),
      heapPeakMb: Number(heapPeakMb.toFixed(2)),
      leakSlopeMbPerMin: Number(leak.slopeMbPerMin.toFixed(3)),
      leakR2: Number(leak.r2.toFixed(3)),
      longTaskCount: longTasks.length,
      longestLongTaskMs: Number(longestLongTaskMs.toFixed(2)),
      budgets: {
        heapMb: PERF_BUDGETS.tiers.medium.heapMb,
        leakSlopeMbPerMin: PERF_BUDGETS.common.leakSlopeMbPerMin,
        longTaskMs: PERF_BUDGETS.common.longTaskMs,
      },
    };
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    fs.writeFileSync(path.join(REPORT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    expect(report.heapPeakMb).toBeLessThanOrEqual(PERF_BUDGETS.tiers.medium.heapMb);
    expect(Math.abs(report.leakSlopeMbPerMin)).toBeLessThanOrEqual(
      PERF_BUDGETS.common.leakSlopeMbPerMin,
    );
    expect(report.longestLongTaskMs).toBeLessThanOrEqual(PERF_BUDGETS.common.longTaskMs);
    expect(errors).toEqual([]);
  });
});
