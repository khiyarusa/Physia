import { expect, test, type Page } from '@playwright/test';
import { openPanel } from './panel-utils';

async function setRangeValue(page: Page, testId: string, value: string) {
  const locator = page.locator(`[data-testid="${testId}"]`);
  await locator.evaluate((el, v) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, v);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

type Tier = 'potato' | 'medium' | 'high';
type Locale = 'en' | 'fa';
type Theme = 'light' | 'dark';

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

async function seedFaSettings(page: Page) {
  await page.addInitScript(() => {
    const key = 'physia.settings.v1';
    if (window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(
        key,
        JSON.stringify({
          schema: 1,
          language: 'fa',
          theme: 'light',
          quality: 'low',
          reducedMotion: true,
          uiScale: 1,
          persianDigits: true,
          colorBlindPalette: false,
          showPerfMeter: false,
        }),
      );
    }
  });
}

async function openLearnScreenshot(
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
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.goto(`/?${params.toString()}#/learn`);
  await page.waitForSelector('[data-testid="learn-stage"]', { timeout: 60_000 });
  if (options.scene.startsWith('mission-')) {
    await page.waitForSelector('[data-testid="mission-preview-ready"]', { timeout: 30_000 });
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  return errors;
}

const SCENES = ['learn-map', 'mission-goal', 'mission-predict', 'mission-complete'] as const;
const TIERS: readonly Tier[] = ['potato', 'medium', 'high'];
const LOCALES: readonly { readonly locale: Locale; readonly theme: Theme }[] = [
  { locale: 'en', theme: 'light' },
  { locale: 'fa', theme: 'dark' },
];

test.describe('stage 11 missions screenshots', () => {
  for (const scene of SCENES) {
    for (const tier of TIERS) {
      for (const fixture of LOCALES) {
        const shortScene = scene.replace('learn-', '');
        test(`missions-${shortScene}-${tier}-${fixture.locale}-${fixture.theme}`, async ({
          page,
        }) => {
          test.setTimeout(120_000);
          await page.emulateMedia({ reducedMotion: 'reduce' });
          const errors = await openLearnScreenshot(page, {
            scene,
            tier,
            locale: fixture.locale,
            theme: fixture.theme,
          });
          expect(errors).toEqual([]);
          if (scene === 'learn-map') {
            await expect(page.locator('[data-testid="learn-map"]')).toBeVisible();
            await expect(
              page.locator('[data-testid="learn-mission-elec-01-first-light"]'),
            ).toBeVisible();
            await expect(
              page.locator('[data-testid="learn-mission-elec-01-first-light"]'),
            ).toHaveAttribute('data-status', 'done');
          } else if (scene === 'mission-goal') {
            await expect(page.locator('[data-testid="mission-goal-card"]')).toBeVisible();
            await expect(page.locator('[data-testid="mission-goal-text"]')).toBeVisible();
            await expect(page.locator('[data-testid="mission-hint-button"]')).toBeVisible();
          } else if (scene === 'mission-predict') {
            await expect(page.locator('[data-testid="mission-predict-card"]')).toBeVisible();
            await expect(page.locator('[data-testid="mission-predict-question"]')).toBeVisible();
            await expect(page.locator('[data-testid^="mission-predict-option-"]')).toHaveCount(4);
          } else {
            await expect(page.locator('[data-testid="mission-complete-card"]')).toBeVisible();
            await expect(page.locator('[data-testid="mission-complete-stars"]')).toBeVisible();
            await expect(page.locator('[data-testid="mission-star-3"]')).toBeVisible();
          }
          await expect(page).toHaveScreenshot(
            `missions-${shortScene}-${tier}-${fixture.locale}-${fixture.theme}.png`,
            { fullPage: false },
          );
        });
      }
    }
  }
});

test.describe('stage 11 missions interactions', () => {
  test('zero-knowledge keyboard-only: Learn → school path → first mission → predict → hint 1 → complete with 2 stars', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/#/');
    await page.waitForSelector('[data-testid="home"]');
    await page.locator('[data-testid="home-choice-learn"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="learn-paths"]', { timeout: 30_000 });
    await page.locator('[data-testid="learn-open-path-school"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="learn-map"]');
    await page.locator('[data-testid="learn-mission-elec-01-first-light"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="mission-preview-dialog"]');
    await page.locator('[data-testid="mission-preview-start"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="elec-stage"]', { timeout: 60_000 });
    await page.waitForSelector('[data-testid="mission-predict-card"]', { timeout: 60_000 });
    // First option is focused: Enter locks the prediction.
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-predict-result"]')).toBeVisible();
    await expect(page.locator('[data-testid="mission-predict-result"]')).toHaveAttribute(
      'data-correct',
      'true',
    );
    await page.locator('[data-testid="mission-predict-continue"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-goal-card"]')).toBeVisible();
    // Close the switch using the circuit list and toggle button, keyboard only.
    await openPanel(page, 'electricity', 'inspector');
    await page.locator('[data-testid="elec-row-sw"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="elec-switch-toggle"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-step-banner"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="mission-step-continue"]').focus();
    await page.keyboard.press('Enter');
    // One hint only (level 1) then close the drawer.
    await page.locator('[data-testid="mission-hint-button"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-hint-drawer"]')).toBeVisible();
    await expect(page.locator('[data-testid="mission-hint-text"]')).not.toBeEmpty();
    await expect(page.locator('[data-testid="mission-hints-used"]')).toHaveText('1');
    await page.locator('[data-testid="mission-hint-close"]').focus();
    await page.keyboard.press('Enter');
    // Play so the hold condition on step 2 is sustained.
    await page.locator('[data-testid="elec-stage"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('[data-testid="mission-complete-card"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-testid="mission-star-2"]')).toBeVisible();
    await expect(page.locator('[data-testid="mission-complete-learned"]')).not.toBeEmpty();
    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem('physia.progress.v1');
      return raw ? JSON.parse(raw) : null;
    });
    expect(stored).not.toBeNull();
    expect(stored.missions['elec-01-first-light'].stars).toBe(2);
    expect(stored.missions['elec-01-first-light'].hintsUsed).toBe(1);
    expect(stored.session ?? null).toBeNull();
    expect(errors).toEqual([]);
  });

  test('zero-knowledge keyboard-only fa-RTL: home → school path → first mission → predict → hint 1 → complete', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedFaSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/#/');
    await page.waitForSelector('[data-testid="home"]');
    expect(await page.evaluate(() => document.documentElement.dir)).toBe('rtl');
    await page.locator('[data-testid="home-choice-learn"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="learn-paths"]', { timeout: 30_000 });
    await page.locator('[data-testid="learn-open-path-school"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="learn-map"]');
    await page.locator('[data-testid="learn-mission-elec-01-first-light"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="mission-preview-dialog"]');
    await page.locator('[data-testid="mission-preview-start"]').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="elec-stage"]', { timeout: 60_000 });
    await page.waitForSelector('[data-testid="mission-predict-card"]', { timeout: 60_000 });
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-predict-result"]')).toBeVisible();
    await expect(page.locator('[data-testid="mission-predict-result"]')).toHaveAttribute(
      'data-correct',
      'true',
    );
    await page.locator('[data-testid="mission-predict-continue"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-goal-card"]')).toBeVisible();
    const inspectorTab = page.locator('[data-testid="lab-tab-electricity-inspector"]');
    if (await inspectorTab.isVisible().catch(() => false)) {
      await inspectorTab.focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
    }
    await page.locator('[data-testid="elec-row-sw"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="elec-switch-toggle"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-step-banner"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="mission-step-continue"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="mission-hint-button"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-testid="mission-hint-drawer"]')).toBeVisible();
    await expect(page.locator('[data-testid="mission-hint-text"]')).not.toBeEmpty();
    await expect(page.locator('[data-testid="mission-hints-used"]')).toHaveText(/[1۱]/);
    await page.locator('[data-testid="mission-hint-close"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="elec-stage"]').focus();
    await page.keyboard.press('Space');
    await expect(page.locator('[data-testid="mission-complete-card"]')).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.locator('[data-testid="mission-star-2"]')).toBeVisible();
    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem('physia.progress.v1');
      return raw ? JSON.parse(raw) : null;
    });
    expect(stored).not.toBeNull();
    expect(stored.missions['elec-01-first-light'].stars).toBe(2);
    expect(stored.missions['elec-01-first-light'].hintsUsed).toBe(1);
    expect(stored.session ?? null).toBeNull();
    expect(errors).toEqual([]);
  });

  test('full fluids lab path completes end-to-end in Playwright via reference solutions', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    // Mirrors MISSIONS_CONFIG.labPaths for fluids (validated in unit tests).
    const path = [
      { lab: 'fluids', id: 'fluid-01-float-sink' },
      { lab: 'fluids', id: 'fluid-02-pressure-depth' },
    ];
    for (const mission of path) {
      await page.goto(`/?debug=1&lab=${mission.lab}&mission=${mission.id}#/play`);
      await page.waitForSelector('[data-testid="mission-overlay"]', { timeout: 60_000 });
      await page.waitForTimeout(500);
      const needsProbe = mission.id === 'fluid-02-pressure-depth';
      const setProbeDeep = async () => {
        if (!needsProbe) return;
        await openPanel(page, 'fluids', 'inspector');
        await page.waitForSelector('[data-testid="fluid-probe-depth"]', { timeout: 15_000 });
        await setRangeValue(page, 'fluid-probe-depth', '0.78');
        await page.waitForTimeout(200);
      };
      let probeSet = false;
      let complete = false;
      for (let guard = 0; guard < 80; guard += 1) {
        if (
          await page
            .locator('[data-testid="mission-complete-card"]')
            .isVisible()
            .catch(() => false)
        ) {
          complete = true;
          break;
        }
        const predictModal = page.locator('[data-testid="mission-predict-modal"]');
        if (await predictModal.isVisible().catch(() => false)) {
          const option = predictModal.locator('[data-testid^="mission-predict-option-"]').first();
          if (await option.isVisible().catch(() => false)) {
            await option.click({ timeout: 5_000 }).catch(() => undefined);
            await page.waitForTimeout(200);
          }
          const continueBtn = page.locator('[data-testid="mission-predict-continue"]');
          if (await continueBtn.isVisible().catch(() => false)) {
            await continueBtn.click({ timeout: 5_000 }).catch(() => undefined);
            await page.waitForTimeout(250);
          } else {
            await page.waitForTimeout(250);
          }
          if (needsProbe && !probeSet) {
            await setProbeDeep();
            probeSet = true;
          }
          continue;
        }
        if (needsProbe && !probeSet) {
          await setProbeDeep();
          probeSet = true;
        }
        const banner = page.locator('[data-testid="mission-step-continue"]');
        if (await banner.isVisible().catch(() => false)) {
          await banner.click({ timeout: 5_000 }).catch(() => undefined);
          await page.waitForTimeout(200);
          continue;
        }
        const solutionBtn = page.locator('[data-testid="mission-show-solution"]');
        if (await solutionBtn.isVisible().catch(() => false)) {
          const clicked = await solutionBtn
            .click({ timeout: 3_000 })
            .then(() => true)
            .catch(() => false);
          if (clicked) {
            const applyBtn = page.locator('[data-testid="mission-solution-apply"]');
            await applyBtn.waitFor({ state: 'visible', timeout: 10_000 });
            await applyBtn.click();
            await page.keyboard.press('Escape');
            await page.waitForTimeout(200);
            if (needsProbe) {
              await setProbeDeep();
              probeSet = true;
            }
            const playBtn = page.locator('[data-testid$="-play-pause"]').first();
            if (await playBtn.isVisible().catch(() => false)) {
              const label = (await playBtn.getAttribute('aria-label')) ?? '';
              if (/play/i.test(label)) await playBtn.click();
            }
            await page.waitForTimeout(1200);
          }
          continue;
        }
        await page.waitForTimeout(300);
      }
      expect(complete, `${mission.id} completed`).toBe(true);
      await page.locator('[data-testid="mission-complete-card"]').waitFor({ timeout: 5_000 });
    }
    const stored = await page.evaluate(() => {
      const raw = window.localStorage.getItem('physia.progress.v1');
      return raw ? (JSON.parse(raw) as { missions?: Record<string, { stars?: number }> }) : null;
    });
    expect(stored?.missions?.['fluid-01-float-sink']).toBeTruthy();
    expect(stored?.missions?.['fluid-02-pressure-depth']).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test('predict lock: lab cannot advance before predicting, can run after', async ({ page }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&mission=elec-01-first-light#/play');
    await page.waitForSelector('[data-testid="mission-predict-card"]', { timeout: 60_000 });
    await page.locator('[data-testid="elec-stage"]').focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(700);
    const b1 = await page.evaluate(
      () => (window as unknown as { __physiaElec?: { stepIndex?: number } }).__physiaElec ?? null,
    );
    expect(b1?.stepIndex ?? 0).toBe(0);
    await page.locator('[data-testid="mission-predict-option-lit"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="mission-predict-continue"]').focus();
    await page.keyboard.press('Enter');
    await page.locator('[data-testid="elec-stage"]').focus();
    await page.keyboard.press('Space');
    await expect
      .poll(
        async () =>
          (
            await page.evaluate(
              () =>
                (window as unknown as { __physiaElec?: { stepIndex?: number } }).__physiaElec ??
                null,
            )
          )?.stepIndex ?? 0,
        { timeout: 30_000 },
      )
      .toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });

  test('stuck detection offers hint level 1 once per step after repeated resets, dismissible', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&mission=elec-01-first-light#/play');
    await page.waitForSelector('[data-testid="mission-predict-card"]', { timeout: 60_000 });
    await page.locator('[data-testid="mission-predict-option-lit"]').click();
    await page.locator('[data-testid="mission-predict-continue"]').click();
    await openPanel(page, 'electricity', 'inspector');
    for (let i = 0; i < 2; i += 1) {
      await page.locator('[data-testid="elec-row-sw"]').click();
      await page.locator('[data-testid="elec-switch-toggle"]').click();
      await page.locator('[data-testid="elec-reset"]').click();
    }
    await expect(page.locator('[data-testid="mission-stuck-offer"]')).toBeVisible({
      timeout: 15_000,
    });
    await page.locator('[data-testid="mission-stuck-dismiss"]').click();
    await expect(page.locator('[data-testid="mission-stuck-offer"]')).toHaveCount(0);
    // Further resets on the same step do not show it again.
    await page.locator('[data-testid="elec-row-sw"]').click();
    await page.locator('[data-testid="elec-switch-toggle"]').click();
    await page.locator('[data-testid="elec-reset"]').click();
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="mission-stuck-offer"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('resume where you left off restores the mid-mission scene and step', async ({ page }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/?debug=1&lab=electricity&mission=elec-01-first-light#/play');
    await page.waitForSelector('[data-testid="mission-predict-card"]', { timeout: 60_000 });
    await page.locator('[data-testid="mission-predict-option-lit"]').click();
    await page.locator('[data-testid="mission-predict-continue"]').click();
    await openPanel(page, 'electricity', 'inspector');
    await page.locator('[data-testid="elec-row-sw"]').click();
    await page.locator('[data-testid="elec-switch-toggle"]').click();
    await expect(page.locator('[data-testid="mission-step-banner"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(900);
    const session = await page.evaluate(() => {
      const raw = window.localStorage.getItem('physia.progress.v1');
      return raw ? JSON.parse(raw).session : null;
    });
    expect(session?.missionId).toBe('elec-01-first-light');
    expect(session?.stepIndex).toBe(1);
    // Reload mission URL → resumes at step 2 with the saved switch-closed scene.
    await page.reload();
    await page.waitForSelector('[data-testid="mission-goal-card"]', { timeout: 60_000 });
    await expect(page.locator('[data-testid="mission-current-step"]')).toHaveText('1');
    await expect(page.locator('[data-testid="elec-led-current"]')).toContainText(/0\.03|31/);
    expect(errors).toEqual([]);
  });

  test('missions load into each lab: rq, thermo, waves, fluids, gravity and mechanics', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await seedEnglishSettings(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    const cases: readonly {
      readonly lab: string;
      readonly mission: string;
      readonly stageId: string;
    }[] = [
      { lab: 'rq', mission: 'rq-01-light-clock', stageId: 'rq-stage' },
      { lab: 'thermo', mission: 'thermo-01-squeeze', stageId: 'thermo-stage' },
      { lab: 'waves', mission: 'waves-02-lens-image', stageId: 'wave-stage' },
      { lab: 'fluids', mission: 'fluid-01-float-sink', stageId: 'fluid-stage' },
      { lab: 'gravity', mission: 'grav-01-orbit', stageId: 'grav-stage' },
      { lab: 'mechanics', mission: 'mech-01-first-push', stageId: 'mech-stage' },
    ];
    for (const c of cases) {
      await page.goto(`/?debug=1&lab=${c.lab}&mission=${c.mission}#/play`);
      await page.waitForSelector(`[data-testid="${c.stageId}"]`, { timeout: 60_000 });
      await page.waitForSelector('[data-testid="mission-goal-card"]', { timeout: 60_000 });
      await expect(page.locator('[data-testid="mission-overlay"]')).toHaveAttribute(
        'data-mission-id',
        c.mission,
      );
      await expect(page.locator('[data-testid="mission-goal-text"]')).not.toBeEmpty();
    }
    expect(errors).toEqual([]);
  });

  test('progress export downloads JSON and reset requires the typed confirmation word', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedEnglishSettings(page);
    await page.addInitScript(() => {
      const key = 'physia.progress.v1';
      if (window.localStorage.getItem(key) === null) {
        window.localStorage.setItem(
          key,
          JSON.stringify({
            version: 1,
            missions: {
              'elec-01-first-light': {
                stars: 2,
                attempts: 1,
                hintsUsed: 1,
                bestMetrics: { hintsUsed: 1 },
                predictions: {},
              },
            },
            paths: {},
            settings: { locale: 'en', reducedMotion: false },
          }),
        );
      }
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto('/#/learn');
    await page.waitForSelector('[data-testid="learn-paths"]', { timeout: 30_000 });
    await expect(page.locator('[data-testid="learn-path-school"]')).toContainText(/1/);
    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-testid="learn-export"]').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('physia-progress.json');
    await page.locator('[data-testid="learn-reset-open"]').click();
    await expect(page.locator('[data-testid="learn-reset-confirm"]')).toBeDisabled();
    await page.locator('[data-testid="learn-reset-input"]').fill('RESET');
    await expect(page.locator('[data-testid="learn-reset-confirm"]')).toBeEnabled();
    await page.locator('[data-testid="learn-reset-confirm"]').click();
    const after = await page.evaluate(() => {
      const raw = window.localStorage.getItem('physia.progress.v1');
      return raw ? JSON.parse(raw) : null;
    });
    expect(after.missions).toEqual({});
    expect(errors).toEqual([]);
  });
});
