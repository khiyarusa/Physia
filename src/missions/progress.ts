import { MISSIONS_CONFIG } from '../config/missions';
import type { MissionLabId } from '../config/missions';

export interface MissionProgressEntry {
  readonly stars: 0 | 1 | 2 | 3;
  readonly attempts: number;
  readonly hintsUsed: number;
  readonly bestMetrics: Readonly<Record<string, number>>;
  readonly predictions: Readonly<
    Record<string, { readonly choice: string; readonly correct: boolean }>
  >;
  readonly completedAt?: string;
  readonly showedSolution?: boolean;
}

export interface MissionSessionSave {
  readonly missionId: string;
  readonly stepIndex: number;
  readonly hintsUsed: number;
  readonly predictions: Readonly<
    Record<string, { readonly choice: string; readonly correct: boolean }>
  >;
  readonly sceneJson: string;
  readonly sceneHash: string;
  readonly savedAt: string;
}

export interface ProgressV1 {
  readonly version: 1;
  readonly missions: Readonly<Record<string, MissionProgressEntry>>;
  readonly paths: Readonly<Record<string, { readonly currentMissionId?: string }>>;
  readonly settings: { readonly locale: 'fa' | 'en'; readonly reducedMotion: boolean };
  readonly session?: MissionSessionSave;
}

function coerceEntry(raw: unknown): MissionProgressEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  const stars = typeof e.stars === 'number' && Number.isFinite(e.stars) ? e.stars : 0;
  const attempts = typeof e.attempts === 'number' && Number.isFinite(e.attempts) ? e.attempts : 1;
  const hintsUsed =
    typeof e.hintsUsed === 'number' && Number.isFinite(e.hintsUsed) ? e.hintsUsed : 0;
  const bestMetrics =
    e.bestMetrics && typeof e.bestMetrics === 'object' && !Array.isArray(e.bestMetrics)
      ? { ...(e.bestMetrics as Record<string, number>) }
      : {};
  const predictions =
    e.predictions && typeof e.predictions === 'object' && !Array.isArray(e.predictions)
      ? { ...(e.predictions as MissionProgressEntry['predictions']) }
      : {};
  return {
    stars: Math.max(0, Math.min(3, Math.floor(stars))) as 0 | 1 | 2 | 3,
    attempts: Math.max(0, Math.floor(attempts)),
    hintsUsed: Math.max(0, Math.floor(hintsUsed)),
    bestMetrics,
    predictions,
    ...(typeof e.completedAt === 'string' ? { completedAt: e.completedAt } : {}),
    ...(e.showedSolution === true ? { showedSolution: true } : {}),
  };
}

/**
 * Stage-26 migration for the stage-03 mechanics progress blob
 * (`physia.missions.v1`): either `{ missions: { id: entry } }` or a direct
 * `{ id: entry }` map. Missing fields default safely; malformed input rejects.
 */
export function migrateLegacyMechanicsProgress(json: string): {
  readonly ok: boolean;
  readonly progress: ProgressV1;
  readonly error?: string;
} {
  if (json.length > MISSIONS_CONFIG.storage.maxImportBytes) {
    return { ok: false, progress: defaultProgress(), error: 'file too large' };
  }
  try {
    const raw = JSON.parse(json) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, progress: defaultProgress(), error: 'invalid JSON' };
    }
    const record = raw as Record<string, unknown>;
    const source =
      record.missions && typeof record.missions === 'object' && !Array.isArray(record.missions)
        ? (record.missions as Record<string, unknown>)
        : record;
    const missions: Record<string, MissionProgressEntry> = {};
    for (const [id, value] of Object.entries(source)) {
      if (id === 'version' || id === 'schemaVersion' || id === 'settings') continue;
      const entry = coerceEntry(value);
      if (entry) missions[id] = entry;
    }
    if (Object.keys(missions).length === 0 && Object.keys(source).length > 0) {
      return { ok: false, progress: defaultProgress(), error: 'unsupported schema' };
    }
    return { ok: true, progress: { ...defaultProgress(), missions } };
  } catch {
    return { ok: false, progress: defaultProgress(), error: 'invalid JSON' };
  }
}

export function defaultProgress(locale: 'fa' | 'en' = 'en'): ProgressV1 {
  return {
    version: 1,
    missions: {},
    paths: {},
    settings: { locale, reducedMotion: false },
  };
}

export function emptyMissionEntry(): MissionProgressEntry {
  return {
    stars: 0,
    attempts: 0,
    hintsUsed: 0,
    bestMetrics: {},
    predictions: {},
  };
}

export function fnvHash(input: string): string {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < input.length; i += 1) {
    h ^= BigInt(input.charCodeAt(i));
    h = (h * prime) & mask;
  }
  return h.toString(16).padStart(16, '0');
}

export function isValidProgressEntry(value: unknown): value is MissionProgressEntry {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.stars === 'number' &&
    e.stars >= 0 &&
    e.stars <= 3 &&
    Number.isInteger(e.stars) &&
    typeof e.attempts === 'number' &&
    e.attempts >= 0 &&
    typeof e.hintsUsed === 'number' &&
    e.hintsUsed >= 0 &&
    typeof e.bestMetrics === 'object' &&
    e.bestMetrics !== null &&
    typeof e.predictions === 'object' &&
    e.predictions !== null
  );
}

export function parseProgressJson(json: string): {
  readonly ok: boolean;
  readonly progress: ProgressV1;
  readonly error?: string;
} {
  if (json.length > MISSIONS_CONFIG.storage.maxImportBytes) {
    return { ok: false, progress: defaultProgress(), error: 'file too large' };
  }
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    // Accept v1 and the v2.0 shape (same fields, version 2) without wiping progress;
    // canonical in-memory/storage form stays v1 for backwards compatibility.
    if (
      (raw.version !== 1 && raw.version !== 2) ||
      typeof raw.missions !== 'object' ||
      raw.missions === null
    ) {
      return { ok: false, progress: defaultProgress(), error: 'unsupported schema' };
    }
    const missions: Record<string, MissionProgressEntry> = {};
    for (const [id, entry] of Object.entries(raw.missions as Record<string, unknown>)) {
      if (!isValidProgressEntry(entry)) continue;
      missions[id] = {
        stars: Math.max(0, Math.min(3, Math.floor(entry.stars))) as 0 | 1 | 2 | 3,
        attempts: Math.max(0, Math.floor(entry.attempts)),
        hintsUsed: Math.max(0, Math.floor(entry.hintsUsed)),
        bestMetrics: { ...entry.bestMetrics },
        predictions: { ...entry.predictions },
        ...(typeof entry.completedAt === 'string' ? { completedAt: entry.completedAt } : {}),
        ...(entry.showedSolution === true ? { showedSolution: true } : {}),
      };
    }
    const paths: Record<string, { readonly currentMissionId?: string }> = {};
    if (raw.paths && typeof raw.paths === 'object') {
      for (const [id, p] of Object.entries(raw.paths as Record<string, unknown>)) {
        if (p && typeof p === 'object') {
          const cur = (p as Record<string, unknown>).currentMissionId;
          paths[id] = typeof cur === 'string' ? { currentMissionId: cur } : {};
        }
      }
    }
    const rawSettings = (raw.settings ?? {}) as Record<string, unknown>;
    const settings = {
      locale: rawSettings.locale === 'fa' ? ('fa' as const) : ('en' as const),
      reducedMotion: rawSettings.reducedMotion === true,
    };
    let session: MissionSessionSave | undefined;
    if (raw.session && typeof raw.session === 'object') {
      const s = raw.session as Record<string, unknown>;
      if (
        typeof s.missionId === 'string' &&
        typeof s.stepIndex === 'number' &&
        typeof s.hintsUsed === 'number' &&
        typeof s.sceneJson === 'string' &&
        typeof s.sceneHash === 'string' &&
        typeof s.savedAt === 'string'
      ) {
        session = {
          missionId: s.missionId,
          stepIndex: Math.max(0, Math.floor(s.stepIndex)),
          hintsUsed: Math.max(0, Math.floor(s.hintsUsed)),
          predictions:
            s.predictions && typeof s.predictions === 'object'
              ? (s.predictions as MissionSessionSave['predictions'])
              : {},
          sceneJson: s.sceneJson,
          sceneHash: s.sceneHash,
          savedAt: s.savedAt,
        };
      }
    }
    return {
      ok: true,
      progress: {
        version: 1,
        missions,
        paths,
        settings,
        ...(session ? { session } : {}),
      },
    };
  } catch {
    return { ok: false, progress: defaultProgress(), error: 'invalid JSON' };
  }
}

export function serializeProgress(progress: ProgressV1): string {
  return JSON.stringify(progress, null, 2);
}

export function mergeProgress(existing: ProgressV1, imported: ProgressV1): ProgressV1 {
  const missions: Record<string, MissionProgressEntry> = { ...existing.missions };
  for (const [id, entry] of Object.entries(imported.missions)) {
    const cur = missions[id];
    if (!cur) {
      missions[id] = entry;
      continue;
    }
    if (entry.stars > cur.stars) {
      missions[id] = {
        ...entry,
        attempts: cur.attempts + entry.attempts,
      };
    } else {
      missions[id] = {
        ...cur,
        attempts: cur.attempts + entry.attempts,
        hintsUsed: Math.min(cur.hintsUsed, entry.hintsUsed),
        bestMetrics: { ...entry.bestMetrics, ...cur.bestMetrics },
        predictions: { ...entry.predictions, ...cur.predictions },
      };
    }
  }
  const paths: Record<string, { readonly currentMissionId?: string }> = { ...existing.paths };
  for (const [id, p] of Object.entries(imported.paths)) {
    if (!paths[id] && p.currentMissionId) paths[id] = p;
  }
  return {
    version: 1,
    missions,
    paths,
    settings: existing.settings,
    ...(existing.session ? { session: existing.session } : {}),
  };
}

export interface StarInput {
  readonly completed: boolean;
  readonly hintsUsed: number;
  readonly showedSolution: boolean;
  readonly eleganceTargetMet?: boolean;
}

/** 1 = completed; 2 = elegance target / hints ≤ 1; 3 = elegance beaten / no hints, no level-3 hint. */
export function computeStars(input: StarInput): 0 | 1 | 2 | 3 {
  if (!input.completed) return 0;
  if (input.showedSolution) return MISSIONS_CONFIG.stars.showSolutionCap as 1;
  if (input.hintsUsed <= 0) return 3;
  if (input.hintsUsed <= MISSIONS_CONFIG.stars.maxHintsForTwo || input.eleganceTargetMet) return 2;
  return 1;
}

export function makeSessionSave(
  missionId: string,
  stepIndex: number,
  hintsUsed: number,
  predictions: MissionSessionSave['predictions'],
  sceneJson: string,
  nowIso: string,
): MissionSessionSave {
  return {
    missionId,
    stepIndex,
    hintsUsed,
    predictions,
    sceneJson,
    sceneHash: fnvHash(sceneJson),
    savedAt: nowIso,
  };
}

export function validateSession(session: MissionSessionSave | undefined): {
  readonly ok: boolean;
  readonly sceneJson?: string;
} {
  if (!session) return { ok: false };
  if (session.sceneJson.length > MISSIONS_CONFIG.storage.maxProgressBytes) return { ok: false };
  if (fnvHash(session.sceneJson) !== session.sceneHash) return { ok: false };
  return { ok: true, sceneJson: session.sceneJson };
}

export function missionLabOf(_id: string, lab: MissionLabId): MissionLabId {
  return lab;
}
