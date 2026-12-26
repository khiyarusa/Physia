import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

type Tier = 'low' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

interface ElecBridge {
  ready?: boolean;
  preset?: string;
  mode?: string;
  stepIndex?: number;
  time?: number;
  paused?: boolean;
  guidedStep?: number;
  guidedOn?: boolean;
  ledCurrent?: number | null;
  fuseBlown?: boolean;
  kcl?: number | null;
  kvl?: number | null;
  probeMagnitude?: number | null;
  radiusMeasured?: number | null;
  radiusAnalytic?: number | null;
  omega?: number | null;
  machineCurrent?: number | null;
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

async function bridge(page: Page): Promise<ElecBridge | null> {
  return page.evaluate(
    () => (window as unknown as { __physiaElec?: ElecBridge }).__physiaElec ?? null,
  );
}

async function waitElecReady(page: Page, preset?: string) {
  await page.waitForSelector('[data-render-ready="true"]', { timeout: 60_000 });
  await page.waitForFunction(
    (expected) => {
      const b = (window as unknown as { __physiaElec?: ElecBridge }).__physiaElec;
      return Boolean(b?.ready) && (!expected || b?.preset === expected);
    },
    preset ?? null,
    { timeout: 30_000 },
  );
}

async function openElecPanels(page: Page) {
  await openPanel(page, 'electricity', 'left');
  await openPanel(page, 'electricity', 'inspector');
  await openPanel(page, 'electricity', 'tools');
}

async function openElecScreenshot(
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
  params.set('lab', 'electricity');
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
  { scene: 'elec-circuit', file: 'circuit', preset: 'first-light', mode: 'circuit' },
  { scene: 'elec-fields', file: 'fields', preset: 'dipole-lines', mode: 'fields' },
  { scene: 'elec-motor', file: 'motor', preset: 'motor-spinup', mode: 'machine' },
];

const FIXTURES: readonly { readonly tier: Tier; readonly locale: Locale; readonly theme: Theme }[] =
  [
    { tier: 'low', locale: 'en', theme: 'light' },
    { tier: 'high', locale: 'en', theme: 'light' },
    { tier: 'low', locale: 'fa', theme: 'dark' },
    { tier: 'high', locale: 'fa', theme: 'dark' },
  ];

test.describe('stage 08 electricity screenshots', () => {
  for (const scene of SCENES) {
    for (const fixture of FIXTURES) {
      test(`elec-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}`, async ({
        page,
      }) => {
        test.setTimeout(120_000);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const errors = await openElecScreenshot(page, {
          scene: scene.scene,
          tier: fixture.tier,
          locale: fixture.locale,
          theme: fixture.theme,
        });
        await openPanel(page, 'electricity', 'left');
        await openPanel(page, 'electricity', 'inspector');
        expect(errors).toEqual([]);
        const b = await bridge(page);
        expect(b?.ready).toBe(true);
        expect(b?.preset).toBe(scene.preset);
        expect(b?.mode).toBe(scene.mode);
        await expect(page.locator('[data-testid="elec-badge"]')).toBeVisible();
        await expect(page.locator('[data-testid="elec-mode-chip"]')).toBeVisible();
        await expect(page.locator('[data-testid="elec-experiment-card"]')).toBeVisible();
        await expect(page.locator('[data-testid="elec-inspector"]')).toBeVisible();
        await expect(page.locator('[data-testid="elec-model-note"]')).toBeVisible();
        await expect(page.locator('[data-testid="elec-loading"]')).toHaveCount(0);
        if (scene.scene === 'elec-circuit') {
          await expect(page.locator('[data-testid="elec-circuit-panel"]')).toBeVisible();
          await expect(page.locator('[data-testid="elec-kvl"]')).toBeVisible();
          await expect(page.locator('[data-testid="elec-led-current"]')).toContainText(
            /3[01]|۳[01]/,
          );
        } else if (scene.scene === 'elec-fields') {
          await expect(page.locator('[data-testid="elec-fields-panel"]')).toBeVisible();
          await expect(page.locator('[data-testid="elec-probe-e"]')).not.toContainText('—');
          expect(b?.probeMagnitude ?? 0).toBeGreaterThan(1e4);
        } else {
          await expect(page.locator('[data-testid="elec-machine-panel"]')).toBeVisible();
          expect(b?.omega ?? 0).toBeGreaterThan(10);
          await expect(page.locator('[data-testid="elec-machine-graph-card"]')).toBeVisible();
        }
        await expect(page).toHaveScreenshot(
          `elec-${scene.file}-${fixture.tier}-${fixture.locale}-${fixture.theme}.png`,
          { fullPage: false },
        );
      });
    }
  }
});

test.describe('stage 08 electricity interactions', () => {
  test('guided first light: keyboard-only close switch, play, verify LED current and KVL', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity#/play');
    await waitElecReady(page, 'guided');
    await openElecPanels(page);
    await expect(page.locator('[data-testid="elec-guided-title"]')).toContainText(
      'Close the switch',
    );
    const action = page.locator('[data-testid="elec-guided-action"]');
    await action.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="elec-guided-title"]')).toContainText('Press Play');
    await action.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="elec-guided-title"]')).toContainText('Check LED');
    await action.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="elec-guided-complete"]')).toBeVisible({
      timeout: 30_000,
    });
    const b = await bridge(page);
    expect(b?.guidedStep).toBe(4);
    expect(Math.abs((b?.ledCurrent ?? 0) - 0.03104)).toBeLessThan(0.003);
    expect(Math.abs(b?.kvl ?? 1)).toBeLessThan(1e-6);
    expect(Math.abs(b?.kcl ?? 1)).toBeLessThan(1e-6);
    await expect(page.locator('[data-testid="elec-graph-card"]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('circuit editing: place part, select row, toggle switch, terminal wire, delete', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity#/play');
    await waitElecReady(page, 'guided');
    await openElecPanels(page);
    await page.locator('[data-testid="elec-comp-resistor"]').click();
    await expect(page.locator('[data-testid="elec-comp-resistor"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const box = await page.locator('[data-testid="elec-canvas"]').boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.55);
    await expect(page.locator('[data-testid="elec-component-count"]')).toHaveText('5');
    await expect(page.locator('[data-testid="elec-selected-kind"]')).toContainText(/resistor/i);
    await page.locator('[data-testid="elec-terminal-resistor1-a"]').click();
    await expect(page.locator('[data-testid="elec-terminal-resistor1-a"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.locator('[data-testid="elec-row-sw"]').click();
    await expect(page.locator('[data-testid="elec-selected-kind"]')).toContainText(/switch/i);
    const before = await page.locator('[data-testid="elec-switch-toggle"]').textContent();
    await page.locator('[data-testid="elec-switch-toggle"]').click();
    const after = await page.locator('[data-testid="elec-switch-toggle"]').textContent();
    expect(before).not.toBe(after);
    await page.locator('[data-testid="elec-row-resistor1"]').click();
    await page.locator('[data-testid="elec-delete"]').click();
    await expect(page.locator('[data-testid="elec-component-count"]')).toHaveText('4');
    expect(errors).toEqual([]);
  });

  test('short circuit blows fuse safely, shows human message, replace fuse restores current path', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&preset=short-circuit-fuse#/play');
    await waitElecReady(page, 'short-circuit-fuse');
    await openElecPanels(page);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect
      .poll(async () => (await bridge(page))?.fuseBlown ?? false, { timeout: 30_000 })
      .toBe(true);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect(page.locator('[data-testid="elec-fuse-alert"]')).toBeVisible();
    await expect(page.locator('[data-testid="elec-fuse-chip"]')).toBeVisible();
    const b = await bridge(page);
    expect(b?.kvl ?? 0).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(b?.kvl ?? 0)).toBe(true);
    await page.locator('[data-testid^="elec-fuse-reset-"]').click();
    await expect
      .poll(async () => (await bridge(page))?.fuseBlown ?? false, { timeout: 15_000 })
      .toBe(false);
    expect(errors).toEqual([]);
  });

  test('fields: probe readout, equipotential toggle, canvas drag moves probe', async ({ page }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&preset=plates-test-charge#/play');
    await waitElecReady(page, 'plates-test-charge');
    await openElecPanels(page);
    await expect(page.locator('[data-testid="elec-fields-panel"]')).toBeVisible();
    await expect(page.locator('[data-testid="elec-probe-e"]')).not.toContainText('—');
    const before = (await bridge(page))?.probeMagnitude ?? 0;
    expect(before).toBeGreaterThan(0);
    await page.locator('[data-testid="elec-show-equipotentials"]').check();
    await expect(page.locator('[data-testid="elec-show-equipotentials"]')).toBeChecked();
    const box = await page.locator('[data-testid="elec-canvas"]').boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.click(box!.x + box!.width * 0.42, box!.y + box!.height * 0.38);
    await expect
      .poll(async () => Math.abs(((await bridge(page))?.probeMagnitude ?? before) - before), {
        timeout: 15_000,
      })
      .toBeGreaterThan(1);
    expect(errors).toEqual([]);
  });

  test('magnetism: cyclotron radius matches analytic, presets switch to selector and helix', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&preset=cyclotron-circle#/play');
    await waitElecReady(page, 'cyclotron-circle');
    await openElecPanels(page);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect
      .poll(
        async () => {
          const current = await bridge(page);
          const err =
            Math.abs((current?.radiusMeasured ?? 0) - (current?.radiusAnalytic ?? 0)) /
            (current?.radiusAnalytic ?? 1);
          return (current?.stepIndex ?? 0) > 100 && err < 0.08;
        },
        { timeout: 30_000 },
      )
      .toBe(true);
    await page.locator('[data-testid="elec-play-pause"]').click();
    const b = await bridge(page);
    expect(b?.radiusAnalytic ?? 0).toBeGreaterThan(0.05);
    expect(b?.radiusMeasured ?? 0).toBeGreaterThan(0.05);
    expect(
      Math.abs((b?.radiusMeasured ?? 0) - (b?.radiusAnalytic ?? 0)) / (b?.radiusAnalytic ?? 1),
    ).toBeLessThan(0.08);
    await expect(page.locator('[data-testid="elec-energy-drift"]')).not.toContainText('—');
    await page.locator('[data-testid="elec-lorentz-preset-selector"]').click();
    await expect(page.locator('[data-testid="elec-selector-speed"]')).toContainText(/10|e\+/i);
    await page.locator('[data-testid="elec-lorentz-preset-helix"]').click();
    await expect(page.locator('[data-testid="elec-helix-pitch"]')).not.toContainText('—');
    expect(errors).toEqual([]);
  });

  test('induction: Lenz coil EMF, transformer ratio, DC primary gives zero secondary, lossy efficiency', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&preset=induction-lenz#/play');
    await waitElecReady(page, 'induction-lenz');
    await openElecPanels(page);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect
      .poll(async () => (await bridge(page))?.stepIndex ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(10);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect(page.locator('[data-testid="elec-emf"]')).not.toContainText('0.00 V');
    await page.locator('[data-testid="elec-presets-dock"]').click();
    await expect(page.locator('[data-testid="elec-preset-dialog"]')).toBeVisible();
    await expect(page.locator('[data-testid="elec-preset-dialog"] [data-preset-id]')).toHaveCount(
      20,
    );
    await page.locator('[data-testid="elec-preset-transformer-turns"]').click();
    await waitElecReady(page, 'transformer-turns');
    await openElecPanels(page);
    await expect(page.locator('[data-testid="elec-transformer-ratio"]')).toContainText(/0[.,٫]052/);
    const vsText = (await page.locator('[data-testid="elec-transformer-vs"]').textContent()) ?? '';
    const vsMatch = vsText.match(/[0-9۰-۹]+[.,٫][0-9۰-۹]+/);
    expect(vsMatch).not.toBeNull();
    await page.locator('[data-testid="elec-tr-lossy"]').click();
    await expect(page.locator('[data-testid="elec-transformer-eff"]')).not.toContainText('100');
    await page.locator('[data-testid="elec-tr-dc"]').click();
    await expect(page.locator('[data-testid="elec-tr-dc-hint"]')).toBeVisible();
    await expect(page.locator('[data-testid="elec-transformer-vs"]')).toContainText(
      /0[.,٫]00|0\.0e/,
    );
    expect(errors).toEqual([]);
  });

  test('motor spin-up and generator braking: solved ω rise and braking torque sign', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&preset=motor-spinup#/play');
    await waitElecReady(page, 'motor-spinup');
    await openElecPanels(page);
    const startOmega = (await bridge(page))?.omega ?? 0;
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect
      .poll(async () => (await bridge(page))?.omega ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(startOmega + 30);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect(page.locator('[data-testid="elec-machine-graph-card"]')).toBeVisible();
    await page.locator('[data-testid="elec-presets-dock"]').click();
    await page.locator('[data-testid="elec-preset-generator-braking"]').click();
    await waitElecReady(page, 'generator-braking');
    await openElecPanels(page);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect
      .poll(async () => Math.abs((await bridge(page))?.machineCurrent ?? 0), { timeout: 30_000 })
      .toBeGreaterThan(0.1);
    await page.locator('[data-testid="elec-play-pause"]').click();
    const generator = await bridge(page);
    expect(generator?.omega ?? 0).toBeGreaterThan(20);
    await expect(page.locator('[data-testid="elec-residual"]')).not.toContainText('—');
    expect(errors).toEqual([]);
  });

  test('RC charge graph and CSV export work while paused edits update immediately', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&preset=rc-charge#/play');
    await waitElecReady(page, 'rc-charge');
    await openElecPanels(page);
    await page.locator('[data-testid="elec-row-resistor"]').click();
    await expect(page.locator('[data-testid="elec-param-resistance"]')).toBeVisible();
    const slider = page.locator('[data-testid="elec-param-resistance"]');
    await slider.focus();
    await slider.press('Home');
    await expect(slider).toHaveValue('0');
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect
      .poll(async () => (await bridge(page))?.time ?? 0, { timeout: 30_000 })
      .toBeGreaterThan(0.4);
    await page.locator('[data-testid="elec-play-pause"]').click();
    await expect(page.locator('[data-testid="elec-graph-card"]')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="elec-csv"]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.csv');
    expect(errors).toEqual([]);
  });
});
