import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

interface RqBridge {
  ready?: boolean;
  preset?: string | null;
  mode?: string;
  topic?: string;
  stepIndex?: number;
  time?: number;
  paused?: boolean;
  beta?: number | null;
  gamma?: number | null;
  labPeriodSec?: number | null;
  restPeriodSec?: number | null;
  properTimeSec?: number | null;
  twinEarthYears?: number | null;
  twinTravelerYears?: number | null;
  twinSmoothTravelerYears?: number | null;
  twinSimultaneousY?: number | null;
  phase?: number | null;
  dopplerFactor?: number | null;
  shiftedLineNm?: number | null;
  labLengthM?: number | null;
  transverseLengthM?: number | null;
  probeLabBeta?: number | null;
  kineticEnergyEv?: number | null;
  totalHits?: number | null;
  dotCount?: number | null;
  measuredVisibility?: number | null;
  fringeSpacingM?: number | null;
  measuredFringeSpacingM?: number | null;
  detector?: boolean | null;
  boxE1?: number | null;
  boxEn?: number | null;
  boxNodes?: number | null;
  beatPeriodSec?: number | null;
  transmissionExact?: number | null;
  kappaPerM?: number | null;
  orbitalLabel?: string | null;
  orbitalMeanRA0?: number | null;
  orbitalFractionInsideA0?: number | null;
  orbitalGenerationMs?: number | null;
  orbitalCacheHit?: boolean | null;
  balmerSelectedNm?: number | null;
  photoEmitting?: boolean | null;
  photoKMaxEv?: number | null;
  uncertaintyProductJ?: number | null;
  uncertaintyMinJ?: number | null;
}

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

async function bridge(page: Page): Promise<RqBridge | null> {
  return page.evaluate(() => (window as unknown as { __physiaRq?: RqBridge }).__physiaRq ?? null);
}

async function setRange(page: Page, testId: string, value: number) {
  await page.locator(`[data-testid="${testId}"]`).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(v));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function waitRqReady(page: Page, preset?: string) {
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 60_000 });
  await page.waitForFunction(
    (expected) => {
      const b = (window as unknown as { __physiaRq?: RqBridge }).__physiaRq;
      return Boolean(b?.ready) && (!expected || b?.preset === expected);
    },
    preset ?? null,
    { timeout: 30_000 },
  );
  await openPanel(page, 'rq', 'left');
  await openPanel(page, 'rq', 'inspector');
  await openPanel(page, 'rq', 'tools');
}

async function openRqScreenshot(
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
  params.set('lab', 'rq');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}#/play`);
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 90_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return errors;
}

const SCENES: readonly {
  readonly scene: string;
  readonly file: string;
  readonly preset: string;
  readonly mode: string;
  readonly topic: string;
}[] = [
  {
    scene: 'rq-light-clock',
    file: 'light-clock',
    preset: 'light-clock',
    mode: 'relativity',
    topic: 'light-clock',
  },
  {
    scene: 'rq-twin',
    file: 'twin',
    preset: 'twin-journey',
    mode: 'relativity',
    topic: 'twin',
  },
  {
    scene: 'rq-slit',
    file: 'slit',
    preset: 'double-slit-buildup',
    mode: 'quantum',
    topic: 'slit',
  },
  {
    scene: 'rq-orbital',
    file: 'orbital',
    preset: 'orbital-shapes',
    mode: 'quantum',
    topic: 'orbital',
  },
];

const FIXTURES: readonly { readonly tier: Tier; readonly locale: Locale; readonly theme: Theme }[] =
  [
    { tier: 'low', locale: 'en', theme: 'light' },
    { tier: 'high', locale: 'en', theme: 'light' },
    { tier: 'low', locale: 'fa', theme: 'dark' },
    { tier: 'high', locale: 'fa', theme: 'dark' },
  ];

test.describe('stage 10 relativity & quantum screenshots', () => {
  for (const scene of SCENES) {
    for (const fixture of FIXTURES) {
      test(`rq-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const errors = await openRqScreenshot(page, {
          scene: scene.scene,
          tier: fixture.tier,
          locale: fixture.locale,
          theme: fixture.theme,
        });
        expect(errors).toEqual([]);
        const b = await bridge(page);
        expect(b?.ready).toBe(true);
        expect(b?.preset).toBe(scene.preset);
        expect(b?.mode).toBe(scene.mode);
        expect(b?.topic).toBe(scene.topic);
        await openPanel(page, 'rq', 'left');
        await openPanel(page, 'rq', 'inspector');
        await openPanel(page, 'rq', 'tools');
        await expect(page.locator('[data-testid="rq-badge"]')).toBeVisible();
        await expect(page.locator('[data-testid="rq-mode-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="rq-experiment-card"]')).toBeVisible();
        await expect(page.locator('[data-testid="rq-inspector"]')).toBeVisible();
        await expect(page.locator('[data-testid="rq-model-note"]')).toBeVisible();
        await expect(page.locator('[data-testid="rq-loading"]')).toHaveCount(0);
        if (scene.scene === 'rq-light-clock') {
          await expect(page.locator('[data-testid="rq-rel-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="rq-read-gamma"]')).toContainText(
            /[1۱][.,٫][6۶][6۶]/,
          );
          expect(b?.gamma ?? 0).toBeCloseTo(1.6667, 3);
          expect((b?.labPeriodSec ?? 0) / (b?.restPeriodSec ?? 1)).toBeCloseTo(1.6667, 3);
          expect(b?.properTimeSec ?? 0).toBeGreaterThan(0);
        } else if (scene.scene === 'rq-twin') {
          await expect(page.locator('[data-testid="rq-minkowski"]')).toBeVisible();
          await expect(page.locator('[data-testid="rq-journey-summary"]')).toBeVisible();
          expect(b?.phase ?? 0).toBeCloseTo(0.5, 2);
          expect(b?.twinEarthYears ?? 0).toBeCloseTo(5, 1);
          expect(b?.twinTravelerYears ?? 0).toBeCloseTo(3, 1);
        } else if (scene.scene === 'rq-slit') {
          await expect(page.locator('[data-testid="rq-slit-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="rq-read-fringe"]')).toContainText(/[2۲]/);
          expect(b?.totalHits ?? 0).toBeGreaterThan(1000);
          expect(b?.dotCount ?? 0).toBeGreaterThan(1000);
          expect(b?.fringeSpacingM ?? 0).toBeCloseTo(0.002, 5);
          expect(b?.measuredVisibility ?? 0).toBeGreaterThan(0.2);
        } else {
          await expect(page.locator('[data-testid="rq-orbital-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="rq-orbital-desc"]')).toBeVisible();
          expect(b?.orbitalLabel).toBe('2p_z');
          expect(b?.orbitalMeanRA0 ?? 0).toBeGreaterThan(4.5);
          expect(b?.orbitalMeanRA0 ?? 0).toBeLessThan(5.5);
          expect(b?.orbitalFractionInsideA0 ?? 1).toBeLessThan(0.15);
        }
        await expect(page).toHaveScreenshot(
          `rq-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
          { fullPage: false },
        );
      });
    }
  }
});

test.describe('stage 10 relativity & quantum interactions', () => {
  test('keyboard-only twin journey: play/pause, phase scrub reaches 10 y vs 6 y, smooth-turn toggle, CSV', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=rq&preset=twin-journey#/play');
    await waitRqReady(page, 'twin-journey');
    const stage = page.locator('[data-testid="rq-stage"]');
    await stage.focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await bridge(page))?.stepIndex ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(5);
    await stage.focus();
    await page.keyboard.press('Space');
    await expect.poll(async () => (await bridge(page))?.paused ?? false).toBe(true);
    const phaseSlider = page.locator('[data-testid="rq-phase"]');
    await phaseSlider.focus();
    await page.keyboard.press('End');
    await expect(page.locator('[data-testid="rq-read-earth-years"]')).toContainText('10');
    await expect(page.locator('[data-testid="rq-read-traveler-years"]')).toContainText('6');
    expect((await bridge(page))?.twinEarthYears ?? 0).toBeCloseTo(10, 1);
    expect((await bridge(page))?.twinTravelerYears ?? 0).toBeCloseTo(6, 1);
    await expect(page.locator('[data-testid="rq-journey-summary"]')).toContainText('6');
    await expect(page.locator('[data-testid="rq-journey-summary"]')).toContainText('10');
    const smooth = page.locator('[data-testid="rq-smooth-turn"]');
    await smooth.focus();
    await page.keyboard.press('Enter');
    await expect(smooth).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(smooth).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-testid="rq-advanced-toggle"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="rq-beta-max-note"]')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="rq-csv"]').focus();
    await page.keyboard.press('Enter');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.csv');
    await page.locator('[data-testid="rq-presets-dock"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="rq-preset-dialog"] [data-preset-id]')).toHaveCount(14);
    expect(errors).toEqual([]);
  });

  test('keyboard-only slit experiment: buildup, detector kills fringes, invalid d≤λ warning, step', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=rq&preset=double-slit-buildup#/play');
    await waitRqReady(page, 'double-slit-buildup');
    await expect(page.locator('[data-testid="rq-read-fringe"]')).toContainText(/2[.,٫]?0*/);
    const stage = page.locator('[data-testid="rq-stage"]');
    await stage.focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await bridge(page))?.totalHits ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(300);
    await stage.focus();
    await page.keyboard.press('Space');
    await expect.poll(async () => (await bridge(page))?.paused ?? false).toBe(true);
    const beforeHits = (await bridge(page))?.totalHits ?? 0;
    await page.locator('[data-testid="rq-step"]').focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await bridge(page))?.totalHits ?? 0).toBeGreaterThan(beforeHits);
    const detector = page.locator('[data-testid="rq-detector-toggle"]');
    await detector.focus();
    await page.keyboard.press('Enter');
    await expect(detector).toContainText('Detector ON');
    await expect.poll(async () => (await bridge(page))?.totalHits ?? -1).toBe(0);
    await expect(page.locator('[data-testid="rq-detector-note"]')).toBeVisible();
    await setRange(page, 'rq-slit-speed', 600);
    await stage.focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await bridge(page))?.totalHits ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(200);
    await stage.focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await bridge(page))?.measuredVisibility ?? 1, { timeout: 15_000 })
      .toBeLessThan(0.35);
    await page.locator('[data-testid="rq-advanced-toggle"]').click();
    await page.locator('[data-testid="rq-extreme-slits"]').click();
    await expect(page.locator('[data-testid="rq-no-fringe"]')).toBeVisible();
    await setRange(page, 'rq-slit-lambda', 500);
    await expect(page.locator('[data-testid="rq-orbital-desc"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('topic coverage: length, velocity, Doppler, energy, box, tunneling, orbital, Balmer, photoelectric, uncertainty', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=rq#/play');
    await waitRqReady(page, 'light-clock');
    // length
    await page.locator('[data-testid="rq-topic-length"]').click();
    await waitRqReady(page, 'length-both-frames');
    expect((await bridge(page))?.labLengthM ?? 0).toBeCloseTo(60, 1);
    expect((await bridge(page))?.transverseLengthM ?? 0).toBeCloseTo(100, 1);
    // velocity
    await page.locator('[data-testid="rq-topic-velocity"]').click();
    await waitRqReady(page, 'velocity-addition');
    expect((await bridge(page))?.probeLabBeta ?? 0).toBeCloseTo(0.8, 3);
    // doppler
    await page.locator('[data-testid="rq-topic-doppler"]').click();
    await waitRqReady(page, 'doppler-spectrum');
    expect((await bridge(page))?.dopplerFactor ?? 0).toBeCloseTo(2, 3);
    await page.locator('[data-testid="rq-recede"]').click();
    await expect.poll(async () => (await bridge(page))?.dopplerFactor ?? 0).toBeCloseTo(0.5, 3);
    // energy
    await page.locator('[data-testid="rq-topic-energy"]').click();
    await waitRqReady(page, 'energy-cost');
    expect((await bridge(page))?.kineticEnergyEv ?? 0).toBeCloseTo(3.11e6, -4);
    // box
    await page.locator('[data-testid="rq-topic-box"]').click();
    await waitRqReady(page, 'box-levels');
    await setRange(page, 'rq-box-n', 3);
    await expect.poll(async () => (await bridge(page))?.boxEn ?? 0).toBeCloseTo(3.384, 2);
    expect((await bridge(page))?.boxNodes).toBe(2);
    expect(((await bridge(page))?.beatPeriodSec ?? 0) * 1e15).toBeCloseTo(3.67, 1);
    // tunneling
    await page.locator('[data-testid="rq-topic-tunneling"]').click();
    await waitRqReady(page, 'tunneling-stm');
    await expect(page.locator('[data-testid="rq-read-t-approx"]')).toContainText(/5[.,٫]9/);
    await expect(page.locator('[data-testid="rq-read-t-exact"]')).toContainText(/2[.,٫]3/);
    expect(((await bridge(page))?.kappaPerM ?? 0) / 1e9).toBeCloseTo(5.12, 1);
    await setRange(page, 'rq-tunnel-width', 1);
    await expect.poll(async () => (await bridge(page))?.transmissionExact ?? 0).toBeLessThan(2e-4);
    // orbital state switch 1s
    await page.locator('[data-testid="rq-topic-orbital"]').click();
    await waitRqReady(page, 'orbital-shapes');
    await page.locator('[data-testid="rq-orbital-state-1s"]').click();
    await expect.poll(async () => (await bridge(page))?.orbitalLabel ?? '').toBe('1s');
    const mean1s = (await bridge(page))?.orbitalMeanRA0 ?? 0;
    expect(mean1s).toBeGreaterThan(1.42);
    expect(mean1s).toBeLessThan(1.58);
    // balmer
    await page.locator('[data-testid="rq-topic-balmer"]').click();
    await waitRqReady(page, 'balmer-lines');
    const balmerNm = (await bridge(page))?.balmerSelectedNm ?? 0;
    expect(Math.abs(balmerNm - 656.3)).toBeLessThan(0.5);
    // photoelectric
    await page.locator('[data-testid="rq-topic-photoelectric"]').click();
    await waitRqReady(page, 'photoelectric');
    expect((await bridge(page))?.photoEmitting).toBe(true);
    expect((await bridge(page))?.photoKMaxEv ?? 0).toBeCloseTo(0.66, 2);
    await setRange(page, 'rq-photo-lambda', 400);
    await expect.poll(async () => (await bridge(page))?.photoEmitting).toBe(false);
    await setRange(page, 'rq-photo-intensity', 1);
    expect((await bridge(page))?.photoEmitting).toBe(false);
    // uncertainty
    await page.locator('[data-testid="rq-topic-uncertainty"]').click();
    await waitRqReady(page, 'uncertainty-squeeze');
    const u = await bridge(page);
    expect((u?.uncertaintyProductJ ?? 0) / (u?.uncertaintyMinJ ?? 1)).toBeCloseTo(1, 3);
    await setRange(page, 'rq-sigma-x', 20);
    await expect
      .poll(async () => (await bridge(page))?.uncertaintyProductJ ?? 0)
      .toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
});
