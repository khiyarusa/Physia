import { useMemo } from 'react';
import { useSettingsStore } from '../state/settings';
import { en, type TranslationKey } from './en';
import { fa } from './fa';
import {
  formatNumber,
  formatPercent,
  interpolate,
  type LocaleLanguage,
  type NumberFormatOptions,
} from './format';

export { en, fa };
export type { TranslationKey };

const DICTIONARIES: Record<LocaleLanguage, Record<TranslationKey, string>> = {
  en,
  fa,
};

const missingKeysLogged = new Set<string>();

export function translate(
  language: LocaleLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dictionary = DICTIONARIES[language];
  const template = dictionary[key] ?? en[key];
  if (template === undefined) {
    if (!missingKeysLogged.has(key)) {
      missingKeysLogged.add(key);
      if (typeof console !== 'undefined') {
        console.warn(`Missing translation key: ${key}`);
      }
    }
    return key;
  }
  return interpolate(template, params);
}

export function directionFor(language: LocaleLanguage): 'rtl' | 'ltr' {
  return language === 'fa' ? 'rtl' : 'ltr';
}

export function applyDocumentLanguage(language: LocaleLanguage): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.lang = language;
  document.documentElement.dir = directionFor(language);
}

export interface I18nApi {
  readonly language: LocaleLanguage;
  readonly dir: 'rtl' | 'ltr';
  readonly persianDigits: boolean;
  readonly t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  readonly number: (
    value: number,
    options?: Omit<NumberFormatOptions, 'language' | 'persianDigits'>,
  ) => string;
  readonly percent: (
    value: number,
    options?: Omit<NumberFormatOptions, 'language' | 'persianDigits'>,
  ) => string;
}

export function useI18n(): I18nApi {
  const language = useSettingsStore((state) => state.settings.language);
  const persianDigits = useSettingsStore((state) => state.settings.persianDigits);
  return useMemo<I18nApi>(
    () => ({
      language,
      dir: directionFor(language),
      persianDigits,
      t: (key, params) => translate(language, key, params),
      number: (value, options) =>
        formatNumber(value, {
          language,
          persianDigits,
          ...(options ?? {}),
        }),
      percent: (value, options) =>
        formatPercent(value, {
          language,
          persianDigits,
          ...(options ?? {}),
        }),
    }),
    [language, persianDigits],
  );
}
