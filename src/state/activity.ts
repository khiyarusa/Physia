/** Attract-mode guards shared by renderer, dialogs, recorder and missions. */
type GuardKind = 'dialog' | 'recording' | 'mission';

const counts: Record<GuardKind, number> = { dialog: 0, recording: 0, mission: 0 };
let settingsBlocked = false;

export function acquireAttractBlock(kind: GuardKind): () => void {
  counts[kind] += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    counts[kind] = Math.max(0, counts[kind] - 1);
  };
}

export function setAttractSettingsBlocked(blocked: boolean): void {
  settingsBlocked = blocked;
}

export function isAttractBlocked(): boolean {
  return settingsBlocked || counts.dialog > 0 || counts.recording > 0 || counts.mission > 0;
}

export function attractGuardCounts(): Readonly<Record<GuardKind, number>> {
  return { ...counts };
}

export function resetAttractGuardsForTest(): void {
  counts.dialog = 0;
  counts.recording = 0;
  counts.mission = 0;
  settingsBlocked = false;
}
