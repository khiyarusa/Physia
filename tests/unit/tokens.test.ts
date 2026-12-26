import { describe, expect, it } from 'vitest';
import {
  CONTRAST_PAIRS,
  MOTION_DURATIONS,
  SPACING_VALUES,
  tokens,
  TYPE_SCALE_VALUES,
  type ThemeName,
} from '../../src/design/tokens';

function srgbToLinear(channel: number): number {
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const value = hex.replace('#', '');
  const r = srgbToLinear(parseInt(value.slice(0, 2), 16) / 255);
  const g = srgbToLinear(parseInt(value.slice(2, 4), 16) / 255);
  const b = srgbToLinear(parseInt(value.slice(4, 6), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

const themes: ThemeName[] = ['light', 'dark'];
const pairs = themes.flatMap((theme) => CONTRAST_PAIRS.map((pair) => ({ theme, ...pair })));

describe('design tokens', () => {
  it('computes WCAG contrast for black on white as 21:1', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
  });

  it.each(pairs)(
    '$theme: $foreground on $background meets WCAG AA contrast',
    ({ theme, foreground, background, largeOnly }) => {
      const colors = tokens.color.themes[theme];
      const fg = colors[foreground as keyof typeof colors];
      const bg = colors[background as keyof typeof colors];
      const ratio = contrastRatio(fg, bg);
      const minimum = largeOnly ? 3 : 4.5;
      expect(ratio).toBeGreaterThanOrEqual(minimum);
    },
  );

  it('defines 12 neutral steps for both themes', () => {
    expect(Object.keys(tokens.color.neutral.light)).toHaveLength(12);
    expect(Object.keys(tokens.color.neutral.dark)).toHaveLength(12);
  });

  it('defines lab accents for 8 labs plus sandbox with unique colors', () => {
    const labs = tokens.color.labs;
    expect(Object.keys(labs)).toHaveLength(9);
    expect(new Set(Object.values(labs)).size).toBe(9);
    for (const theme of ['light', 'dark'] as const) {
      const themed = tokens.color.labThemes[theme];
      expect(Object.keys(themed).sort()).toEqual(Object.keys(labs).sort());
      expect(new Set(Object.values(themed)).size).toBe(9);
    }
  });

  it('stage-21 theme-tuned lab accents all clear WCAG large contrast (>=3:1, actually >=4.5:1)', () => {
    for (const theme of themes) {
      const background = tokens.color.themes[theme].surface;
      for (const [lab, accent] of Object.entries(tokens.color.labThemes[theme])) {
        expect(contrastRatio(accent, background), `${theme} ${lab}`).toBeGreaterThanOrEqual(4.5);
      }
      const bg = tokens.color.themes[theme].bg;
      for (const [lab, accent] of Object.entries(tokens.color.labThemes[theme])) {
        expect(contrastRatio(accent, bg), `${theme} ${lab} on bg`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('defines semantic vector colors and a color-blind palette with matching keys', () => {
    const normal = tokens.color.vectors.default;
    const colorBlind = tokens.color.vectors.colorBlind;
    expect(Object.keys(colorBlind).sort()).toEqual(Object.keys(normal).sort());
    expect(normal.force).toBe('#EF4444');
    expect(normal.velocity).toBe('#22C55E');
    expect(normal.acceleration).toBe('#F59E0B');
    expect(normal.electricField).toBe('#EAB308');
    expect(normal.magneticField).toBe('#06B6D4');
  });

  it('uses the 4-pt spacing scale', () => {
    expect(SPACING_VALUES).toEqual([4, 8, 12, 16, 24, 32, 48, 64]);
    for (const value of SPACING_VALUES) {
      expect(value % 4).toBe(0);
    }
  });

  it('uses the required radius, type, and motion scales', () => {
    expect(tokens.radius).toMatchObject({ sm: 8, md: 12, lg: 16, xl: 24, full: 9999 });
    expect(TYPE_SCALE_VALUES).toEqual([12, 14, 16, 20, 28, 40]);
    expect(MOTION_DURATIONS).toEqual([120, 200, 320, 450]);
    expect(tokens.typography.lineHeight.en).toBeLessThan(tokens.typography.lineHeight.fa);
    expect(tokens.typography.optical.numeralSize).toBeGreaterThan(0);
    expect(tokens.components.controlHeight).toBe(40);
    expect(tokens.components.targetMin).toBeGreaterThanOrEqual(40);
    expect(tokens.components.hairline).toBe(1);
  });

  it('encodes the glass recipe from deep/13', () => {
    expect(tokens.glass).toEqual({
      blurPx: 16,
      saturatePercent: 140,
      borderAlpha: 0.12,
      opacity: 0.72,
      opaqueFallback: 0.92,
    });
  });

  it('defines the stage-20 spacious layout scale v2 (gutters, density, safe areas)', () => {
    const { layout } = tokens;
    expect(Object.values(layout.gutters)).toEqual([12, 16, 24, 32, 48]);
    for (const values of Object.values(layout.density)) {
      for (const value of Object.values(values)) {
        expect(value % 4).toBe(0);
      }
      expect(values.controlGap).toBeLessThanOrEqual(values.gutter);
    }
    expect(layout.density.comfortable.gutter).toBeGreaterThan(layout.density.compact.gutter);
    expect(layout.panel.safeArea).toBeGreaterThanOrEqual(12);
    expect(layout.canvas.minViewportRatio).toBe(0.75);
    expect(layout.canvas.homeMinViewportRatio).toBe(0.8);
    expect(layout.budgets.visibleControlsLabMax).toBe(12);
    expect(layout.budgets.homePrimaryChoicesMax).toBe(3);
  });
});
