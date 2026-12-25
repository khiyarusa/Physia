import type { AppMode } from './ui';

export type DisclosureLevel = 'beginner' | 'advanced' | 'both';

export interface DisclosureEntry {
  readonly control: string;
  readonly label: string;
  readonly level: DisclosureLevel;
  readonly wiring: 'wired' | 'always-available';
}

const BASE_CONTROLS: readonly Omit<DisclosureEntry, 'wiring'>[] = [
  { control: 'playPause', label: 'Play / pause', level: 'both' },
  { control: 'speed', label: 'Speed multiplier', level: 'both' },
  { control: 'reset', label: 'Reset scene', level: 'both' },
  { control: 'massSlider', label: 'Mass slider', level: 'both' },
  { control: 'frictionSlider', label: 'Friction slider', level: 'both' },
  { control: 'restitution', label: 'Restitution slider', level: 'both' },
  { control: 'velocityVector', label: 'Velocity vector', level: 'both' },
  { control: 'probeExample', label: 'One-tap probe example', level: 'both' },
  { control: 'fitBasic', label: 'Linear and quadratic fits', level: 'both' },
  { control: 'instrumentsBasic', label: 'Basic instruments', level: 'both' },
  { control: 'massNumeric', label: 'Mass numeric field', level: 'advanced' },
  { control: 'frictionNumeric', label: 'Friction numeric field', level: 'advanced' },
  { control: 'allVectors', label: 'All vectors and components', level: 'advanced' },
  { control: 'solverControls', label: 'Solver dt, substeps, CCD', level: 'advanced' },
  { control: 'fitFull', label: 'Exponential / power / sine fits', level: 'advanced' },
  { control: 'import', label: 'CSV import mapping', level: 'advanced' },
  { control: 'rawState', label: 'Raw state inspector table', level: 'advanced' },
  { control: 'gaugeAlarm', label: 'Gauge alarm bands', level: 'advanced' },
];

export const LAB_IDS = [
  'mechanics',
  'gravity',
  'fluids',
  'waves',
  'electricity',
  'thermo',
  'rq',
  'sandbox',
] as const;

export type LabId = (typeof LAB_IDS)[number];

/** Disclosure matrix (deep/07 §13, stage 13 §10). */
export const DISCLOSURE_MATRIX: Readonly<Record<LabId, readonly DisclosureEntry[]>> =
  Object.fromEntries(
    LAB_IDS.map((lab) => [
      lab,
      BASE_CONTROLS.map((entry) => ({
        ...entry,
        wiring: 'always-available' as const,
      })),
    ]),
  ) as unknown as Readonly<Record<LabId, readonly DisclosureEntry[]>>;

// Explicit wiring status for the controls stage 13 actually binds to the mode store.
const WIRED: Readonly<Record<LabId, readonly string[]>> = {
  mechanics: ['solverControls', 'allVectors', 'massNumeric', 'frictionNumeric'],
  gravity: ['solverControls'],
  fluids: ['solverControls'],
  waves: ['solverControls'],
  electricity: ['solverControls', 'rawState'],
  thermo: ['solverControls'],
  rq: ['solverControls', 'rawState'],
  sandbox: ['rawState'],
};

export function disclosureFor(lab: LabId, control: string): DisclosureEntry | null {
  const entry = DISCLOSURE_MATRIX[lab].find((item) => item.control === control);
  if (!entry) return null;
  return {
    ...entry,
    wiring: WIRED[lab].includes(control) ? 'wired' : 'always-available',
  };
}

export function isControlVisibleInMode(
  lab: LabId,
  control: string,
  mode: AppMode,
  userExpanded = false,
): boolean {
  const entry = disclosureFor(lab, control);
  if (!entry) return false;
  if (entry.level === 'both') return true;
  if (userExpanded) return true;
  return entry.level === mode;
}

export function disclosureCompleteness(): {
  readonly labs: number;
  readonly controlsPerLab: number;
  readonly missing: string[];
} {
  const missing: string[] = [];
  for (const lab of LAB_IDS) {
    const entries = DISCLOSURE_MATRIX[lab];
    if (!entries || entries.length === 0) missing.push(lab);
    for (const entry of entries ?? []) {
      if (!entry.control || !entry.label) missing.push(`${lab}:${entry.control}`);
      if (!['beginner', 'advanced', 'both'].includes(entry.level)) {
        missing.push(`${lab}:${entry.control}:level`);
      }
    }
  }
  return {
    labs: LAB_IDS.length,
    controlsPerLab: BASE_CONTROLS.length,
    missing,
  };
}
