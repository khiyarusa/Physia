import type { SceneDocument } from '../../sim/ir';
import type { MechanicsDiagnostics } from '../../sim/solvers';

export type LocaleCode = 'fa' | 'en';

export interface LocalizedText {
  readonly fa: string;
  readonly en: string;
}

export function localized(text: LocalizedText, locale: LocaleCode): string {
  return text[locale];
}

export type ExperimentParamValue = number | string;

export type ExperimentParams = Readonly<Record<string, ExperimentParamValue>>;

export type ExperimentVariable =
  | {
      readonly key: string;
      readonly kind: 'number';
      readonly label: LocalizedText;
      readonly unit: string;
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly defaultValue: number;
    }
  | {
      readonly key: string;
      readonly kind: 'select';
      readonly label: LocalizedText;
      readonly options: readonly { readonly value: string; readonly label: LocalizedText }[];
      readonly defaultValue: string;
    };

export interface ExperimentStep {
  readonly text: LocalizedText;
  readonly highlightEntityId?: string;
  /** Minimum simulated seconds before Next is enabled. */
  readonly minTimeSec?: number;
  /** Check id that must pass before Next is enabled. */
  readonly passCheckId?: string;
}

export interface ExperimentCheck {
  readonly id: string;
  readonly quantity: string;
  readonly label: LocalizedText;
  readonly unit: string;
  /** Plain-text formula shown next to the measured/analytic values. */
  readonly formula: LocalizedText;
  readonly analytic: (params: ExperimentParams) => number;
  readonly measuredKey: string;
  readonly tolerancePct?: number;
  readonly toleranceAbs?: number;
  readonly toleranceUnit?: string;
}

export interface ExperimentDef {
  readonly id: string;
  readonly order: number;
  readonly title: LocalizedText;
  readonly goal: LocalizedText;
  readonly why: LocalizedText;
  readonly commonMistake: LocalizedText;
  readonly hint: LocalizedText;
  /** Prediction prompt shown before running a stage-24 experiment. */
  readonly prediction?: LocalizedText;
  /** Short "what to notice" cue shown with the experiment card. */
  readonly whatToNotice?: LocalizedText;
  readonly steps: readonly ExperimentStep[];
  readonly variables: readonly ExperimentVariable[];
  readonly checks: readonly ExperimentCheck[];
  readonly buildScene: (params: ExperimentParams) => SceneDocument;
  readonly cameraKey?: string;
}

export interface ExperimentMeasurements {
  readonly values: Readonly<Record<string, number>>;
  readonly hasData: boolean;
  readonly progressNote?: 'settling' | 'measuring' | 'done';
}

export interface MeasurementUpdateInput {
  readonly time: number;
  readonly dt: number;
  readonly transforms: ReadonlyMap<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >;
  readonly velocities: ReadonlyMap<string, readonly [number, number, number]>;
  readonly diagnostics: MechanicsDiagnostics | null;
  readonly doc: SceneDocument;
  readonly events: {
    readonly contacts: readonly {
      readonly a: string;
      readonly b: string;
      readonly impulse: number;
    }[];
  };
}

export interface ExperimentTracker {
  reset(): void;
  update(input: MeasurementUpdateInput): ExperimentMeasurements;
}

export interface MissionDef {
  readonly id: string;
  readonly title: LocalizedText;
  readonly goal: LocalizedText;
  readonly law: LocalizedText;
  readonly realWorld: LocalizedText;
  readonly hints: readonly [LocalizedText, LocalizedText, LocalizedText];
  readonly experimentId: string | null;
  readonly holdSec?: number;
  readonly check: (ctx: MissionCheckContext) => boolean;
}

export interface MissionCheckContext {
  readonly experimentId: string | null;
  readonly measurements: Readonly<Record<string, number>>;
  readonly passedChecks: ReadonlySet<string>;
  readonly dt: number;
  readonly time: number;
  readonly doc: SceneDocument;
  readonly diagnostics: MechanicsDiagnostics | null;
  readonly transforms: ReadonlyMap<
    string,
    {
      readonly position: readonly [number, number, number];
      readonly quaternion: readonly [number, number, number, number];
    }
  >;
  readonly velocities: ReadonlyMap<string, readonly [number, number, number]>;
}

export interface MissionProgressEntry {
  readonly id: string;
  readonly completed: boolean;
  readonly completedAt: string | null;
  readonly attempts: number;
  readonly hintsUnlocked: number;
}
