/** Normalization and fuzzy subsequence scoring for fa/en command search. */

const FA_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;

export function normalizeFa(text: string): string {
  return text
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ۀ/g, 'ه')
    .replace(/ة/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ی')
    .replace(/\u200c|\u200d|\u200e|\u200f/g, '')
    .replace(FA_DIACRITICS, '');
}

export function normalizeText(text: string): string {
  const persian = normalizeFa(text);
  return persian
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const TRANSLIT: Readonly<Record<string, string>> = {
  ا: 'a',
  آ: 'a',
  ب: 'b',
  پ: 'p',
  ت: 't',
  ث: 's',
  ج: 'j',
  چ: 'ch',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'z',
  ر: 'r',
  ز: 'z',
  ژ: 'zh',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'z',
  ط: 't',
  ظ: 'z',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'gh',
  ک: 'k',
  گ: 'g',
  ل: 'l',
  م: 'm',
  ن: 'n',
  و: 'v',
  ه: 'h',
  ی: 'y',
  ء: '',
  ة: 'h',
  ي: 'y',
  ك: 'k',
};

/** Rough Latin transliteration so "estekak" style queries can find Persian terms. */
export function transliterate(text: string): string {
  let out = '';
  for (const ch of normalizeFa(text)) {
    if (ch in TRANSLIT) {
      out += TRANSLIT[ch]!;
    } else if (ch === ' ' || ch === '-' || ch === '\t') {
      out += ' ';
    } else if (/[a-z0-9]/i.test(ch)) {
      out += ch.toLowerCase();
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

const normalizeCache = new Map<string, string>();
const translitCache = new Map<string, string>();

function cachedNormalize(text: string): string {
  const hit = normalizeCache.get(text);
  if (hit !== undefined) return hit;
  const value = normalizeText(text);
  if (normalizeCache.size > 8000) normalizeCache.clear();
  normalizeCache.set(text, value);
  return value;
}

function cachedTranslit(text: string): string {
  const hit = translitCache.get(text);
  if (hit !== undefined) return hit;
  const value = transliterate(text);
  if (translitCache.size > 8000) translitCache.clear();
  translitCache.set(text, value);
  return value;
}

function hasPersian(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

const fieldInfoCache = new Map<string, { readonly hay: string; readonly persian: boolean }>();

function fieldInfo(text: string): { readonly hay: string; readonly persian: boolean } {
  const hit = fieldInfoCache.get(text);
  if (hit) return hit;
  const info = { hay: cachedNormalize(text), persian: hasPersian(text) };
  if (fieldInfoCache.size > 10000) fieldInfoCache.clear();
  fieldInfoCache.set(text, info);
  return info;
}

const MAX_TRANSLIT_FIELD = 48;

export interface FuzzyMatch {
  readonly score: number;
  readonly positions: readonly number[];
}

function scoreOne(needle: string, haystack: string): number | null {
  if (needle.length === 0) return 0;
  if (haystack.length === 0 || haystack.length < needle.length) return null;
  if (haystack === needle) return 1000;
  if (haystack.startsWith(needle)) return 800 - haystack.length;
  const at = haystack.indexOf(needle);
  if (at >= 0) {
    const wordStart = at === 0 || haystack[at - 1] === ' ' || haystack[at - 1] === '-';
    return (wordStart ? 720 : 600) - at * 2;
  }
  // Subsequence scan with word-start and consecutive-run bonuses.
  let hi = 0;
  let first = -1;
  let last = -1;
  let run = 0;
  let longestRun = 0;
  let wordStarts = 0;
  let gaps = 0;
  for (let ni = 0; ni < needle.length; ni += 1) {
    const ch = needle[ni]!;
    let found = -1;
    while (hi < haystack.length) {
      if (haystack[hi] === ch) {
        found = hi;
        break;
      }
      hi += 1;
    }
    if (found < 0) return null;
    if (first < 0) first = found;
    if (last >= 0) {
      if (found === last + 1) {
        run += 1;
        if (run > longestRun) longestRun = run;
      } else {
        gaps += found - last - 1;
        run = 0;
      }
    }
    const prev = found === 0 ? ' ' : haystack[found - 1]!;
    if (prev === ' ' || prev === '-' || prev === '_') wordStarts += 1;
    last = found;
    hi = found + 1;
  }
  const score =
    300 + wordStarts * 25 + longestRun * 18 - gaps * 4 - Math.max(0, last - first) - first;
  return score;
}

function scorePrepared(
  needle: string,
  translitQuery: string,
  hay: string,
  hayTranslit: string | null,
): number | null {
  let best = scoreOne(needle, hay);
  if (translitQuery.length > 0 && translitQuery !== needle) {
    const t = scoreOne(translitQuery, hay);
    if (t !== null && (best === null || t > best)) best = t;
  }
  if (hayTranslit) {
    const t = scoreOne(needle, hayTranslit);
    if (t !== null && (best === null || t > best)) best = t;
  }
  return best;
}

export function fuzzyScore(query: string, candidate: string): number | null {
  const needle = cachedNormalize(query);
  if (needle.length === 0) return 0;
  const info = fieldInfo(candidate);
  const hasPersianNeedle = hasPersian(needle);
  const translitQuery = hasPersianNeedle ? needle : cachedNormalize(transliterate(query));
  const hayTranslit =
    !hasPersianNeedle && info.persian && candidate.length <= MAX_TRANSLIT_FIELD
      ? cachedTranslit(candidate)
      : null;
  return scorePrepared(needle, translitQuery, info.hay, hayTranslit);
}

export interface FuzzyHit<T> {
  readonly item: T;
  readonly score: number;
  readonly index: number;
}

export function fuzzySearch<T>(
  query: string,
  items: readonly T[],
  fields: (item: T) => readonly string[],
  limit = 60,
): readonly FuzzyHit<T>[] {
  const needle = cachedNormalize(query);
  if (needle.length === 0) {
    return items.slice(0, limit).map((item, index) => ({ item, score: 0, index }));
  }
  const translitQuery = cachedNormalize(transliterate(query));
  const needTranslit = !hasPersian(needle);
  const hits: FuzzyHit<T>[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    let best: number | null = null;
    for (const field of fields(item)) {
      const info = fieldInfo(field);
      const hayTranslit =
        needTranslit && info.persian && field.length <= MAX_TRANSLIT_FIELD
          ? cachedTranslit(field)
          : null;
      const score = scorePrepared(needle, translitQuery, info.hay, hayTranslit);
      if (score !== null && (best === null || score > best)) best = score;
    }
    if (best !== null) hits.push({ item, score: best, index: i });
  }
  hits.sort((a, b) => b.score - a.score || a.index - b.index);
  return hits.slice(0, limit);
}

export interface PreparedFuzzyField {
  readonly hay: string;
  readonly translit: string | null;
}

export interface PreparedFuzzyEntry<T> {
  readonly item: T;
  readonly index: number;
  readonly fields: readonly PreparedFuzzyField[];
}

export type PreparedFuzzyIndex<T> = readonly PreparedFuzzyEntry<T>[];

/** Build the chunked/lazy search index once so queries stay within the 8 ms budget. */
export function prepareFuzzyIndex<T>(
  items: readonly T[],
  fields: (item: T) => readonly string[],
): PreparedFuzzyIndex<T> {
  return items.map((item, index) => ({
    item,
    index,
    fields: fields(item).map((field) => {
      const info = fieldInfo(field);
      return {
        hay: info.hay,
        translit: info.persian && field.length <= MAX_TRANSLIT_FIELD ? cachedTranslit(field) : null,
      };
    }),
  }));
}

export function fuzzySearchPrepared<T>(
  query: string,
  index: PreparedFuzzyIndex<T>,
  limit = 60,
): readonly FuzzyHit<T>[] {
  const needle = cachedNormalize(query);
  if (needle.length === 0) {
    return index.slice(0, limit).map((entry) => ({
      item: entry.item,
      score: 0,
      index: entry.index,
    }));
  }
  const hasPersianNeedle = hasPersian(needle);
  const translitQuery = hasPersianNeedle ? needle : cachedNormalize(transliterate(query));
  const useTranslit = !hasPersianNeedle;
  const hits: FuzzyHit<T>[] = [];
  const translitDiffers = translitQuery !== needle;
  for (const entry of index) {
    let best: number | null = null;
    for (const field of entry.fields) {
      let score = scoreOne(needle, field.hay);
      if (translitDiffers) {
        const tScore = scoreOne(translitQuery, field.hay);
        if (tScore !== null && (score === null || tScore > score)) score = tScore;
      }
      if (useTranslit && field.translit) {
        const tScore = scoreOne(needle, field.translit);
        if (tScore !== null && (score === null || tScore > score)) score = tScore;
      }
      if (score !== null && (best === null || score > best)) best = score;
    }
    if (best !== null) hits.push({ item: entry.item, score: best, index: entry.index });
  }
  hits.sort((a, b) => b.score - a.score || a.index - b.index);
  return hits.slice(0, limit);
}
