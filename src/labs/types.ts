/** Lab identifiers used by renderer presets and per-lab settings (no runtime registry in v2). */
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
