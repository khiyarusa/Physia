import { DEFAULT_FRACTION_DIGITS } from '../config/app';

/**
 * Locale number and plural formatting (deep/12 §1, stage 00 §7.4).
 * Display conversion is view-only; internal numbers stay untouched.
 */
export type LocaleLanguage = 'fa' | 'en';

export interface NumberFormatOptions {
  readonly language: LocaleLanguage;
  readonly persianDigits: boolean;
  readonly maximumFractionDigits?: number;
  readonly minimumFractionDigits?: number;
}

const LOCALE_BY_LANGUAGE: Record<LocaleLanguage, string> = {
  fa: 'fa-IR',
  en: 'en-US',
};

function digitsLocale(language: LocaleLanguage, persianDigits: boolean): string {
  if (language === 'fa' && persianDigits) {
    return 'fa-IR';
  }
  return 'en-US';
}

export function formatNumber(value: number, options: NumberFormatOptions): string {
  const locale = digitsLocale(options.language, options.persianDigits);
  const formatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: options.maximumFractionDigits ?? DEFAULT_FRACTION_DIGITS,
    ...(options.minimumFractionDigits !== undefined
      ? { minimumFractionDigits: options.minimumFractionDigits }
      : {}),
  });
  return formatter.format(value);
}

export function formatPercent(value: number, options: NumberFormatOptions): string {
  const locale = digitsLocale(options.language, options.persianDigits);
  const formatter = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  return formatter.format(value);
}

export function formatPlural(
  count: number,
  language: LocaleLanguage,
  forms: { zero: string; one: string; other: string },
): string {
  const rules = new Intl.PluralRules(LOCALE_BY_LANGUAGE[language]);
  const category = rules.select(count);
  if (count === 0) {
    return forms.zero;
  }
  if (category === 'one') {
    return forms.one;
  }
  return forms.other;
}

/** Replace {name} slots in a translated template; values are isolated with <bdi> in UI. */
export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) {
    return template;
  }
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    if (!(key in params)) {
      return match;
    }
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export function localeFor(language: LocaleLanguage): string {
  return LOCALE_BY_LANGUAGE[language];
}
