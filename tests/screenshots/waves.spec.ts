import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

async function openWaveScreenshot(
  page: Page,
  options: {
    readonly scene: string;
    readonly tier: Tier;
    readonly locale: Locale;
    readonly theme: Theme;
  },
) {
  const params = new URLSearchParams();
  params.set('screenshot', options.scene);
  params.set('tier', options.tier);
  params.set('locale', options.locale);
  params.set('theme', options.theme);
  params.set('lab', 'waves');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 150_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return errors;
}

const SCENES: readonly {
  readonly scene: string;
  readonly file: string;
  readonly preset: string;
  readonly mode: string;
}[] = [
  { scene: 'wave-tank', file: 'tank', preset: 'double-slit-tank', mode: 'ripple' },
  { scene: 'wave-bench', file: 'bench', preset: 'lens-bench', mode: 'optics' },
  { scene: 'wave-prism', file: 'prism', preset: 'prism-rainbow', mode: 'optics' },
];

const FIXTURES: readonly { readonly tier: Tier; readonly locale: Locale; readonly theme: Theme }[] =
  [
    { tier: 'low', locale: 'en', theme: 'light' },
    { tier: 'high', locale: 'en', theme: 'light' },
    { tier: 'low', locale: 'fa', theme: 'dark' },
    { tier: 'high', locale: 'fa', theme: 'dark' },
  ];

test.describe('stage 07 waves screenshots', () => {
  for (const scene of SCENES) {
    for (const fixture of FIXTURES) {
      test(`wave-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
        page,
      }) => {
        test.setTimeout(240_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const errors = await openWaveScreenshot(page, {
          scene: scene.scene,
          tier: fixture.tier,
          locale: fixture.locale,
          theme: fixture.theme,
        });
        expect(errors).toEqual([]);
        const bridge = await page.evaluate(() => {
          const b = (
            window as unknown as {
              __physiaWave?: {
                ready: boolean;
                preset: string;
                mode: string;
                stepIndex: number;
                fringeSpacing: number | null;
              };
            }
          ).__physiaWave;
          return b
            ? {
                ready: b.ready,
                preset: b.preset,
                mode: b.mode,
                stepIndex: b.stepIndex,
                fringe: b.fringeSpacing,
              }
            : null;
        });
        expect(bridge?.ready).toBe(true);
        expect(bridge?.preset).toBe(scene.preset);
        expect(bridge?.mode).toBe(scene.mode);
        expect(bridge?.stepIndex).toBeGreaterThan(0);
        await openPanel(page, 'waves', 'left');
        await openPanel(page, 'waves', 'tools');
        await expect(page.locator('[data-testid="wave-badge"]')).toBeVisible();
        await expect(page.locator('[data-testid="wave-mode-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="wave-experiment-card"]')).toBeVisible();
        await expect(page.locator('[data-testid="wave-inspector-card"]')).toBeVisible();
        await expect(page.locator('[data-testid="wave-loading"]')).toHaveCount(0);
        if (scene.scene === 'wave-tank') {
          await expect(page.locator('[data-testid="wave-view-bar"]')).toBeVisible();
          await expect(page.locator('[data-testid="wave-legend"]')).toBeVisible();
          await expect(page.locator('[data-testid="wave-fringe-measured"]')).toContainText(
            /0[.,٫]4|۰[.,٫]۴/,
          );
          await expect(page.locator('[data-testid="wave-fringe-error"]')).not.toContainText('—');
          await expect(page.locator('[data-testid="wave-probe-graph"]')).toBeVisible();
          expect(bridge?.fringe).not.toBeNull();
          if (bridge?.fringe !== null && bridge?.fringe !== undefined) {
            expect(Math.abs(bridge.fringe - 0.4) / 0.4).toBeLessThan(0.05);
          }
        } else if (scene.scene === 'wave-bench') {
          await expect(page.locator('[data-testid="wave-lens-di-formula"]')).toContainText(/15|۱۵/);
          await expect(page.locator('[data-testid="wave-lens-kind"]')).toBeVisible();
          await expect(page.locator('[data-testid="wave-lens-table"]')).toBeVisible();
        } else {
          await expect(page.locator('[data-testid="wave-prism-red"]')).not.toContainText('—');
          await expect(page.locator('[data-testid="wave-prism-blue"]')).not.toContainText('—');
          await expect(page.locator('[data-testid="wave-prism-order"]')).toContainText(
            /red|least|کمتر|سرخ/i,
          );
        }
        await expect(page).toHaveScreenshot(
          `wave-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
          { fullPage: false },
        );
      });
    }
  }
});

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
          persianDigits: true,
          colorBlindPalette: false,
          showPerfMeter: false,
        }),
      );
    }
  });
}

async function waitWaveReady(page: Page, preset?: string) {
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 150_000 });
  await page.waitForFunction(
    (expected) => {
      const b = (window as unknown as { __physiaWave?: { ready?: boolean; preset?: string } })
        .__physiaWave;
      return Boolean(b?.ready) && (!expected || b?.preset === expected);
    },
    preset ?? null,
    { timeout: 60_000 },
  );
  await openPanel(page, 'waves', 'left');
  await openPanel(page, 'waves', 'tools');
}

test.describe('stage 07 waves interactions', () => {
  test('guided first interference: enable second pebble, lock phase, play, verify fringe spacing', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=waves#/play');
    await waitWaveReady(page, 'guided');
    const clickGuidedAction = async () => {
      const button = page.locator('[data-testid="wave-guided-action"]');
      await expect(button).toBeVisible();
      await expect(button).toBeEnabled();
      await button.evaluate((el) => (el as HTMLButtonElement).click());
    };
    await expect(page.locator('[data-testid="wave-guided-title"]')).toContainText(
      'Turn on the second pebble',
    );
    await clickGuidedAction();
    await expect(page.locator('[data-testid="wave-guided-title"]')).toContainText(
      'Lock their phase together',
    );
    await clickGuidedAction();
    await expect(page.locator('[data-testid="wave-guided-title"]')).toContainText(
      'Press Play and let ripples build',
    );
    await clickGuidedAction();
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaWave?: { guidedStep?: number } }).__physiaWave
                ?.guidedStep ?? 0,
          ),
        { timeout: 150_000 },
      )
      .toBeGreaterThanOrEqual(4);
    await expect(page.locator('[data-testid="wave-guided-title"]')).toContainText(
      'Check Δy against λL/d',
    );
    await expect(page.locator('[data-testid="wave-guided-action"]')).toBeVisible();
    await clickGuidedAction();
    await expect(page.locator('[data-testid="wave-guided-complete"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.locator('[data-testid="wave-guided-verified"]')).toContainText(
      'verified within 5%',
    );
    const state = await page.evaluate(
      () =>
        (
          window as unknown as {
            __physiaWave?: { guidedStep?: number; fringeSpacing?: number | null };
          }
        ).__physiaWave,
    );
    expect(state?.guidedStep).toBe(5);
    expect(state?.fringeSpacing).not.toBeNull();
    if (state?.fringeSpacing !== null && state?.fringeSpacing !== undefined) {
      expect(Math.abs(state.fringeSpacing - 0.4) / 0.4).toBeLessThan(0.05);
    }
    expect(errors).toEqual([]);
  });

  test('lens bench: drag lens through focal point flips real image to virtual upright', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=waves&preset=lens-bench#/play');
    await waitWaveReady(page, 'lens-bench');
    await expect(page.locator('[data-testid="wave-lens-kind"]')).toContainText('Real inverted');
    const before = await page.evaluate(
      () =>
        (
          window as unknown as {
            __physiaWave?: {
              lensXM?: number | null;
              lensScreen?: { x: number; y: number } | null;
            };
          }
        ).__physiaWave,
    );
    expect(before?.lensXM ?? 0).toBeGreaterThan(0.2);
    expect(before?.lensScreen).not.toBeNull();
    const from = before!.lensScreen!;
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 200, from.y, { steps: 12 });
    await page.mouse.up();
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaWave?: { lensXM?: number | null } }).__physiaWave
                ?.lensXM ?? 1,
          ),
        { timeout: 30_000 },
      )
      .toBeLessThan(0.1);
    await expect(page.locator('[data-testid="wave-lens-kind"]')).toContainText('Virtual upright');
    await expect(page.locator('[data-testid="wave-lens-m-formula"]')).toContainText(/[+-−]?\d/);
    expect(errors).toEqual([]);
  });

  test('keyboard-only experiment 5 (lens bench): Space play/pause and lens slider keyboard edits', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=waves&preset=lens-bench#/play');
    await waitWaveReady(page, 'lens-bench');
    await page.locator('[data-testid="wave-stage"]').focus();
    await page.keyboard.press('Space');
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaWave?: { paused?: boolean } }).__physiaWave?.paused,
          ),
        { timeout: 15_000 },
      )
      .toBe(false);
    await page.keyboard.press('Space');
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaWave?: { paused?: boolean } }).__physiaWave?.paused,
          ),
        { timeout: 15_000 },
      )
      .toBe(true);
    const slider = page.locator('[data-testid="wave-lens-x"]');
    await slider.scrollIntoViewIfNeeded();
    await slider.focus();
    await expect(slider).toBeFocused();
    await slider.press('Home');
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaWave?: { lensXM?: number | null } }).__physiaWave
                ?.lensXM ?? 1,
          ),
        { timeout: 30_000 },
      )
      .toBeLessThan(0.08);
    await expect(page.locator('[data-testid="wave-lens-kind"]')).toContainText('Virtual upright');
    await slider.press('End');
    await expect
      .poll(
        async () =>
          page.evaluate(
            () =>
              (window as unknown as { __physiaWave?: { lensXM?: number | null } }).__physiaWave
                ?.lensXM ?? 0,
          ),
        { timeout: 30_000 },
      )
      .toBeGreaterThan(0.35);
    await expect(page.locator('[data-testid="wave-lens-kind"]')).toContainText('Real inverted');
    expect(errors).toEqual([]);
  });

  test('audio gesture/mute flow (mocked AudioContext): no autoplay, guard, mute persists, Space/visibility stop', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    await page.addInitScript(() => {
      const mock = {
        created: 0,
        oscillators: 0,
        stops: 0,
        closes: 0,
        gainValue: 0,
        lastFrequency: 0,
      };
      (window as unknown as { __audioMock?: typeof mock }).__audioMock = mock;
      class MockOscillator {
        type = 'sine';
        frequency = {
          value: 440,
          setValueAtTime: (v: number) => {
            this.frequency.value = v;
            mock.lastFrequency = v;
          },
        };
        connect() {}
        disconnect() {}
        start() {}
        stop() {
          mock.stops += 1;
        }
      }
      class MockGain {
        gain = {
          value: 0,
          setValueAtTime: (v: number) => {
            this.gain.value = v;
          },
        };
        connect() {}
        disconnect() {}
      }
      class MockAudioContext {
        currentTime = 0;
        destination = {};
        constructor() {
          mock.created += 1;
        }
        createOscillator() {
          mock.oscillators += 1;
          return new MockOscillator();
        }
        createGain() {
          const g = new MockGain();
          const origConnect = g.connect.bind(g);
          g.connect = (dest: unknown) => {
            origConnect(dest as never);
            mock.gainValue = g.gain.value;
          };
          return g;
        }
        close() {
          mock.closes += 1;
          return Promise.resolve();
        }
      }
      (window as unknown as { AudioContext?: unknown }).AudioContext = MockAudioContext;
      window.localStorage.removeItem('physia.waves.muted.v1');
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=waves&preset=doppler-passby#/play');
    await waitWaveReady(page, 'doppler-passby');
    const mockState = () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              __audioMock?: {
                created: number;
                oscillators: number;
                stops: number;
                closes: number;
                gainValue: number;
              };
            }
          ).__audioMock,
      );
    // No autoplay before any gesture.
    expect((await mockState())?.created).toBe(0);
    await page.locator('[data-testid="wave-tool-audio"]').click();
    await expect
      .poll(async () => (await mockState())?.oscillators ?? 0, { timeout: 15_000 })
      .toBe(1);
    const started = await mockState();
    expect(started?.gainValue).toBeGreaterThan(0);
    expect(started?.gainValue).toBeLessThanOrEqual(0.15);
    const mutedAfterStart = await page.evaluate(() =>
      window.localStorage.getItem('physia.waves.muted.v1'),
    );
    expect(mutedAfterStart).toBe('0');
    await expect(page.locator('[data-testid="wave-audio-state"]')).toContainText('on');
    // Mute stops the oscillator and persists.
    await page.locator('[data-testid="wave-tool-audio"]').click();
    await expect
      .poll(async () => (await mockState())?.stops ?? 0, { timeout: 15_000 })
      .toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => window.localStorage.getItem('physia.waves.muted.v1'))).toBe(
      '1',
    );
    await expect(page.locator('[data-testid="wave-audio-state"]')).toContainText('muted');
    // Restart, then Space on the stage stops audio immediately.
    await page.locator('[data-testid="wave-tool-audio"]').click();
    await expect
      .poll(async () => (await mockState())?.oscillators ?? 0, { timeout: 15_000 })
      .toBe(2);
    await page.locator('[data-testid="wave-stage"]').focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await mockState())?.closes ?? 0, { timeout: 15_000 })
      .toBeGreaterThanOrEqual(2);
    await expect(page.locator('[data-testid="wave-audio-state"]')).not.toContainText('on');
    expect(errors).toEqual([]);
  });
});
