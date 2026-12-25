import type { MissionLabId } from '../config/missions';
import type { SimCommand } from '../sim/commands';
import type { SceneDocument } from '../sim/ir';

export interface LocalizedText {
  readonly en: string;
  readonly fa: string;
}

export interface MissionWatch {
  readonly quantity: string;
  readonly target: number;
  readonly op: '>=' | '<=' | '==' | '>' | '<';
  readonly unit?: string;
}

export interface MissionStep {
  readonly id: string;
  readonly goalText: LocalizedText;
  readonly check: string;
  readonly watch?: MissionWatch;
  readonly hints: readonly [LocalizedText, LocalizedText, LocalizedText];
  readonly onComplete: LocalizedText;
  readonly solution?: LocalizedText;
  readonly missingText?: LocalizedText;
  readonly buildStep?: boolean;
}

export interface PredictOption {
  readonly id: string;
  readonly text: LocalizedText;
  readonly correct?: boolean;
  readonly feedback?: LocalizedText;
}

export interface PredictQuestion {
  readonly id: string;
  readonly atStep: string;
  readonly question: LocalizedText;
  readonly options: readonly PredictOption[];
  readonly explanation: LocalizedText;
}

export interface MissionReferenceStage {
  readonly label?: string;
  readonly doc?: SceneDocument;
  readonly commands?: readonly SimCommand[];
  readonly advanceSteps?: number;
  readonly extras?: {
    readonly probeX?: number;
    readonly probeY?: number;
    readonly phase?: number;
  };
}

export interface MissionDef {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly version: number;
  readonly lab: MissionLabId;
  readonly title: LocalizedText;
  readonly hook: LocalizedText;
  readonly law: LocalizedText;
  readonly modelCardRef: string;
  readonly difficulty: 1 | 2 | 3 | 4 | 5;
  readonly estimatedMinutes: number;
  readonly curriculumTags: readonly string[];
  readonly prerequisites: readonly string[];
  readonly steps: readonly MissionStep[];
  readonly predict: readonly PredictQuestion[];
  readonly elegance: { readonly maxHints?: number };
  readonly accessibility: LocalizedText;
  readonly reference: { readonly stages: readonly MissionReferenceStage[] };
  readonly setup: SceneDocument;
}

export interface MissionSnapshot {
  readonly lab: MissionLabId;
  readonly quantities: Readonly<Record<string, number>>;
  readonly events: Readonly<Record<string, number>>;
  readonly counts: Readonly<Record<string, number>>;
  readonly simTime: number;
}

export interface CheckEvalResult {
  readonly ok: boolean;
  readonly missing: readonly string[];
  readonly errors: readonly string[];
}

export interface MissionLiveState {
  readonly lab: MissionLabId | null;
  readonly snapshot: MissionSnapshot | null;
  readonly sceneDoc: SceneDocument | null;
  readonly receivedAt: number;
}
