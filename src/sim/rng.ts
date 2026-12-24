export interface SimRng {
  next(): number;
  state(): number;
  setState(state: number): void;
}

const MULBERRY_INCREMENT = 0x6d2b79f5;
const SHIFT_A = 15;
const SHIFT_B = 7;
const SHIFT_C = 61;
const SHIFT_D = 14;
const UINT32_RANGE = 4294967296;

export function createSimRng(seed: number): SimRng {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + MULBERRY_INCREMENT) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> SHIFT_A), t | 1);
      t ^= t + Math.imul(t ^ (t >>> SHIFT_B), t | SHIFT_C);
      return ((t ^ (t >>> SHIFT_D)) >>> 0) / UINT32_RANGE;
    },
    state() {
      return state;
    },
    setState(nextState: number) {
      state = nextState >>> 0;
    },
  };
}
