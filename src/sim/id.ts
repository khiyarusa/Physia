import { SIM_CONFIG } from '../config/sim';

const HEX_RADIX = 16;
const PART_PAD = 16;

/**
 * Deterministic ULID-like sortable id (hex-based; 26 chars, uppercase).
 * Pure: no Date/Math.random, so tests and worker paths are reproducible.
 */
export function createStableId(seed: number, sequence: number): string {
  const seedPart = (seed >>> 0)
    .toString(HEX_RADIX)
    .toUpperCase()
    .padStart(PART_PAD, '0')
    .slice(-10);
  const seqPart = (sequence >>> 0).toString(HEX_RADIX).toUpperCase().padStart(PART_PAD, '0');
  const raw = `${seedPart}${seqPart}`;
  const alphabet = SIM_CONFIG.id.alphabet;
  let encoded = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    encoded += alphabet[code % alphabet.length] ?? '0';
  }
  return encoded;
}

export const SIM_EPOCH_ISO = '1970-01-01T00:00:00.000Z';
