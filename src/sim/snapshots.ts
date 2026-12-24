import { SIM_CONFIG } from '../config/sim';

export interface SnapshotEntry {
  readonly stepIndex: number;
  readonly simTime: number;
  readonly bytes: Uint8Array;
  readonly rngState: number;
  readonly hash: string;
}

export interface SnapshotRingStats {
  readonly count: number;
  readonly capacity: number;
  readonly bytes: number;
  readonly oldestStep: number | null;
  readonly newestStep: number | null;
}

export class SnapshotRing {
  private readonly entries: SnapshotEntry[] = [];
  private readonly capacity: number;

  constructor(snapshotBytes: number) {
    const safeBytes = Math.max(1, snapshotBytes);
    const byBudget = Math.floor(SIM_CONFIG.snapshots.budgetBytes / safeBytes);
    this.capacity =
      byBudget >= SIM_CONFIG.snapshots.maxSnapshots
        ? SIM_CONFIG.snapshots.maxSnapshots
        : Math.max(1, Math.min(300, byBudget));
  }

  get length(): number {
    return this.entries.length;
  }

  capture(entry: SnapshotEntry): void {
    const last = this.entries[this.entries.length - 1];
    if (last && last.stepIndex === entry.stepIndex) {
      this.entries[this.entries.length - 1] = entry;
      return;
    }
    this.entries.push(entry);
    while (this.entries.length > this.capacity) {
      this.entries.shift();
    }
  }

  atOrBefore(stepIndex: number): SnapshotEntry | null {
    let found: SnapshotEntry | null = null;
    for (const entry of this.entries) {
      if (entry.stepIndex <= stepIndex) {
        found = entry;
      } else {
        break;
      }
    }
    return found ?? this.entries[0] ?? null;
  }

  truncateAfter(stepIndex: number): SnapshotEntry[] {
    const removed: SnapshotEntry[] = [];
    while (this.entries.length > 0) {
      const last = this.entries[this.entries.length - 1];
      if (!last || last.stepIndex <= stepIndex) {
        break;
      }
      removed.unshift(this.entries.pop() as SnapshotEntry);
    }
    return removed;
  }

  all(): readonly SnapshotEntry[] {
    return this.entries;
  }

  stats(): SnapshotRingStats {
    let bytes = 0;
    for (const entry of this.entries) {
      bytes += entry.bytes.byteLength;
    }
    return {
      count: this.entries.length,
      capacity: this.capacity,
      bytes,
      oldestStep: this.entries[0]?.stepIndex ?? null,
      newestStep: this.entries[this.entries.length - 1]?.stepIndex ?? null,
    };
  }

  clear(): void {
    this.entries.length = 0;
  }
}
