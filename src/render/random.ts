/**
 * Seeded deterministic PRNG (mulberry32), used for any renderer randomness so
 * same seed => same frame/benchmark (deep/12 §11, deep/01 §12).
 */
export interface SeededRng {
  readonly next: () => number;
  readonly range: (min: number, max: number) => number;
  readonly state: () => number;
}

const MULBERRY_INCREMENT = 0x6d2b79f5;
const SHIFT_A = 15;
const SHIFT_B = 7;
const SHIFT_C = 61;
const SHIFT_D = 14;
const UINT32_RANGE = 4294967296;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX_RADIX = 16;
const HASH_HEX_WIDTH = 8;

export function mulberry32(seed: number): SeededRng {
  let state = seed >>> 0;
  const next = () => {
    state = (state + MULBERRY_INCREMENT) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> SHIFT_A), t | 1);
    t ^= t + Math.imul(t ^ (t >>> SHIFT_B), t | SHIFT_C);
    return ((t ^ (t >>> SHIFT_D)) >>> 0) / UINT32_RANGE;
  };
  return {
    next,
    range: (min, max) => min + (max - min) * next(),
    state: () => state,
  };
}

export function hashNumbers(values: readonly number[]): string {
  // FNV-1a over the concatenated float bits; used by determinism tests.
  let hash = FNV_OFFSET;
  const buffer = new Float64Array(values);
  const bytes = new Uint8Array(buffer.buffer);
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash.toString(HEX_RADIX).padStart(HASH_HEX_WIDTH, '0');
}
