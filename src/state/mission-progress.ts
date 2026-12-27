import { create } from 'zustand';
import { MISSIONS_CONFIG } from '../config/missions';
import {
  defaultProgress,
  mergeProgress,
  migrateLegacyMechanicsProgress,
  parseProgressJson,
  serializeProgress,
  type MissionProgressEntry,
  type MissionSessionSave,
  type ProgressV1,
} from '../missions/progress';

function readStorage(): ProgressV1 {
  if (typeof window === 'undefined') return defaultProgress();
  try {
    const raw = window.localStorage.getItem(MISSIONS_CONFIG.storage.progressKey);
    if (!raw) {
      const legacy = window.localStorage.getItem(MISSIONS_CONFIG.storage.legacyMechanicsKey);
      if (legacy) {
        const migrated = migrateLegacyMechanicsProgress(legacy);
        if (migrated.ok) {
          writeStorage(migrated.progress);
          return migrated.progress;
        }
      }
      return defaultProgress();
    }
    const parsed = parseProgressJson(raw);
    return parsed.ok ? parsed.progress : defaultProgress();
  } catch {
    return defaultProgress();
  }
}

function writeStorage(progress: ProgressV1): void {
  if (typeof window === 'undefined') return;
  try {
    const json = serializeProgress(progress);
    if (json.length > MISSIONS_CONFIG.storage.maxProgressBytes) return;
    window.localStorage.setItem(MISSIONS_CONFIG.storage.progressKey, json);
  } catch {
    // quota or private mode: keep in memory
  }
}

interface ProgressStoreState {
  readonly hydrated: boolean;
  readonly progress: ProgressV1;
  hydrate: () => void;
  saveMissionEntry: (id: string, entry: MissionProgressEntry) => void;
  setPathCurrent: (pathId: string, missionId: string | null) => void;
  saveSession: (session: MissionSessionSave | null) => void;
  importJson: (json: string) => { readonly ok: boolean; readonly error?: string };
  exportJson: () => string;
  resetAll: () => void;
}

export const useMissionProgressStore = create<ProgressStoreState>((set, get) => ({
  hydrated: false,
  progress: defaultProgress(),
  hydrate: () => {
    set({ hydrated: true, progress: readStorage() });
  },
  saveMissionEntry: (id, entry) => {
    const cur = get().progress;
    const existing = cur.missions[id];
    const nextEntry: MissionProgressEntry =
      existing && existing.stars > entry.stars
        ? {
            ...entry,
            stars: existing.stars,
            ...(existing.completedAt !== undefined
              ? { completedAt: existing.completedAt }
              : entry.completedAt !== undefined
                ? { completedAt: entry.completedAt }
                : {}),
            predictions: { ...existing.predictions, ...entry.predictions },
            bestMetrics: { ...existing.bestMetrics, ...entry.bestMetrics },
          }
        : entry;
    const next: ProgressV1 = {
      ...cur,
      missions: { ...cur.missions, [id]: nextEntry },
    };
    writeStorage(next);
    set({ progress: next });
  },
  setPathCurrent: (pathId, missionId) => {
    const cur = get().progress;
    const paths = { ...cur.paths };
    paths[pathId] = missionId ? { currentMissionId: missionId } : {};
    const next: ProgressV1 = { ...cur, paths };
    writeStorage(next);
    set({ progress: next });
  },
  saveSession: (session) => {
    const cur = get().progress;
    const { session: _old, ...rest } = cur;
    void _old;
    const next: ProgressV1 = session ? { ...rest, session } : rest;
    writeStorage(next);
    set({ progress: next });
  },
  importJson: (json) => {
    const parsed = parseProgressJson(json);
    if (!parsed.ok) return { ok: false, error: parsed.error ?? 'invalid progress file' };
    const merged = mergeProgress(get().progress, parsed.progress);
    writeStorage(merged);
    set({ progress: merged });
    return { ok: true };
  },
  exportJson: () => serializeProgress(get().progress),
  resetAll: () => {
    const next = defaultProgress(get().progress.settings.locale);
    writeStorage(next);
    set({ progress: next });
  },
}));

export function readStoredProgress(): ProgressV1 {
  return readStorage();
}

export function readStoredSession(): MissionSessionSave | null {
  return readStoredProgress().session ?? null;
}

export function writeSessionDirect(session: MissionSessionSave): void {
  const cur = readStoredProgress();
  const { session: _old, ...rest } = cur;
  void _old;
  writeStorage({ ...rest, session });
}
