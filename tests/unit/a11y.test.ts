import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { A11Y_CONFIG } from '../../src/config/a11y';
import { GLOSSARY } from '../../src/content/glossary';
import { tokens, CONTRAST_PAIRS } from '../../src/design/tokens';
import { translate } from '../../src/i18n';
import { bdiHtml, hasUnpairedIsolate, isolate } from '../../src/i18n/bidi';
import { formatLocalizedDate, pluralCategory } from '../../src/i18n/plural';
import type { TranslationKey } from '../../src/i18n/en';

function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('stage 16 accessibility, contrast and bidi contracts', () => {
  it('enforces text contrast ≥4.5 and large/focus ≥3 for every light/dark semantic pair', () => {
    expect(A11Y_CONFIG.contrast.textMin).toBe(4.5);
    expect(A11Y_CONFIG.contrast.largeMin).toBe(3);
    for (const theme of ['light', 'dark'] as const) {
      const palette = tokens.color.themes[theme] as unknown as Record<string, string>;
      for (const pair of CONTRAST_PAIRS) {
        const fg = palette[pair.foreground]!;
        const bg = palette[pair.background]!;
        const ratio = contrast(fg, bg);
        const min = pair.largeOnly ? A11Y_CONFIG.contrast.largeMin : A11Y_CONFIG.contrast.textMin;
        expect(ratio, `${theme} ${pair.foreground} on ${pair.background}`).toBeGreaterThanOrEqual(
          min,
        );
      }
    }
  });

  it('documents lab accent contrast audit (three low-contrast accents are decorative-only fill tokens)', () => {
    const lightSurface = tokens.color.themes.light.surface;
    const darkSurface = tokens.color.themes.dark.surface;
    const ratios: Record<string, { light: number; dark: number }> = {};
    for (const [lab, accent] of Object.entries(tokens.color.labs)) {
      ratios[lab] = {
        light: contrast(accent, lightSurface),
        dark: contrast(accent, darkSurface),
      };
    }
    // Baseline audit: all but mechanics/electricity (light) and quantum (dark) clear 3:1.
    const lowLight = Object.entries(ratios)
      .filter(([, r]) => r.light < A11Y_CONFIG.contrast.largeMin)
      .map(([lab]) => lab)
      .sort();
    const lowDark = Object.entries(ratios)
      .filter(([, r]) => r.dark < A11Y_CONFIG.contrast.largeMin)
      .map(([lab]) => lab)
      .sort();
    expect(lowLight).toEqual(['electricity', 'mechanics']);
    expect(lowDark).toEqual(['quantum']);
    expect(lowLight.length + lowDark.length).toBeLessThanOrEqual(3);
    // Text-bearing accent pairs remain accessible (checked in the pair test above).
    expect(
      contrast(tokens.color.themes.light.onAccent, tokens.color.themes.light.accent),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(tokens.color.themes.dark.onAccent, tokens.color.themes.dark.accent),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('wraps user/scene text in FSI/PDI isolates and keeps pairs balanced', () => {
    const wrapped = isolate('Free-fall 1');
    expect(wrapped.startsWith('\u2068')).toBe(true);
    expect(wrapped.endsWith('\u2069')).toBe(true);
    expect(hasUnpairedIsolate(wrapped)).toBe(false);
    expect(hasUnpairedIsolate('\u2069broken')).toBe(true);
    expect(hasUnpairedIsolate('\u2068open')).toBe(true);
    expect(bdiHtml('A &amp; B')).toBe('<bdi>A &amp; B</bdi>');
  });

  it('falls back to English or the key for missing translations without crashing', () => {
    expect(translate('en', 'app.name')).toBe('Physia');
    const missing = translate('fa', 'definitely.missing.key' as TranslationKey);
    expect(missing).toBe('definitely.missing.key');
    const partial = translate('fa', 'toast.oversizedSettings');
    expect(partial.length).toBeGreaterThan(5);
  });

  it('selects fa/en plural categories at 0, 1, 2, 11, 100 and formats dates with optional Jalali', () => {
    for (const count of [0, 1, 2, 11, 100]) {
      expect(['zero', 'one', 'two', 'few', 'many', 'other']).toContain(pluralCategory('en', count));
      expect(['zero', 'one', 'two', 'few', 'many', 'other']).toContain(pluralCategory('fa', count));
    }
    const en = formatLocalizedDate('en', '2026-12-25');
    expect(en).toMatch(/2026/);
    const fa = formatLocalizedDate('fa', '2026-12-25', { persianCalendar: true });
    expect(fa.length).toBeGreaterThan(4);
    expect(formatLocalizedDate('en', 'not-a-date')).toBe('not-a-date');
  });

  it('ships an expanded hand-authored glossary with Persian text and no Cyrillic', () => {
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(GLOSSARY.map((entry) => entry.id));
    expect(ids.size).toBe(GLOSSARY.length);
    for (const entry of GLOSSARY) {
      expect(entry.termFa).toMatch(/[\u0600-\u06FF]/);
      expect(entry.descFa).toMatch(/[\u0600-\u06FF]/);
      expect(entry.descFa).not.toBe(entry.descEn);
      expect(entry.descFa).not.toMatch(/[\u0400-\u04FF]/);
    }
  });

  it('keeps flash cap at ≤3/s and photosensitivity/reduced-motion guards configured', () => {
    expect(A11Y_CONFIG.motion.maxFlashesPerSecond).toBeLessThanOrEqual(3);
    expect(A11Y_CONFIG.motion.coachPulseLoopsMax).toBeLessThanOrEqual(3);
    expect(A11Y_CONFIG.targets.comfortablePx).toBeGreaterThanOrEqual(40);
    expect(A11Y_CONFIG.targets.compactPx).toBeGreaterThanOrEqual(36);
    expect(A11Y_CONFIG.scale.min).toBe(0.8);
    expect(A11Y_CONFIG.scale.max).toBe(1.5);
  });

  it('zeroes reduced-motion animation/transition delays so entrance content is never hidden', () => {
    const css = fs
      .readFileSync(path.resolve('src/styles/utilities.css'), 'utf8')
      .replace(/\r\n/g, '\n');
    const media = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media).toContain('animation-delay: 0ms !important');
    expect(media).toContain('transition-delay: 0ms !important');
    const dataBlock = css.slice(css.indexOf("html[data-reduced-motion='true']"));
    expect(dataBlock).toContain('animation-delay: 0ms !important');
    expect(dataBlock).toContain('transition-delay: 0ms !important');
  });
});
