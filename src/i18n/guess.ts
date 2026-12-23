import { FIRST_RUN_GUESS_PREFIX } from '../config/app';
import type { LocaleLanguage } from './format';

export function guessLanguageFromLocales(locales: readonly string[]): LocaleLanguage {
  const first = locales[0];
  if (first !== undefined && first.toLowerCase().startsWith(FIRST_RUN_GUESS_PREFIX)) {
    return 'fa';
  }
  return 'en';
}

export function detectFirstRunLanguage(): LocaleLanguage {
  if (typeof navigator === 'undefined') {
    return 'en';
  }
  const languages =
    navigator.languages && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language];
  return guessLanguageFromLocales(languages);
}
