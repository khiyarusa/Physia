import type { TranslationKey } from '../../i18n';

/** Translates registry label keys even when a duplicate suffix was appended. */
export function translateDataLabel(label: string, t: (key: TranslationKey) => string): string {
  if (label.startsWith('data.q.')) {
    const match = label.match(/^(\S+)(.*)$/);
    if (match) {
      return `${t(match[1] as TranslationKey)}${match[2] ?? ''}`;
    }
  }
  return label;
}
