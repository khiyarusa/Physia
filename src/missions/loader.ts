import { validateSceneDocument } from '../sim/validation';
import { beginMissionSession } from '../state/mission-live';
import { readStoredSession } from '../state/mission-progress';
import { getMission } from './catalog';
import { validateSession } from './progress';
import type { MissionDef } from './types';
import type { MissionLabId } from '../config/missions';
import type { SceneDocument } from '../sim/ir';

export function missionIdFromSearch(search: string): string | null {
  if (!search) return null;
  return new URLSearchParams(search).get('mission');
}

export interface MissionStart {
  readonly mission: MissionDef;
  readonly doc: SceneDocument;
  readonly resumed: boolean;
}

/** Called by each lab's mount effect when a mission URL parameter is present. */
export function startMissionForLab(lab: MissionLabId): MissionStart | null {
  if (typeof window === 'undefined') return null;
  const missionId = missionIdFromSearch(window.location.search);
  if (!missionId) return null;
  const mission = getMission(missionId);
  if (!mission || mission.lab !== lab) return null;
  beginMissionSession(lab, missionId);
  const session = readStoredSession();
  if (session && session.missionId === missionId) {
    const valid = validateSession(session);
    if (valid.ok && valid.sceneJson) {
      try {
        const parsed = JSON.parse(valid.sceneJson) as SceneDocument;
        const ok = validateSceneDocument(parsed);
        if (ok.valid && ok.doc) {
          return { mission, doc: ok.doc, resumed: true };
        }
      } catch {
        // fall back to mission setup
      }
    }
  }
  return {
    mission,
    doc: JSON.parse(JSON.stringify(mission.setup)) as SceneDocument,
    resumed: false,
  };
}

export function currentMissionId(): string | null {
  if (typeof window === 'undefined') return null;
  return missionIdFromSearch(window.location.search);
}
