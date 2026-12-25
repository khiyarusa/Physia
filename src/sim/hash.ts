import { SIM_CONFIG } from '../config/sim';

const HEX_WIDTH = 16;

/**
 * FNV-1a 64-bit over quantized doubles (1e-9) + stepIndex, as hex string.
 * Same inputs + same machine => identical hash (deep/02 §8).
 */
export function hashState(state: ArrayLike<number>, stepIndex: number): string {
  let hash: bigint = SIM_CONFIG.hash.fnvOffset;
  const prime: bigint = SIM_CONFIG.hash.fnvPrime;
  const mask = 0xffffffffffffffffn;
  const quantize = SIM_CONFIG.hash.quantizeScale;

  const mixByte = (byte: number) => {
    hash ^= BigInt(byte & 0xff);
    hash = (hash * prime) & mask;
  };

  const mixNumber = (value: number) => {
    let quantized = Math.round(value * quantize);
    if (!Number.isFinite(quantized)) {
      quantized = 0;
    }
    let n = BigInt(quantized);
    if (n < 0n) {
      n += 1n << 64n;
    }
    for (let byte = 0; byte < 8; byte += 1) {
      mixByte(Number((n >> BigInt(byte * 8)) & 0xffn));
    }
  };

  for (let i = 0; i < state.length; i += 1) {
    mixNumber(state[i] ?? 0);
  }
  mixNumber(stepIndex);
  return hash.toString(16).padStart(HEX_WIDTH, '0');
}

/** FNV-1a 64-bit over UTF-16 code units of a string (stable scene fingerprint). */
export function hashText(text: string): string {
  let hash: bigint = SIM_CONFIG.hash.fnvOffset;
  const prime: bigint = SIM_CONFIG.hash.fnvPrime;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    hash ^= BigInt(code & 0xff);
    hash = (hash * prime) & mask;
    hash ^= BigInt((code >> 8) & 0xff);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(HEX_WIDTH, '0');
}
