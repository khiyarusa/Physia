import { MECHANICS_CONFIG } from '../../config/mechanics';
import { MISSIONS } from './missions';
import type { MissionCheckContext, MissionDef } from './types';

export interface MissionRuntime {
  readonly id: string;
  readonly completed: boolean;
  readonly heldSec: number;
  readonly holdRequiredSec: number;
  readonly progress: number;
}

export interface MissionTransition {
  readonly mission: MissionDef;
  readonly completedNow: boolean;
}

/**
 * Stateful debounced mission evaluator. Runs on the probe/state stream:
 * point-in-time goals complete immediately; goals with holdSec must stay true
 * continuously for the configured time.
 */
export class MissionEvaluator {
  private readonly held = new Map<string, number>();
  private readonly debounce = new Map<string, number>();
  private readonly lastResult = new Map<string, boolean>();

  resetHold(id?: string): void {
    if (id) {
      this.held.delete(id);
    } else {
      this.held.clear();
    }
  }

  evaluate(
    ctx: MissionCheckContext,
    completedIds: ReadonlySet<string>,
  ): {
    readonly runtime: readonly MissionRuntime[];
    readonly transitions: readonly MissionTransition[];
  } {
    const runtime: MissionRuntime[] = [];
    const transitions: MissionTransition[] = [];
    for (const mission of MISSIONS) {
      const already = completedIds.has(mission.id);
      const holdRequired = mission.holdSec ?? 0;
      let held = this.held.get(mission.id) ?? 0;
      if (already) {
        runtime.push({
          id: mission.id,
          completed: true,
          heldSec: holdRequired,
          holdRequiredSec: holdRequired,
          progress: 1,
        });
        continue;
      }
      const debounceLeft = this.debounce.get(mission.id) ?? 0;
      let ok = false;
      if (debounceLeft <= 0) {
        try {
          ok = mission.check(ctx);
        } catch {
          ok = false;
        }
        this.lastResult.set(mission.id, ok);
        this.debounce.set(mission.id, MECHANICS_CONFIG.missions.checkDebounceMs / 1000);
      } else {
        ok = this.lastResult.get(mission.id) ?? false;
        this.debounce.set(mission.id, Math.max(0, debounceLeft - ctx.dt));
      }
      if (ok) {
        held += ctx.dt;
      } else {
        held = 0;
      }
      this.held.set(mission.id, held);
      const doneNow = ok && (holdRequired === 0 || held >= holdRequired);
      runtime.push({
        id: mission.id,
        completed: doneNow,
        heldSec: held,
        holdRequiredSec: holdRequired,
        progress: holdRequired === 0 ? (ok ? 1 : 0) : Math.min(1, held / holdRequired),
      });
      if (doneNow) {
        transitions.push({ mission, completedNow: true });
      }
    }
    return { runtime, transitions };
  }
}
