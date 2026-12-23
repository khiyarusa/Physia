import { describe, expect, it } from 'vitest';
import { applyDocumentLanguage, directionFor, translate } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { fa } from '../../src/i18n/fa';
import { formatNumber, formatPercent, formatPlural, interpolate } from '../../src/i18n/format';
import { guessLanguageFromLocales } from '../../src/i18n/guess';

describe('i18n dictionaries', () => {
  it('contains every English key in Persian', () => {
    expect(Object.keys(fa).sort()).toEqual(Object.keys(en).sort());
  });

  it('has no empty strings', () => {
    for (const value of [...Object.values(en), ...Object.values(fa)]) {
      expect(value.trim().length).toBeGreaterThan(0);
    }
  });

  it('translates interpolation slots', () => {
    expect(translate('en', 'about.version', { version: '0.1.0' })).toContain('0.1.0');
    expect(translate('fa', 'about.version', { version: '0.1.0' })).toContain('0.1.0');
    expect(interpolate('Hello {name}', { name: 'Amin' })).toBe('Hello Amin');
    expect(interpolate('Keep {missing}', {})).toBe('Keep {missing}');
  });

  it('switches document lang and direction for fa and en', () => {
    applyDocumentLanguage('fa');
    expect(document.documentElement.lang).toBe('fa');
    expect(document.documentElement.dir).toBe('rtl');
    expect(directionFor('fa')).toBe('rtl');
    applyDocumentLanguage('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(directionFor('en')).toBe('ltr');
  });
});

describe('locale number formatting', () => {
  it('formats English numbers with en-US separators', () => {
    expect(formatNumber(1234.5, { language: 'en', persianDigits: false })).toBe('1,234.5');
  });

  it('formats Persian numbers with Persian digits and decimal separator when enabled', () => {
    const formatted = formatNumber(1234.5, { language: 'fa', persianDigits: true });
    expect(formatted).toMatch(/[۰-۹]/);
    expect(formatted).toContain('٫');
  });

  it('offers Latin digits for Persian UI when Persian digits are off', () => {
    const formatted = formatNumber(1234.5, { language: 'fa', persianDigits: false });
    expect(formatted).toBe('1,234.5');
  });

  it('formats percentages per locale', () => {
    expect(formatPercent(1.25, { language: 'en', persianDigits: false })).toBe('125%');
    expect(formatPercent(1.5, { language: 'fa', persianDigits: true })).toMatch(/[۰-۹]/);
  });

  it('uses Intl.PluralRules categories', () => {
    const forms = { zero: 'no labs', one: 'one lab', other: 'many labs' };
    expect(formatPlural(0, 'en', forms)).toBe('no labs');
    expect(formatPlural(1, 'en', forms)).toBe('one lab');
    expect(formatPlural(5, 'en', forms)).toBe('many labs');
  });

  it('guesses first-run language from OS locale', () => {
    expect(guessLanguageFromLocales(['fa-IR', 'en-US'])).toBe('fa');
    expect(guessLanguageFromLocales(['fa'])).toBe('fa');
    expect(guessLanguageFromLocales(['de-DE', 'en-US'])).toBe('en');
    expect(guessLanguageFromLocales([])).toBe('en');
  });
});
