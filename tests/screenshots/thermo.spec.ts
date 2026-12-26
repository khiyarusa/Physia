import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

interface ThermoBridge {
  ready?: boolean;
  preset?: string;
  mode?: string;
  stepIndex?: number;
  time?: number;
  paused?: boolean;
  guidedStep?: number;
  pressureMeasured?: number | null;
  pressureIdeal?: number | null;
  temperatureK?: number | null;
  volumeM3?: number | null;
  cycleEfficiency?: number | null;
  cycleKind?: string | null;
  secondLawOk?: boolean | null;
  conductionRateW?: number | null;
  radiationPowerW?: number | null;
  phaseTempC?: number | null;
  phaseEnergyJ?: number | null;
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

async function bridge(page: Page): Promise<ThermoBridge | null> {
  return page.evaluate(
    () => (window as unknown as { __physiaThermo?: ThermoBridge }).__physiaThermo ?? null,
  );
}

async function setRange(page: Page, testId: string, value: number) {
  await page.locator(`[data-testid="${testId}"]`).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(v));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function waitThermoReady(page: Page, preset?: string) {
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 60_000 });
  await page.waitForFunction(
    (expected) => {
      const b = (window as unknown as { __physiaThermo?: ThermoBridge }).__physiaThermo;
      return Boolean(b?.ready) && (!expected || b?.preset === expected);
    },
    preset ?? null,
    { timeout: 30_000 },
  );
  await openPanel(page, 'thermo', 'left');
  await openPanel(page, 'thermo', 'inspector');
  await openPanel(page, 'thermo', 'tools');
}

async function openThermoScreenshot(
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
  params.set('lab', 'thermo');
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
}[] = [
  { scene: 'thermo-gas', file: 'gas', preset: 'speed-distribution', mode: 'gas' },
  { scene: 'thermo-cycle', file: 'cycle', preset: 'carnot-bound', mode: 'cycles' },
  {
    scene: 'thermo-conduction',
    file: 'conduction',
    preset: 'conduction-melt-race',
    mode: 'conduction',
  },
  { scene: 'thermo-phase', file: 'phase', preset: 'ice-to-steam', mode: 'phase' },
];

const FIXTURES: readonly { readonly tier: Tier; readonly locale: Locale; readonly theme: Theme }[] =
  [
    { tier: 'low', locale: 'en', theme: 'light' },
    { tier: 'high', locale: 'en', theme: 'light' },
    { tier: 'low', locale: 'fa', theme: 'dark' },
    { tier: 'high', locale: 'fa', theme: 'dark' },
  ];

test.describe('stage 09 thermodynamics screenshots', () => {
  for (const scene of SCENES) {
    for (const fixture of FIXTURES) {
      test(`thermo-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const errors = await openThermoScreenshot(page, {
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
        await openPanel(page, 'thermo', 'left');
        await openPanel(page, 'thermo', 'inspector');
        await openPanel(page, 'thermo', 'tools');
        await expect(page.locator('[data-testid="thermo-badge"]')).toBeVisible();
        await expect(page.locator('[data-testid="thermo-mode-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="thermo-experiment-card"]')).toBeVisible();
        await expect(page.locator('[data-testid="thermo-inspector"]')).toBeVisible();
        await expect(page.locator('[data-testid="thermo-model-note"]')).toBeVisible();
        await expect(page.locator('[data-testid="thermo-loading"]')).toHaveCount(0);
        if (scene.scene === 'thermo-gas') {
          await expect(page.locator('[data-testid="thermo-gas-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="thermo-gas-pmeasured"]')).not.toContainText('—');
          await expect(page.locator('[data-testid="thermo-gas-agreement"]')).not.toContainText(
            '0%',
          );
          expect(b?.pressureMeasured ?? 0).toBeGreaterThan(5e4);
        } else if (scene.scene === 'thermo-cycle') {
          await expect(page.locator('[data-testid="thermo-cycle-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="thermo-cycle-audit"]')).toBeVisible();
          expect(b?.secondLawOk).toBe(true);
        } else if (scene.scene === 'thermo-conduction') {
          await expect(page.locator('[data-testid="thermo-conduction-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="thermo-conduction-rate"]')).toContainText(
            /[8۸][.,٫][0۰]/,
          );
        } else {
          await expect(page.locator('[data-testid="thermo-phase-readouts"]')).toBeVisible();
          await expect(page.locator('[data-testid="thermo-phase-segment"]')).toBeVisible();
          expect(b?.phaseTempC ?? 0).toBeGreaterThan(50);
        }
        await expect(page).toHaveScreenshot(
          `thermo-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
          { fullPage: false },
        );
      });
    }
  }
});

test.describe('stage 09 thermodynamics interactions', () => {
  test('guided Boyle squeeze keyboard-only: record, halve volume, play, verify P doubles', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=thermo#/play');
    await waitThermoReady(page, 'guided');
    await expect(page.locator('[data-testid="thermo-guided-title"]')).toContainText('Record');
    const action = page.locator('[data-testid="thermo-guided-action"]');
    await action.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="thermo-guided-title"]')).toContainText('Halve');
    await action.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="thermo-guided-title"]')).toContainText('Verify', {
      timeout: 30_000,
    });
    await action.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="thermo-guided-complete"]')).toBeVisible({
      timeout: 30_000,
    });
    const b = await bridge(page);
    expect(b?.guidedStep).toBe(4);
    expect(Math.abs((b?.volumeM3 ?? 0) / 0.02494 - 0.5)).toBeLessThan(0.03);
    expect(Math.abs((b?.temperatureK ?? 0) - 300) / 300).toBeLessThan(0.03);
    expect((b?.pressureMeasured ?? 0) / (b?.pressureIdeal ?? 1)).toBeGreaterThan(0.85);
    expect(errors).toEqual([]);
  });

  test('gas controls: species race H2, free expansion, histogram graph, CSV export, Space pause', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=thermo&preset=speed-distribution#/play');
    await waitThermoReady(page, 'speed-distribution');
    const vO2 = await page.locator('[data-testid="thermo-gas-vrms"]').textContent();
    expect(vO2).toMatch(/48[0-9]/);
    await page.locator('[data-testid="thermo-species-H2"]').click();
    await expect
      .poll(async () => page.locator('[data-testid="thermo-gas-vrms"]').textContent(), {
        timeout: 15_000,
      })
      .toMatch(/[1۱]?[.,٫]?9[0-9۰-۹][0-9۰-۹]/);
    await page.locator('[data-testid="thermo-play-pause"]').click();
    await expect
      .poll(async () => (await bridge(page))?.stepIndex ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(10);
    await page.locator('[data-testid="thermo-play-pause"]').click();
    await expect(page.locator('[data-testid="thermo-gas-graph"]')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="thermo-csv"]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.csv');
    await page.locator('[data-testid="thermo-stage"]').focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await bridge(page))?.paused ?? true, { timeout: 15_000 })
      .toBe(false);
    await page.locator('[data-testid="thermo-stage"]').focus();
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await bridge(page))?.paused ?? false, { timeout: 15_000 })
      .toBe(true);
    await page.locator('[data-testid="thermo-presets-dock"]').click();
    await expect(page.locator('[data-testid="thermo-preset-dialog"] [data-preset-id]')).toHaveCount(
      13,
    );
    await page.locator('[data-testid="thermo-preset-free-expansion"]').click();
    await waitThermoReady(page, 'free-expansion');
    const beforeV = (await bridge(page))?.volumeM3 ?? 0;
    await page.locator('[data-testid="thermo-free-expansion"]').click();
    await expect
      .poll(async () => (await bridge(page))?.volumeM3 ?? 0, { timeout: 15_000 })
      .toBeGreaterThan(beforeV * 1.7);
    expect(errors).toEqual([]);
  });

  test('cycles: Carnot 50%, Otto 56.5/60.2%, Stirling regenerator loss, fridge COP, audit', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=thermo&preset=carnot-bound#/play');
    await waitThermoReady(page, 'carnot-bound');
    await expect(page.locator('[data-testid="thermo-cycle-efficiency"]')).toContainText('50');
    await expect(page.locator('[data-testid="thermo-cycle-audit"]')).toContainText('passes');
    await expect(page.locator('[data-testid="thermo-leg-0"]')).toBeVisible();
    await page.locator('[data-testid="thermo-cycle-otto"]').click();
    await setRange(page, 'thermo-cycle-compression', 8);
    await expect(page.locator('[data-testid="thermo-cycle-efficiency"]')).toContainText(/56[.,٫]/);
    await setRange(page, 'thermo-cycle-compression', 10);
    await expect(page.locator('[data-testid="thermo-cycle-efficiency"]')).toContainText(/60[.,٫]/);
    await page.locator('[data-testid="thermo-cycle-stirling"]').click();
    await expect(page.locator('[data-testid="thermo-cycle-efficiency"]')).toContainText(/4[0-9]/);
    await setRange(page, 'thermo-cycle-regenerator', 1);
    await expect(page.locator('[data-testid="thermo-cycle-efficiency"]')).toContainText('50');
    await page.locator('[data-testid="thermo-presets-dock"]').click();
    await page.locator('[data-testid="thermo-preset-fridge-cop"]').click();
    await waitThermoReady(page, 'fridge-cop');
    await expect(page.locator('[data-testid="thermo-cycle-cop"]')).toContainText(/9[.,٫]/);
    await page.locator('[data-testid="thermo-play-pause"]').click();
    await expect
      .poll(async () => (await bridge(page))?.stepIndex ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(10);
    await page.locator('[data-testid="thermo-play-pause"]').click();
    expect(errors).toEqual([]);
  });

  test('conduction: copper 8.02 W, wood 0.003 W, 400-node stability substeps, reset', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=thermo&preset=conduction-melt-race#/play');
    await waitThermoReady(page, 'conduction-melt-race');
    await expect(page.locator('[data-testid="thermo-conduction-rate"]')).toContainText('8.02');
    await page.locator('[data-testid="thermo-material-wood"]').click();
    await expect(page.locator('[data-testid="thermo-conduction-rate"]')).toContainText(
      /^0\b|0 °C|۰/,
    );
    await expect(page.locator('[data-testid="thermo-conduction-alpha"]')).not.toContainText('1.16');
    await page.locator('[data-testid="thermo-material-copper"]').click();
    await page.locator('[data-testid="thermo-advanced-toggle"]').click();
    const nodes = page.locator('[data-testid="thermo-cond-nodes"]');
    await nodes.focus();
    await nodes.press('End');
    await expect(page.locator('[data-testid="thermo-cond-nodes"]')).toHaveValue('400');
    await page.locator('[data-testid="thermo-step"]').click();
    await expect
      .poll(
        async () =>
          Number(await page.locator('[data-testid="thermo-conduction-substeps"]').textContent()),
        {
          timeout: 15_000,
        },
      )
      .toBeGreaterThan(1);
    await page.locator('[data-testid="thermo-conduction-reset"]').click();
    await expect(page.locator('[data-testid="thermo-conduction-linear"]')).toContainText(
      /^0\b|0 K|۰/,
    );
    expect(errors).toEqual([]);
  });

  test('radiation: Stefan power ≈94 W, Wien 7.2 µm, false colour, cooling mode decays', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=thermo&preset=radiation-wien#/play');
    await waitThermoReady(page, 'radiation-wien');
    await page.locator('[data-testid="thermo-mode-radiation"]').scrollIntoViewIfNeeded();
    await expect(page.locator('[data-testid="thermo-rad-power"]')).toContainText(/9[34]/);
    await expect(page.locator('[data-testid="thermo-rad-wien"]')).toContainText(/7[.,٫]24/);
    await page.locator('[data-testid="thermo-mode-radiation"]').click();
    await waitThermoReady(page, 'radiation-wien');
    await page.locator('[data-testid="thermo-mode-radiation"]').scrollIntoViewIfNeeded();
    await page.locator('[data-testid="thermo-radiation-cooling"]').click();
    const start = (await bridge(page))?.radiationPowerW ?? 0;
    await page.locator('[data-testid="thermo-play-pause"]').click();
    await expect
      .poll(
        async () => {
          const b = await bridge(page);
          return (b?.stepIndex ?? 0) > 20 && Math.abs((b?.radiationPowerW ?? 0) - start) > 0.1;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await page.locator('[data-testid="thermo-play-pause"]').click();
    expect(errors).toEqual([]);
  });

  test('phase change: plateaus pin temperature while energy accumulates; reset returns to ice', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=thermo&preset=ice-to-steam#/play');
    await waitThermoReady(page, 'ice-to-steam');
    await page.locator('[data-testid="thermo-mode-phase"]').scrollIntoViewIfNeeded();
    // set energy into the melt plateau (20900 + 83500 J)
    await page.locator('[data-testid="thermo-phase-energy"]').evaluate((el, value) => {
      const input = el as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, 104.4);
    await expect(page.locator('[data-testid="thermo-phase-temp"]')).toContainText(/^0\b|0 °C|۰/);
    await expect(page.locator('[data-testid="thermo-phase-segment"]')).toContainText(/plateau/i);
    const energy0 = (await bridge(page))?.phaseEnergyJ ?? 0;
    await page.locator('[data-testid="thermo-step"]').click();
    await expect
      .poll(async () => (await bridge(page))?.phaseEnergyJ ?? 0, { timeout: 15_000 })
      .toBeGreaterThan(energy0 + 100);
    await expect(page.locator('[data-testid="thermo-phase-temp"]')).toContainText(/^0\b|0 °C|۰/);
    await page.locator('[data-testid="thermo-phase-reset"]').click();
    await expect(page.locator('[data-testid="thermo-phase-temp"]')).toContainText(/−20|-20|۲۰|−۲۰/);
    expect(errors).toEqual([]);
  });
});
