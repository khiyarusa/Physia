import { MISSIONS_CONFIG, type MissionLabId } from '../config/missions';
import { parseMission } from './model';
import type { MissionDef } from './types';

const MODULES = import.meta.glob('../content/missions/*.mission.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

function parseCatalog(): MissionDef[] {
  const missions: MissionDef[] = [];
  for (const [path, raw] of Object.entries(MODULES)) {
    const parsed = parseMission(raw);
    if (parsed.ok && parsed.mission) missions.push(parsed.mission);
    else console.warn(`Invalid mission file ${path}:`, parsed.errors);
  }
  missions.sort((a, b) => a.id.localeCompare(b.id));
  return missions;
}

export const MISSION_CATALOG: readonly MissionDef[] = parseCatalog();

export function getMission(id: string): MissionDef | null {
  return MISSION_CATALOG.find((m) => m.id === id) ?? null;
}

export function missionCount(): number {
  return MISSION_CATALOG.length;
}

export function missionsByLab(lab: MissionLabId): readonly MissionDef[] {
  return MISSION_CATALOG.filter((m) => m.lab === lab);
}

export function missionsForPath(pathId: string): readonly MissionDef[] {
  const path = MISSIONS_CONFIG.paths.find((p) => p.id === pathId);
  if (!path) return [];
  return path.missions.map((id) => getMission(id)).filter((m): m is MissionDef => Boolean(m));
}

export function missionLab(id: string): MissionLabId | null {
  return getMission(id)?.lab ?? null;
}

export function missionCountsByLab(): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const m of MISSION_CATALOG) counts[m.lab] = (counts[m.lab] ?? 0) + 1;
  return counts;
}
