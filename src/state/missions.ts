import { create } from 'zustand';
import { MECHANICS_CONFIG } from '../config/mechanics';
import { MISSIONS } from '../labs/mechanics/missions';
import type { MissionProgressEntry } from '../labs/mechanics/types';

const STORAGE_KEY = MECHANICS_CONFIG.missions.progressStorageKey;
const SCHEMA_VERSION = 1;

interface StoredProgress {
  readonly schema: number;
  readonly progress: MissionProgressEntry[];
}

function defaultEntry(id: string): MissionProgressEntry {
  return { id, completed: false, completedAt: null, attempts: 0, hintsUnlocked: 0 };
}

function readStorage(): Record<string, MissionProgressEntry> {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as Partial<StoredProgress>;
    if (parsed.schema !== SCHEMA_VERSION || !Array.isArray(parsed.progress)) {
      return {};
    }
    const map: Record<string, MissionProgressEntry> = {};
    for (const entry of parsed.progress) {
      if (
        entry &&
        typeof entry.id === 'string' &&
        typeof entry.completed === 'boolean' &&
        typeof entry.attempts === 'number' &&
        typeof entry.hintsUnlocked === 'number'
      ) {
        map[entry.id] = {
          id: entry.id,
          completed: entry.completed,
          completedAt: typeof entry.completedAt === 'string' ? entry.completedAt : null,
          attempts: Math.max(0, Math.floor(entry.attempts)),
          hintsUnlocked: Math.min(3, Math.max(0, Math.floor(entry.hintsUnlocked))),
        };
      }
    }
    return map;
  } catch {
    return {};
  }
}

function writeStorage(progress: Record<string, MissionProgressEntry>): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const payload: StoredProgress = {
      schema: SCHEMA_VERSION,
      progress: Object.values(progress),
    };
    const json = JSON.stringify(payload);
    if (json.length > MECHANICS_CONFIG.missions.maxProgressBytes) {
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Storage quota or private mode: progress stays in memory for this session.
  }
}

export function exportMissionProgressJson(
  progress: Readonly<Record<string, MissionProgressEntry>>,
): string {
  const payload: StoredProgress = {
    schema: SCHEMA_VERSION,
    progress: Object.values(progress),
  };
  return JSON.stringify(payload, null, 2);
}

export function importMissionProgressJson(json: string): {
  readonly ok: boolean;
  readonly progress: Record<string, MissionProgressEntry>;
} {
  try {
    const parsed = JSON.parse(json) as Partial<StoredProgress>;
    if (parsed.schema !== SCHEMA_VERSION || !Array.isArray(parsed.progress)) {
      return { ok: false, progress: {} };
    }
    const progress: Record<string, MissionProgressEntry> = {};
    for (const entry of parsed.progress) {
      if (
        entry &&
        typeof entry.id === 'string' &&
        typeof entry.completed === 'boolean' &&
        typeof entry.attempts === 'number' &&
        typeof entry.hintsUnlocked === 'number'
      ) {
        progress[entry.id] = {
          id: entry.id,
          completed: entry.completed,
          completedAt: typeof entry.completedAt === 'string' ? entry.completedAt : null,
          attempts: Math.max(0, Math.floor(entry.attempts)),
          hintsUnlocked: Math.min(3, Math.max(0, Math.floor(entry.hintsUnlocked))),
        };
      }
    }
    return { ok: true, progress };
  } catch {
    return { ok: false, progress: {} };
  }
}

interface MissionStoreState {
  readonly hydrated: boolean;
  readonly progress: Record<string, MissionProgressEntry>;
  hydrate: () => void;
  entry: (id: string) => MissionProgressEntry;
  completeMission: (id: string) => void;
  recordAttempt: (id: string) => void;
  unlockHint: (id: string) => void;
  resetProgress: () => void;
  importProgress: (progress: Record<string, MissionProgressEntry>) => void;
}

export const useMissionStore = create<MissionStoreState>((set, get) => ({
  hydrated: false,
  progress: {},
  hydrate: () => {
    const progress = readStorage();
    set({ hydrated: true, progress });
  },
  entry: (id) => get().progress[id] ?? defaultEntry(id),
  completeMission: (id) => {
    const current = get().progress;
    const existing = current[id] ?? defaultEntry(id);
    if (existing.completed) {
      return;
    }
    const next = {
      ...current,
      [id]: {
        ...existing,
        completed: true,
        completedAt: new Date().toISOString(),
      },
    };
    writeStorage(next);
    set({ progress: next });
  },
  recordAttempt: (id) => {
    const current = get().progress;
    const existing = current[id] ?? defaultEntry(id);
    const attempts = existing.attempts + 1;
    const unlocksFirstHint = attempts >= MECHANICS_CONFIG.missions.failureHintAttempts;
    const next = {
      ...current,
      [id]: {
        ...existing,
        attempts,
        hintsUnlocked: unlocksFirstHint
          ? Math.max(1, existing.hintsUnlocked)
          : existing.hintsUnlocked,
      },
    };
    writeStorage(next);
    set({ progress: next });
  },
  unlockHint: (id) => {
    const current = get().progress;
    const existing = current[id] ?? defaultEntry(id);
    const next = {
      ...current,
      [id]: {
        ...existing,
        hintsUnlocked: Math.min(3, existing.hintsUnlocked + 1),
      },
    };
    writeStorage(next);
    set({ progress: next });
  },
  resetProgress: () => {
    writeStorage({});
    set({ progress: {} });
  },
  importProgress: (progress) => {
    writeStorage(progress);
    set({ progress });
  },
}));

export function allMissionIds(): string[] {
  return MISSIONS.map((mission) => mission.id);
}
