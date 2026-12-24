export interface FormulaCheckResult {
  readonly measured: number;
  readonly analytic: number;
  readonly errorPct: number;
  readonly passes: boolean;
  readonly available: boolean;
}
