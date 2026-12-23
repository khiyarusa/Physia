import type { SettingsStorage } from '../platform/types';

export type { SettingsStorage };

export function createMemoryStorage(initial: string | null = null): SettingsStorage & {
  readonly value: () => string | null;
  readonly writes: () => number;
} {
  let stored = initial;
  let writeCount = 0;
  return {
    async read() {
      return stored;
    },
    async write(json: string) {
      stored = json;
      writeCount += 1;
    },
    value() {
      return stored;
    },
    writes() {
      return writeCount;
    },
  };
}
