import type { LocaleLanguage } from './format';

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** Intl-based plural category selector for fa/en (tested at 0,1,2,11,100). */
export function pluralCategory(language: LocaleLanguage, count: number): PluralCategory {
  try {
    return new Intl.PluralRules(language).select(count) as PluralCategory;
  } catch {
    return count === 1 ? 'one' : 'other';
  }
}

export function formatLocalizedDate(
  language: LocaleLanguage,
  dateIso: string,
  options: { readonly persianCalendar?: boolean } = {},
): string {
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return dateIso;
  const locale =
    language === 'fa' && options.persianCalendar
      ? 'fa-IR-u-ca-persian'
      : language === 'fa'
        ? 'fa-IR'
        : 'en-US';
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return dateIso;
  }
}
