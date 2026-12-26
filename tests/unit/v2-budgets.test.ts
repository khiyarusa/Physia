import { describe, expect, it } from 'vitest';
import { BUDGETS, V2_BUDGETS } from '../../src/config/budgets';
import { QUALITY_TIERS } from '../../src/config/quality';
import { CONTRAST_PAIRS, tokens } from '../../src/design/tokens';

describe('stage 20 frozen v2 budgets', () => {
  it('freezes tier FPS floors monotonically for hero and heaviest lab', () => {
    const hero = QUALITY_TIERS.map((tier) => V2_BUDGETS.fps.heroFpsFloor[tier]);
    const lab = QUALITY_TIERS.map((tier) => V2_BUDGETS.fps.heaviestLabFpsFloor[tier]);
    for (let i = 1; i < hero.length; i += 1) {
      expect(hero[i]!).toBeGreaterThanOrEqual(hero[i - 1]!);
      expect(lab[i]!).toBeGreaterThanOrEqual(lab[i - 1]!);
    }
    expect(V2_BUDGETS.fps.heroFpsFloor.medium).toBeGreaterThanOrEqual(50);
    expect(V2_BUDGETS.fps.heaviestLabFpsFloor.medium).toBeGreaterThanOrEqual(40);
    expect(V2_BUDGETS.fps.heaviestLabFpsFloor.potato).toBeGreaterThanOrEqual(30);
  });

  it('never loosens the v1 bundle, startup or memory ceilings', () => {
    expect(V2_BUDGETS.startup.coldStartMs).toBe(BUDGETS.startup.coldStartMs);
    expect(V2_BUDGETS.bundle.initialJsGzipKbMax).toBeLessThanOrEqual(
      BUDGETS.bundle.initialJsGzipKb,
    );
    expect(V2_BUDGETS.bundle.initialCssGzipKbMax).toBeLessThanOrEqual(
      BUDGETS.bundle.initialCssGzipKb,
    );
    expect(V2_BUDGETS.bundle.fontsTotalKbMax).toBeLessThanOrEqual(BUDGETS.bundle.fontsTotalKb);
    expect(V2_BUDGETS.bundle.rendererChunkGzipKbMax).toBeLessThanOrEqual(
      BUDGETS.renderer.chunkMaxGzipKb,
    );
    expect(V2_BUDGETS.regressionRatioMax).toBeLessThanOrEqual(0.1);
    expect(V2_BUDGETS.screenshot.maxDiffPixelRatio).toBe(0.001);
  });

  it('freezes layout and accessibility budgets tied to the token source', () => {
    expect(V2_BUDGETS.layout.canvasMinRatio).toBe(tokens.layout.canvas.minViewportRatio);
    expect(V2_BUDGETS.layout.visibleControlsLabMax).toBe(
      tokens.layout.budgets.visibleControlsLabMax,
    );
    expect(V2_BUDGETS.layout.homePrimaryChoicesMax).toBe(
      tokens.layout.budgets.homePrimaryChoicesMax,
    );
    expect(V2_BUDGETS.layout.idleRafMax).toBe(0);
    expect(V2_BUDGETS.layout.contrastNormalMin).toBe(4.5);
    expect(V2_BUDGETS.layout.contrastLargeMin).toBe(3);
    expect(CONTRAST_PAIRS.length).toBeGreaterThanOrEqual(17);
  });

  it('keeps installer ceilings tied to the 1.0 release measurements with headroom', () => {
    const measuredMb = {
      windowsSetup: 8.94,
      windowsMsi: 10.1,
      macosDmg: 11.73,
      linuxAppImage: 89.71,
      linuxDeb: 11.6,
    };
    expect(V2_BUDGETS.installers.windowsSetupMbMax).toBeGreaterThan(measuredMb.windowsSetup);
    expect(V2_BUDGETS.installers.windowsMsiMbMax).toBeGreaterThan(measuredMb.windowsMsi);
    expect(V2_BUDGETS.installers.macosDmgMbMax).toBeGreaterThan(measuredMb.macosDmg);
    expect(V2_BUDGETS.installers.linuxAppImageMbMax).toBeGreaterThan(measuredMb.linuxAppImage);
    expect(V2_BUDGETS.installers.linuxDebMbMax).toBeGreaterThan(measuredMb.linuxDeb);
  });

  it('reserves a wasm core ceiling for the v2 Rust/WASM migration', () => {
    expect(V2_BUDGETS.wasm.coreMaxGzipKb).toBeLessThanOrEqual(120);
    expect(V2_BUDGETS.wasm.coreMaxRawKb).toBeLessThanOrEqual(300);
    expect(V2_BUDGETS.wasm.solverChunkMaxGzipKb).toBeGreaterThanOrEqual(1_600);
  });
});
