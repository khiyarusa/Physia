import { expect, test, type Page } from '@playwright/test';
import { SETTINGS_STORAGE_KEY } from '../../src/config/app';
import { BUDGETS } from '../../src/config/budgets';

type Language = 'fa' | 'en';
type Theme = 'light' | 'dark';

interface FixtureSettings {
  readonly language: Language;
  readonly theme: Theme;
  readonly uiScale?: number;
}

interface ScreenshotFixture extends FixtureSettings {
  readonly name: string;
  readonly viewport: { readonly width: number; readonly height: number };
}

function settingsPayload(fixture: FixtureSettings) {
  return {
    schema: 1,
    language: fixture.language,
    theme: fixture.theme,
    quality: 'medium',
    reducedMotion: false,
    uiScale: fixture.uiScale ?? 1,
    persianDigits: fixture.language === 'fa',
    colorBlindPalette: false,
  };
}

async function seedStorage(page: Page, fixture: FixtureSettings) {
  const json = JSON.stringify(settingsPayload(fixture));
  await page.addInitScript(
    ({ key, value }) => {
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(key, value);
      }
    },
    { key: SETTINGS_STORAGE_KEY, value: json },
  );
}

async function openHome(page: Page, fixture: FixtureSettings) {
  await seedStorage(page, fixture);
  await page.goto('/?screenshot=1#/');
  await page.waitForSelector('[data-ready="true"]');
  await page.evaluate(() => document.fonts.ready);
}

const SCREENSHOT_FIXTURES: readonly ScreenshotFixture[] = [
  {
    name: 'home-en-light',
    language: 'en',
    theme: 'light',
    viewport: { width: 1280, height: 800 },
  },
  {
    name: 'home-en-dark',
    language: 'en',
    theme: 'dark',
    viewport: { width: 1280, height: 800 },
  },
  {
    name: 'home-fa-light',
    language: 'fa',
    theme: 'light',
    viewport: { width: 1280, height: 800 },
  },
  {
    name: 'home-fa-dark',
    language: 'fa',
    theme: 'dark',
    viewport: { width: 1280, height: 800 },
  },
  {
    name: 'home-fa-light-960x600-scale150',
    language: 'fa',
    theme: 'light',
    uiScale: 1.5,
    viewport: { width: 960, height: 600 },
  },
];

test.describe('home screenshots', () => {
  for (const fixture of SCREENSHOT_FIXTURES) {
    test(`${fixture.name}`, async ({ page }) => {
      await page.setViewportSize(fixture.viewport);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openHome(page, fixture);
      await expect(page).toHaveScreenshot(`${fixture.name}.png`, { fullPage: false });
    });
  }
});

test.describe('shell invariants', () => {
  const canvasCases: readonly {
    language: Language;
    viewport: { width: number; height: number };
  }[] = [
    { language: 'en', viewport: { width: 1280, height: 800 } },
    { language: 'fa', viewport: { width: 1280, height: 800 } },
    { language: 'en', viewport: { width: 960, height: 600 } },
    { language: 'fa', viewport: { width: 960, height: 600 } },
  ];

  for (const testCase of canvasCases) {
    test(`canvas region is at least 80% of viewport (${testCase.language}, ${testCase.viewport.width}x${testCase.viewport.height})`, async ({
      page,
    }) => {
      await page.setViewportSize(testCase.viewport);
      await openHome(page, { language: testCase.language, theme: 'light' });
      const ratio = await page.evaluate(() => {
        const element = document.querySelector<HTMLElement>('[data-testid="canvas-region"]');
        if (!element) {
          return 0;
        }
        const rect = element.getBoundingClientRect();
        return (rect.width * rect.height) / (window.innerWidth * window.innerHeight);
      });
      expect(ratio).toBeGreaterThanOrEqual(0.8);
    });
  }

  test('home shows exactly three choices and requests zero external URLs', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await openHome(page, { language: 'en', theme: 'light' });

    await expect(page.locator('[data-testid^="home-choice-"]')).toHaveCount(3);
    await expect(page.getByText('Amin')).toBeVisible();
    await expect(page.locator('body')).toContainText('@mozrd');
    await expect(page.locator('body')).toContainText('@angosht0');

    const external = requests.filter((url) => {
      if (url.startsWith('data:') || url.startsWith('blob:')) {
        return false;
      }
      return !url.startsWith('http://127.0.0.1:4273');
    });
    expect(external).toEqual([]);
    expect(requests.length).toBeGreaterThan(0);
  });

  test('keeps layout and text visible when font files fail to load', async ({ page }) => {
    await page.route('**/*.woff2', (route) => route.abort());
    await openHome(page, { language: 'en', theme: 'light' });
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    const box = await heading.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width ?? 0).toBeGreaterThan(50);
    expect(box?.height ?? 0).toBeGreaterThan(10);
    const opacity = await heading.evaluate((element) => getComputedStyle(element).opacity);
    expect(Number(opacity)).toBeGreaterThan(0);
    await expect(page.locator('[data-testid^="home-choice-"]')).toHaveCount(3);
  });

  test('meets FCP and interactive startup budgets with 4x CPU throttling', async ({
    page,
    context,
  }) => {
    await seedStorage(page, { language: 'en', theme: 'light' });
    const client = await context.newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', {
      rate: BUDGETS.startup.ciCpuThrottleRate,
    });
    const startedAt = Date.now();
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    const metrics = await page.evaluate(() => {
      const paints = performance.getEntriesByType('paint');
      const fcpEntry = paints.find((entry) => entry.name === 'first-contentful-paint');
      const nav = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      return {
        fcpMs: fcpEntry?.startTime ?? null,
        interactiveMs: performance.now(),
        domContentLoadedMs: nav?.domContentLoadedEventEnd ?? null,
      };
    });
    const wallMs = Date.now() - startedAt;
    console.log(`STARTUP_METRICS ${JSON.stringify({ ...metrics, wallMs })}`);
    expect(metrics.fcpMs).not.toBeNull();
    expect(metrics.fcpMs ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(BUDGETS.startup.fcpMs);
    expect(metrics.interactiveMs).toBeLessThanOrEqual(BUDGETS.startup.interactiveMs);
  });

  test('runs no requestAnimationFrame loop on the idle home screen', async ({ page }) => {
    await page.addInitScript(() => {
      let count = 0;
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback: FrameRequestCallback) => {
        count += 1;
        return original(callback);
      };
      Object.defineProperty(window, '__physiaRafCount', {
        get: () => count,
      });
    });
    await openHome(page, { language: 'en', theme: 'light' });
    await page.waitForTimeout(600);
    const rafCount = await page.evaluate(
      () => (window as unknown as { __physiaRafCount: number }).__physiaRafCount,
    );
    expect(rafCount).toBe(0);
  });

  test('persists theme and language changes across reload and mirrors fa to RTL', async ({
    page,
  }) => {
    await seedStorage(page, { language: 'en', theme: 'light' });
    await page.goto('/?screenshot=1#/');
    await page.waitForSelector('[data-ready="true"]');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /Switch between Persian and English/ }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');

    await page.reload();
    await page.waitForSelector('[data-ready="true"]');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('fa at 960x600 with 150% UI scale has no clipped top bar or horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 960, height: 600 });
    await openHome(page, { language: 'fa', theme: 'light', uiScale: 1.5 });
    const metrics = await page.evaluate(() => {
      const bar = document.querySelector<HTMLElement>('.app-topbar');
      if (!bar) {
        return null;
      }
      const rect = bar.getBoundingClientRect();
      const controls = Array.from(bar.querySelectorAll<HTMLElement>('button')).map((button) => {
        const box = button.getBoundingClientRect();
        return {
          inlineStart: box.left,
          inlineEnd: box.right,
          blockStart: box.top,
          blockEnd: box.bottom,
        };
      });
      return {
        bar: {
          inlineStart: rect.left,
          inlineEnd: rect.right,
          blockStart: rect.top,
          blockEnd: rect.bottom,
        },
        controls,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    });
    expect(metrics).not.toBeNull();
    if (metrics) {
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
      expect(metrics.bar.inlineStart).toBeGreaterThanOrEqual(0);
      expect(metrics.bar.inlineEnd).toBeLessThanOrEqual(960);
      expect(metrics.bar.blockEnd).toBeLessThanOrEqual(600);
      for (const control of metrics.controls) {
        expect(control.inlineStart).toBeGreaterThanOrEqual(0);
        expect(control.inlineEnd).toBeLessThanOrEqual(960);
      }
    }
  });
});
