import { MISSIONS_CONFIG } from '../config/missions';
import type { MissionDef } from './types';

export interface MissionPathDef {
  readonly id: string;
  readonly titleKey: string;
  readonly descKey: string;
  readonly missions: readonly string[];
}

export interface GraphCheckResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

export function missionPrerequisites(mission: MissionDef): string[] {
  return [...mission.prerequisites];
}

export function validateMissionGraph(
  missions: readonly MissionDef[],
  paths: readonly MissionPathDef[] = MISSIONS_CONFIG.paths,
): GraphCheckResult {
  const errors: string[] = [];
  const byId = new Map<string, MissionDef>();
  for (const mission of missions) {
    if (byId.has(mission.id)) errors.push(`duplicate mission id '${mission.id}'`);
    byId.set(mission.id, mission);
    for (const tag of mission.curriculumTags) {
      if (!(MISSIONS_CONFIG.curriculumTags as readonly string[]).includes(tag)) {
        errors.push(`${mission.id}: unknown curriculum tag '${tag}'`);
      }
    }
    if (
      mission.difficulty < MISSIONS_CONFIG.content.minDifficulty ||
      mission.difficulty > MISSIONS_CONFIG.content.maxDifficulty
    ) {
      errors.push(`${mission.id}: difficulty out of range`);
    }
    if (!mission.curriculumTags.length) errors.push(`${mission.id}: no curriculum tags`);
  }
  for (const mission of missions) {
    for (const pre of mission.prerequisites) {
      if (!byId.has(pre)) errors.push(`${mission.id}: missing prerequisite '${pre}'`);
      if (pre === mission.id) errors.push(`${mission.id}: self prerequisite`);
    }
  }
  // cycle detection
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string, trail: string[]): void => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      errors.push(`prerequisite cycle: ${[...trail, id].join(' -> ')}`);
      return;
    }
    visiting.add(id);
    const m = byId.get(id);
    if (m) for (const pre of m.prerequisites) visit(pre, [...trail, id]);
    visiting.delete(id);
    visited.add(id);
  };
  for (const mission of missions) visit(mission.id, []);

  // every mission reachable from a path start
  const inPaths = new Set<string>();
  for (const path of paths) {
    for (const id of path.missions) inPaths.add(id);
    let lastDiff = 0;
    let lastId = '';
    for (const id of path.missions) {
      const m = byId.get(id);
      if (!m) {
        errors.push(`path '${path.id}': unknown mission '${id}'`);
        continue;
      }
      if (m.difficulty < lastDiff) {
        errors.push(
          `path '${path.id}': difficulty drops at '${id}' (${lastDiff} -> ${m.difficulty} after '${lastId}')`,
        );
      }
      lastDiff = m.difficulty;
      lastId = id;
    }
  }
  for (const mission of missions) {
    if (!inPaths.has(mission.id))
      errors.push(`mission '${mission.id}' is not reachable from any path`);
  }
  return { ok: errors.length === 0, errors };
}

export function pathProgress(
  path: MissionPathDef,
  progress: Readonly<Record<string, { readonly stars: number }>>,
): { readonly completed: number; readonly total: number; readonly nextMissionId: string | null } {
  let completed = 0;
  let nextMissionId: string | null = null;
  for (const id of path.missions) {
    if ((progress[id]?.stars ?? 0) > 0) completed += 1;
    else if (nextMissionId === null) nextMissionId = id;
  }
  return { completed, total: path.missions.length, nextMissionId };
}

export function recommendedNext(
  missionId: string | null,
  pathId: string,
  missions: readonly MissionDef[],
  progress: Readonly<Record<string, { readonly stars: number }>>,
): string | null {
  const path = MISSIONS_CONFIG.paths.find((p) => p.id === pathId);
  if (!path) return null;
  const byId = new Map(missions.map((m) => [m.id, m]));
  const pathMissions = path.missions as readonly string[];
  if (missionId) {
    const idx = pathMissions.indexOf(missionId);
    if (idx >= 0) {
      for (let i = idx + 1; i < pathMissions.length; i += 1) {
        const candidate = pathMissions[i]!;
        const m = byId.get(candidate);
        if (!m) continue;
        const prereqsMet = m.prerequisites.every((p) => (progress[p]?.stars ?? 0) > 0);
        if ((progress[candidate]?.stars ?? 0) === 0 && prereqsMet) return candidate;
      }
    }
  }
  // fall back to first incomplete in path with prerequisites met
  for (const candidate of pathMissions) {
    const m = byId.get(candidate);
    if (!m) continue;
    if ((progress[candidate]?.stars ?? 0) > 0) continue;
    if (m.prerequisites.every((p) => (progress[p]?.stars ?? 0) > 0)) return candidate;
  }
  return null;
}

export function pathForMission(missionId: string): MissionPathDef | null {
  return (
    MISSIONS_CONFIG.paths.find((p) => (p.missions as readonly string[]).includes(missionId)) ?? null
  );
}
