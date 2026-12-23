import type { LabAccentId } from '../design/tokens';

export type LabId =
  | 'mechanics'
  | 'gravity'
  | 'fluids'
  | 'waves'
  | 'electricity'
  | 'thermo'
  | 'relativity'
  | 'quantum'
  | 'sandbox';

export interface LabDefinition {
  readonly id: LabId;
  readonly accent: LabAccentId;
  /** Number of hand-authored experiments that are actually shipped. */
  readonly experimentCount: number;
}

/**
 * Lab registry skeleton. Labs and experiments land in stage 03+, so the
 * registry is intentionally empty in stage 00 — no fake lab cards.
 */
export const LABS: readonly LabDefinition[] = [];
