import { FLUIDS_CONFIG } from '../../config/fluids';

export type FlowRegime = 'laminar' | 'transitional' | 'turbulent';

export interface PipeOptions {
  readonly radiusM?: number;
  readonly lengthM?: number;
  readonly deltaPressurePa?: number;
  readonly viscosityPaS?: number;
  readonly densityKgM3?: number;
  readonly radialCells?: number;
  readonly maxSubsteps?: number;
}

export interface PipeDiagnostics {
  readonly timeSec: number;
  readonly radiusM: number;
  readonly lengthM: number;
  readonly deltaPressurePa: number;
  readonly viscosityPaS: number;
  readonly densityKgM3: number;
  readonly meanVelocityMps: number;
  readonly maxVelocityMps: number;
  readonly flowRateM3S: number;
  readonly analyticFlowRateM3S: number;
  readonly errorFraction: number;
  readonly reynolds: number;
  readonly regime: FlowRegime;
  readonly radialVelocity: Float32Array;
  readonly nonFinite: boolean;
  readonly steadyResidual: number;
}

/** Radial finite-volume laminar pipe flow solver (axisymmetric 1D; explicit diffusion). */
export class PipeSystem {
  radiusM: number;
  lengthM: number;
  deltaPressurePa: number;
  viscosityPaS: number;
  densityKgM3: number;
  readonly radialCells: number;
  readonly maxSubsteps: number;
  readonly dr: number;
  velocity: Float32Array;
  timeSec = 0;
  nonFinite = false;
  private scratch: Float32Array;

  constructor(options?: PipeOptions) {
    this.radiusM = options?.radiusM ?? 0.005;
    this.lengthM = options?.lengthM ?? 1.0;
    this.deltaPressurePa = options?.deltaPressurePa ?? 1000;
    this.viscosityPaS = options?.viscosityPaS ?? FLUIDS_CONFIG.water.realViscosity;
    this.densityKgM3 = options?.densityKgM3 ?? FLUIDS_CONFIG.water.restDensity;
    this.radialCells = Math.max(8, options?.radialCells ?? 48);
    this.maxSubsteps = options?.maxSubsteps ?? 4000;
    this.dr = this.radiusM / this.radialCells;
    this.velocity = new Float32Array(this.radialCells);
    this.scratch = new Float32Array(this.radialCells);
  }

  setDeltaPressure(pa: number): void {
    this.deltaPressurePa = pa;
  }

  setViscosity(mu: number): void {
    this.viscosityPaS = mu;
  }

  analyticFlowRate(deltaPressurePa = this.deltaPressurePa): number {
    const r = this.radiusM;
    return (Math.PI * Math.pow(r, 4) * deltaPressurePa) / (8 * this.viscosityPaS * this.lengthM);
  }

  analyticMeanVelocity(deltaPressurePa = this.deltaPressurePa): number {
    return this.analyticFlowRate(deltaPressurePa) / (Math.PI * this.radiusM * this.radiusM);
  }

  analyticRe(maxVelocity = this.analyticMeanVelocity()): number {
    return (this.densityKgM3 * maxVelocity * 2 * this.radiusM) / this.viscosityPaS;
  }

  regimeForRe(re: number): FlowRegime {
    if (re < 2300) return 'laminar';
    if (re < 4000) return 'transitional';
    return 'turbulent';
  }

  /** Explicit radial diffusion step; subdivides internally to satisfy the diffusion CFL. */
  step(dtTarget: number): PipeDiagnostics {
    const safeTarget = Number.isFinite(dtTarget) && dtTarget > 0 ? dtTarget : 1 / 120;
    const nu = this.viscosityPaS / this.densityKgM3;
    const dr = this.dr;
    const dtStable = nu > 0 ? (0.2 * dr * dr) / nu : safeTarget;
    const needed = Math.max(1, Math.ceil(safeTarget / Math.max(dtStable, 1e-9)));
    const substeps = Math.min(this.maxSubsteps, needed);
    const dt = Math.min(dtStable, safeTarget / substeps);
    const n = this.radialCells;
    const u = this.velocity;
    const next = this.scratch;
    const gradP = this.deltaPressurePa / this.lengthM;
    const bodyAccel = gradP / this.densityKgM3;
    for (let s = 0; s < substeps; s += 1) {
      for (let i = 0; i < n; i += 1) {
        const r = (i + 0.5) * dr;
        const rPlus = (i + 1) * dr;
        const rMinus = i * dr;
        const uCenter = u[i]!;
        const uPlus = i === n - 1 ? 0 : u[i + 1]!;
        const uMinus = i === 0 ? uCenter : u[i - 1]!;
        // no-slip wall at r = R for the last cell face (distance dr/2)
        const fluxPlus =
          i === n - 1
            ? nu * rPlus * ((0 - uCenter) / (0.5 * dr))
            : nu * rPlus * ((uPlus - uCenter) / dr);
        const fluxMinus = i === 0 ? 0 : nu * rMinus * ((uCenter - uMinus) / dr);
        const lap = (fluxPlus - fluxMinus) / (r * dr);
        let uNext = uCenter + dt * (lap + bodyAccel);
        if (!Number.isFinite(uNext)) {
          this.nonFinite = true;
          uNext = 0;
        }
        if (uNext < 0) uNext = 0;
        next[i] = uNext;
      }
      u.set(next);
      this.timeSec += dt;
    }
    void substeps;
    return this.diagnostics();
  }

  /** Integrate until the profile stops changing (for unit validation/experiment readouts). */
  advanceToSteady(maxVirtualSeconds = 6): PipeDiagnostics {
    const startT = this.timeSec;
    let diag = this.diagnostics();
    let guard = 0;
    while (this.timeSec - startT < maxVirtualSeconds && guard < 20000) {
      diag = this.step(1 / 60);
      guard += 1;
      if (diag.steadyResidual < 1e-4) break;
    }
    return diag;
  }

  diagnostics(): PipeDiagnostics {
    const n = this.radialCells;
    const dr = this.dr;
    const u = this.velocity;
    let q = 0;
    let sumU = 0;
    let maxU = 0;
    for (let i = 0; i < n; i += 1) {
      const r = (i + 0.5) * dr;
      const ui = u[i]!;
      q += 2 * Math.PI * r * ui * dr;
      sumU += ui * (r * dr);
      if (ui > maxU) maxU = ui;
    }
    const area = Math.PI * this.radiusM * this.radiusM;
    const mean = q / area;
    const analytic = this.analyticFlowRate();
    const analyticMean = analytic / area;
    // steady residual: normalized difference between current profile and analytic Poiseuille parabola
    const analyticMax =
      (this.deltaPressurePa * this.radiusM * this.radiusM) / (4 * this.viscosityPaS * this.lengthM);
    let maxDiff = 0;
    for (let i = 0; i < n; i += 1) {
      const r = (i + 0.5) * dr;
      const expected = analyticMax * (1 - (r * r) / (this.radiusM * this.radiusM));
      maxDiff = Math.max(maxDiff, Math.abs((u[i]! - expected) / Math.max(analyticMax, 1e-12)));
    }
    const re = this.analyticRe(analyticMean);
    void sumU;
    return {
      timeSec: this.timeSec,
      radiusM: this.radiusM,
      lengthM: this.lengthM,
      deltaPressurePa: this.deltaPressurePa,
      viscosityPaS: this.viscosityPaS,
      densityKgM3: this.densityKgM3,
      meanVelocityMps: mean,
      maxVelocityMps: maxU,
      flowRateM3S: q,
      analyticFlowRateM3S: analytic,
      errorFraction: analytic !== 0 ? (q - analytic) / analytic : 0,
      reynolds: re,
      regime: this.regimeForRe(re),
      radialVelocity: new Float32Array(this.velocity),
      nonFinite: this.nonFinite,
      steadyResidual: maxDiff,
    };
  }
}
