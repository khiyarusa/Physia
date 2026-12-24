import { SIM_CONFIG } from '../config/sim';

function roundSignificant(value: number): number {
  if (!Number.isFinite(value)) {
    throw new TypeError('Cannot canonicalize non-finite number.');
  }
  if (value === 0) {
    return 0;
  }
  const rounded = Number(value.toPrecision(SIM_CONFIG.canonical.significantDigits));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function canonicalize(value: unknown): unknown {
  if (typeof value === 'number') {
    return roundSignificant(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) {
        sorted[key] = canonicalize(record[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: unknown, options?: { readonly compact?: boolean }): string {
  const canonical = canonicalize(value);
  if (options?.compact) {
    return JSON.stringify(canonical);
  }
  return JSON.stringify(canonical, null, SIM_CONFIG.canonical.indentSpaces);
}

export function canonicalBytes(value: unknown, options?: { readonly compact?: boolean }): string {
  return canonicalJson(value, options);
}
