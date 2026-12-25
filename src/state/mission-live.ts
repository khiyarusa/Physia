import { create } from 'zustand';
import type { MissionLabId } from '../config/missions';
import type { MissionLiveState, MissionSnapshot } from '../missions/types';
import type { SimCommand } from '../sim/commands';
import type { SceneDocument } from '../sim/ir';

export interface MissionLabAdapter {
  readonly loadDoc: (doc: SceneDocument) => void;
  readonly applyCommand: (command: SimCommand) => void;
  readonly docNow: () => SceneDocument | null;
  readonly pause?: () => void;
}

interface LiveStore extends MissionLiveState {
  readonly activeMissionId: string | null;
  readonly activeLab: MissionLabId | null;
  readonly tick: number;
}

const initial: LiveStore = {
  lab: null,
  snapshot: null,
  sceneDoc: null,
  receivedAt: 0,
  activeMissionId: null,
  activeLab: null,
  tick: 0,
};

export const useMissionLiveStore = create<LiveStore>(() => ({ ...initial }));

let latestDoc: SceneDocument | null = null;
let missionInputLockedFlag = false;
let lastPublishAt = 0;
let latestSnapshot: MissionSnapshot | null = null;
const adapters = new Map<MissionLabId, MissionLabAdapter>();

export function beginMissionSession(lab: MissionLabId, missionId: string): void {
  lastPublishAt = 0;
  latestDoc = null;
  latestSnapshot = null;
  useMissionLiveStore.setState({
    lab,
    snapshot: null,
    sceneDoc: null,
    receivedAt: 0,
    activeMissionId: missionId,
    activeLab: lab,
    tick: 0,
  });
}

export function endMissionSession(): void {
  latestDoc = null;
  latestSnapshot = null;
  useMissionLiveStore.setState({ ...initial });
}

export function missionSessionActiveFor(lab: MissionLabId): boolean {
  return useMissionLiveStore.getState().activeLab === lab;
}

export function registerMissionAdapter(lab: MissionLabId, adapter: MissionLabAdapter): () => void {
  adapters.set(lab, adapter);
  return () => {
    if (adapters.get(lab) === adapter) adapters.delete(lab);
  };
}

export function setMissionInputLocked(locked: boolean): void {
  missionInputLockedFlag = locked;
}

export function missionInputLocked(): boolean {
  return missionInputLockedFlag;
}

export function getMissionAdapter(lab: MissionLabId): MissionLabAdapter | null {
  return adapters.get(lab) ?? null;
}

export function publishMissionSnapshot(
  lab: MissionLabId,
  snapshot: MissionSnapshot,
  doc?: SceneDocument | null,
): void {
  if (useMissionLiveStore.getState().activeLab !== lab) return;
  if (doc) latestDoc = doc;
  latestSnapshot = snapshot;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  lastPublishAt = now;
  useMissionLiveStore.setState((prev) => ({
    lab,
    snapshot,
    sceneDoc: latestDoc,
    receivedAt: now,
    tick: prev.tick + 1,
  }));
}

export function forcePublishMissionSnapshot(lab: MissionLabId): void {
  if (useMissionLiveStore.getState().activeLab !== lab) return;
  if (!latestSnapshot) return;
  lastPublishAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  useMissionLiveStore.setState((prev) => ({
    lab,
    snapshot: latestSnapshot,
    sceneDoc: latestDoc,
    receivedAt: lastPublishAt,
    tick: prev.tick + 1,
  }));
}

export function getLatestMissionSnapshot(): MissionSnapshot | null {
  return latestSnapshot;
}
