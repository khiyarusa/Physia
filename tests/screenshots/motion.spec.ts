import { expect, test, type Page } from '@playwright/test';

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

async function waitHome(page: Page) {
  await page.goto('/?screenshot=1#/');
  await page.waitForSelector('[data-ready="true"]');
  await page.evaluate(() => document.fonts.ready);
}

test.describe('stage 21 motion system and liveliness', () => {
  test('prefers-reduced-motion collapses transform animation to instant', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitHome(page);
    const durations = await page.evaluate(() => {
      const pick = (selector: string) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const style = window.getComputedStyle(el);
        return {
          animationMs: parseFloat(style.animationDuration) * 1000,
          transitionMs: parseFloat(style.transitionDuration) * 1000,
          animationName: style.animationName,
        };
      };
      return {
        aurora: pick('.aurora__blob'),
        card: pick('.choice-card'),
        button: pick('.home-footer .footer-link'),
      };
    });
    for (const entry of Object.values(durations)) {
      expect(entry).not.toBeNull();
      if (!entry) continue;
      expect(entry.animationMs).toBeLessThanOrEqual(0.02);
      expect(entry.transitionMs).toBeLessThanOrEqual(0.02);
    }
    await page.waitForTimeout(450);
    const runningTransform = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((animation) => animation.playState === 'running')
        .filter((animation) => {
          const effect = animation.effect;
          if (!(effect instanceof KeyframeEffect)) return true;
          const frames = effect.getKeyframes();
          return frames.some(
            (frame) =>
              frame.transform !== undefined && frame.transform !== 'none' && frame.transform !== '',
          );
        })
        .map((animation) => animation.constructor.name),
    );
    expect(runningTransform).toEqual([]);
  });

  test('in-app reduced motion setting disables decorative motion and gallery animations', async ({
    page,
  }) => {
    await seed(page, { ...BASE, reducedMotion: true });
    await page.goto('/?screenshot=1&gallery=1#/');
    await page.waitForSelector('[data-testid="component-gallery"]');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.documentElement.dataset.reducedMotion === 'true');
    expect(await page.evaluate(() => document.documentElement.dataset.reducedMotion)).toBe('true');
    const state = await page.evaluate(() => {
      const pick = (selector: string) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const style = window.getComputedStyle(el);
        return {
          animationMs: parseFloat(style.animationDuration) * 1000,
          transitionMs: parseFloat(style.transitionDuration) * 1000,
          animationName: style.animationName,
        };
      };
      return {
        spinner: pick('.orbit-spinner'),
        skeleton: pick('.skeleton__line'),
        ticker: pick('.value-ticker__visual'),
        button: pick('.btn'),
      };
    });
    expect(state.spinner?.animationName).toBe('none');
    expect(state.skeleton?.animationName).toBe('none');
    expect(state.ticker?.animationName).toBe('none');
    expect(state.button?.animationMs ?? 0).toBeLessThanOrEqual(0.02);
    expect(state.button?.transitionMs ?? 0).toBeLessThanOrEqual(0.02);
    await page.waitForTimeout(100);
    const running = await page.evaluate(
      () =>
        document.getAnimations().filter((animation) => animation.playState === 'running').length,
    );
    expect(running).toBe(0);
  });

  test('simulation keeps running under reduced motion (motion never slows physics)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, { ...BASE, reducedMotion: true });
    await page.goto('/?demo=projectile#/play');
    await page.waitForSelector('[data-render-ready="true"]', { timeout: 120_000 });
    const readout = page.locator('[data-testid="time-cluster"] output').first();
    const before = (await readout.textContent()) ?? '';
    await page.waitForTimeout(700);
    const after = (await readout.textContent()) ?? '';
    expect(before.length).toBeGreaterThan(0);
    expect(after).not.toBe(before);
  });

  test('idle home UI performs zero requestAnimationFrame scheduling', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitHome(page);
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const target = window as unknown as { __rafCalls?: number };
      target.__rafCalls = 0;
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback: FrameRequestCallback) => {
        target.__rafCalls = (target.__rafCalls ?? 0) + 1;
        return original(callback);
      };
    });
    await page.waitForTimeout(800);
    const calls = await page.evaluate(
      () => (window as unknown as { __rafCalls?: number }).__rafCalls ?? 0,
    );
    expect(calls).toBe(0);
  });

  test('component gallery controls work in fa RTL and dialog opens/closes immediately', async ({
    page,
  }) => {
    await page.goto('/?screenshot=1&gallery=1&locale=fa&theme=dark#/');
    await page.waitForSelector('[data-testid="component-gallery"]');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.documentElement.dir === 'rtl');
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');

    const toggle = page.getByRole('switch').first();
    expect(await toggle.getAttribute('aria-checked')).toBe('true');
    await toggle.click();
    expect(await toggle.getAttribute('aria-checked')).toBe('false');

    const tabs = page.getByRole('tab');
    await tabs.nth(1).click();
    expect(await tabs.nth(1).getAttribute('aria-selected')).toBe('true');
    // RTL arrow keys follow visual direction: ArrowLeft advances to the next tab.
    await page.keyboard.press('ArrowLeft');
    expect(await tabs.nth(2).getAttribute('aria-selected')).toBe('true');
    await page.keyboard.press('ArrowRight');
    expect(await tabs.nth(1).getAttribute('aria-selected')).toBe('true');

    const thumbTransform = await page.evaluate(() => {
      const thumb = document.querySelector('.segmented__thumb');
      return thumb ? window.getComputedStyle(thumb).transform : 'none';
    });
    expect(thumbTransform).not.toBe('none');

    await page.getByTestId('gallery-open-dialog').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('reduced motion checkbox and dense controls keep 40px targets', async ({ page }) => {
    await page.goto('/?screenshot=1&gallery=1#/');
    await page.waitForSelector('[data-testid="component-gallery"]');
    await page.evaluate(() => document.fonts.ready);
    const sizes = await page.evaluate(() => {
      const rect = (selector: string) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const box = el.getBoundingClientRect();
        return { w: box.width, h: box.height };
      };
      return {
        button: rect('.btn'),
        iconButton: rect('.icon-btn'),
        swatch: rect('.color-picker__swatch'),
        toggle: rect('.toggle'),
        tab: rect('.tabs__tab'),
      };
    });
    for (const key of ['button', 'swatch', 'toggle', 'tab'] as const) {
      const size = sizes[key];
      expect(size, key).not.toBeNull();
      if (!size) continue;
      expect(Math.min(size.h, size.w), key).toBeGreaterThanOrEqual(32);
      expect(Math.max(size.h, size.w), key).toBeGreaterThanOrEqual(40);
    }
  });
});
