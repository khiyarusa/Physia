import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { en } from '../../src/i18n/en';
import { fa } from '../../src/i18n/fa';

type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';
type ViewportName = '1280x800' | '1920x1080';

const VIEWPORTS: Readonly<Record<ViewportName, { width: number; height: number }>> = {
  '1280x800': { width: 1280, height: 800 },
  '1920x1080': { width: 1920, height: 1080 },
};

const APP_VERSION = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'))
  .version as string;
const OUT_DIR = path.resolve('test-results/audit-matrix');
const CLUTTER_FILE = path.resolve('test-results/audit/clutter.json');

interface ScreenDef {
  readonly id: string;
  readonly query: string;
  readonly hash: string;
  readonly waitFor: string;
  readonly waitingIsCanvas?: boolean;
  readonly fullPage?: boolean;
  readonly open?: (page: Page, locale: Locale) => Promise<void>;
}

const SCREENS: readonly ScreenDef[] = [
  {
    id: 'home',
    query: 'screenshot=1',
    hash: '#/',
    waitFor: '[data-ready="true"]',
  },
  {
    id: 'mechanics',
    query: 'screenshot=mechanics-starter&tier=medium&t=0.8',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'learn',
    query: 'screenshot=learn-paths&tier=low',
    hash: '#/learn',
    waitFor: '[data-testid="learn-stage"]',
  },
  {
    id: 'sandbox',
    query: 'screenshot=sandbox-starter&tier=medium&t=0.8',
    hash: '#/build',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'gravity',
    query: 'screenshot=gravity-solar&tier=medium&t=220&lab=gravity',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'fluids',
    query: 'screenshot=fluid-tank&tier=medium&t=120&lab=fluids',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'waves',
    query: 'screenshot=wave-tank&tier=medium&lab=waves',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'electricity',
    query: 'screenshot=elec-circuit&tier=medium&lab=electricity',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'thermo',
    query: 'screenshot=thermo-gas&tier=medium&lab=thermo',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'rq',
    query: 'screenshot=rq-light-clock&tier=medium&lab=rq',
    hash: '#/play',
    waitFor: '[data-render-ready="true"]',
    waitingIsCanvas: true,
  },
  {
    id: 'settings',
    query: 'screenshot=1',
    hash: '#/',
    waitFor: '[data-ready="true"]',
    open: async (page, locale) => {
      await page
        .getByRole('button', { name: locale === 'fa' ? fa['nav.settings'] : en['nav.settings'] })
        .click();
      await page.waitForSelector('[role="dialog"]', { timeout: 10_000 });
    },
  },
  {
    id: 'about',
    query: 'screenshot=1',
    hash: '#/',
    waitFor: '[data-ready="true"]',
    open: async (page, locale) => {
      await page
        .getByRole('button', { name: locale === 'fa' ? fa['nav.about'] : en['nav.about'] })
        .click();
      await page.waitForSelector('[role="dialog"]', { timeout: 10_000 });
    },
  },
  {
    id: 'palette',
    query: 'screenshot=1',
    hash: '#/',
    waitFor: '[data-ready="true"]',
    open: async (page) => {
      await page.keyboard.press('Control+K');
      await page.waitForSelector('[data-testid="palette"]', { timeout: 10_000 });
    },
  },
  {
    id: 'help',
    query: 'screenshot=1',
    hash: '#/',
    waitFor: '[data-ready="true"]',
    open: async (page) => {
      await page.keyboard.press('?');
      await page.waitForSelector('[data-testid="help-dialog"]', { timeout: 10_000 });
    },
  },
  {
    id: 'gallery',
    query: 'screenshot=1&gallery=1',
    hash: '#/',
    waitFor: '[data-testid="component-gallery"]',
    fullPage: true,
  },
  {
    id: 'gallery-dialog',
    query: 'screenshot=1&gallery=1',
    hash: '#/',
    waitFor: '[data-testid="component-gallery"]',
    open: async (page) => {
      await page.getByTestId('gallery-open-dialog').click();
      await page.waitForSelector('[role="dialog"]', { timeout: 10_000 });
    },
  },
];

const LOCALES: readonly Locale[] = ['en', 'fa'];
const THEMES: readonly Theme[] = ['light', 'dark'];

async function openScreen(
  page: Page,
  screen: ScreenDef,
  options: { locale: Locale; theme: Theme; viewport: ViewportName },
) {
  const params = new URLSearchParams(screen.query);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  await page.setViewportSize(VIEWPORTS[options.viewport]);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}${screen.hash}`);
  await page.waitForSelector(screen.waitFor, { timeout: 120_000 });
  await page.evaluate(() => document.fonts.ready);
  if (screen.open) {
    await screen.open(page, options.locale);
  }
  // Allow lazy panels and reduced-motion instant transitions to settle.
  await page.waitForTimeout(350);
  return errors;
}

test.describe('stage 20/21 audit screenshot matrix', () => {
  test.beforeAll(() => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  });

  for (const screen of SCREENS) {
    for (const viewport of Object.keys(VIEWPORTS) as ViewportName[]) {
      for (const locale of LOCALES) {
        for (const theme of THEMES) {
          test(`${screen.id} ${viewport} ${locale} ${theme}`, async ({ page }) => {
            const errors = await openScreen(page, screen, { locale, theme, viewport });
            expect(errors).toEqual([]);
            const body = page.locator('body');
            // Stale pre-1.0 version string in chrome/baselines is a release bug.
            const staleVersion = '0.1.0';
            expect(APP_VERSION).not.toBe(staleVersion);
            await expect(body).not.toContainText(staleVersion);
            const file = path.join(OUT_DIR, `${screen.id}-${viewport}-${locale}-${theme}.png`);
            await page.screenshot({ path: file, fullPage: screen.fullPage === true });
            expect(fs.existsSync(file)).toBe(true);
          });
        }
      }
    }
  }
});

interface ControlCount {
  readonly screen: string;
  readonly totalVisibleInteractive: number;
  readonly byGroup: Record<string, number>;
  readonly samples: readonly string[];
}

const CLUTTER_SCREENS = SCREENS.filter((screen) =>
  [
    'home',
    'mechanics',
    'learn',
    'sandbox',
    'gravity',
    'fluids',
    'waves',
    'electricity',
    'thermo',
    'rq',
  ].includes(screen.id),
);

test.describe('stage 20 clutter audit', () => {
  test('counts visible interactive controls outside the canvas at 1280x800 (en, light)', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const results: ControlCount[] = [];
    for (const screen of CLUTTER_SCREENS) {
      const errors = await openScreen(page, screen, {
        locale: 'en',
        theme: 'light',
        viewport: '1280x800',
      });
      expect(errors).toEqual([]);
      const data = await page.evaluate(() => {
        const selector = [
          'button',
          'a[href]',
          'input',
          'select',
          'textarea',
          '[role="button"]',
          '[role="radio"]',
          '[role="tab"]',
          '[role="switch"]',
          '[role="checkbox"]',
          '[role="slider"]',
          '[tabindex]:not([tabindex="-1"])',
        ].join(',');
        const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
        const visible = nodes.filter((el) => {
          if (el.closest('[aria-hidden="true"]')) return false;
          if (el.closest('canvas')) return false;
          const style = window.getComputedStyle(el);
          if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') {
            return false;
          }
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) return false;
          if (
            rect.bottom <= 0 ||
            rect.right <= 0 ||
            rect.top >= window.innerHeight ||
            rect.left >= window.innerWidth
          ) {
            return false;
          }
          return true;
        });
        const groups: Record<string, number> = {};
        const samples: string[] = [];
        for (const el of visible) {
          const groupEl = el.closest('[data-testid]');
          const group = groupEl?.getAttribute('data-testid') ?? el.className ?? 'root';
          const key = String(group).split(' ')[0] || 'root';
          groups[key] = (groups[key] ?? 0) + 1;
          if (samples.length < 16) {
            const label =
              el.getAttribute('aria-label') ??
              el.textContent?.trim().slice(0, 32) ??
              el.getAttribute('data-testid') ??
              el.tagName.toLowerCase();
            samples.push(label.replace(/\s+/g, ' '));
          }
        }
        return { total: visible.length, groups, samples };
      });
      results.push({
        screen: screen.id,
        totalVisibleInteractive: data.total,
        byGroup: data.groups,
        samples: data.samples,
      });
      const isLab = screen.id !== 'home' && screen.id !== 'learn';
      if (isLab) {
        // Stage 22 progressive disclosure gate: every lab <= 12 visible controls by default.
        expect(data.total, `${screen.id} visible controls`).toBeLessThanOrEqual(12);
        // Stage 22 canvas-first gate: with every panel opened, canvas stays >= 75% of viewport.
        for (let i = 0; i < 6; i += 1) {
          const tabs = page.locator('.lab-panel-tab');
          if ((await tabs.count()) === 0) break;
          await tabs.first().click();
          await page.waitForTimeout(120);
        }
        const canvasRatio = await page.evaluate(() => {
          const canvas = document.querySelector<HTMLCanvasElement>('canvas.lab-canvas');
          if (!canvas) return 0;
          const rect = canvas.getBoundingClientRect();
          return (rect.width * rect.height) / (window.innerWidth * window.innerHeight);
        });
        expect(canvasRatio, `${screen.id} canvas area`).toBeGreaterThanOrEqual(0.75);
      }
    }
    fs.mkdirSync(path.dirname(CLUTTER_FILE), { recursive: true });
    fs.writeFileSync(
      CLUTTER_FILE,
      `${JSON.stringify({ capturedAt: new Date().toISOString(), results }, null, 2)}\n`,
    );
    expect(results.length).toBe(CLUTTER_SCREENS.length);
  });
});
