import { FLUIDS_CONFIG } from '../../config/fluids';

export interface VenturiOptions {
  readonly inletAreaM2?: number;
  readonly throatAreaM2?: number;
  readonly densityKgM3?: number;
  readonly inletVelocityMps?: number;
  readonly lengthM?: number;
  readonly stations?: number;
  readonly frictionFactor?: number;
  readonly fluctuationAmplitude?: number;
  readonly fluctuationHz?: number;
  readonly seed?: number;
}

export interface VenturiStation {
  readonly s: number;
  readonly areaM2: number;
  readonly velocityMps: number;
  readonly pressurePa: number;
}

export interface VenturiDiagnostics {
  readonly timeSec: number;
  readonly inletVelocityMps: number;
  readonly throatVelocityMps: number;
  readonly flowRateM3S: number;
  readonly pressureDropPa: number;
  readonly pressureDropSpreadPa: number;
  readonly analyticDropPa: number;
  readonly errorFraction: number;
  readonly samples: number;
  readonly stations: readonly VenturiStation[];
  readonly nonFinite: boolean;
}

interface Sample {
  readonly t: number;
  readonly dp: number;
}

/** 1D quasi-steady streamline model of a Venturi tube (continuity + Bernoulli, finite-volume integration). */
export class VenturiSystem {
  readonly inletAreaM2: number;
  readonly throatAreaM2: number;
  readonly densityKgM3: number;
  readonly inletVelocityMps: number;
  readonly lengthM: number;
  readonly stations: number;
  readonly frictionFactor: number;
  readonly fluctuationAmplitude: number;
  readonly fluctuationHz: number;
  private readonly area: Float32Array;
  private readonly velocity: Float32Array;
  private readonly pressure: Float32Array;
  private readonly tap1Idx: number;
  private readonly tap2Idx: number;
  private readonly s: Float32Array;
  private samples: Sample[] = [];
  timeSec = 0;
  nonFinite = false;

  constructor(options?: VenturiOptions) {
    this.inletAreaM2 = options?.inletAreaM2 ?? 2.0e-3;
    this.throatAreaM2 = options?.throatAreaM2 ?? 1.0e-3;
    this.densityKgM3 = options?.densityKgM3 ?? FLUIDS_CONFIG.water.restDensity;
    this.inletVelocityMps = options?.inletVelocityMps ?? 1;
    this.lengthM = options?.lengthM ?? 1.2;
    this.stations = Math.max(16, options?.stations ?? 97);
    this.frictionFactor = options?.frictionFactor ?? 0.0;
    this.fluctuationAmplitude = options?.fluctuationAmplitude ?? 0.03;
    this.fluctuationHz = options?.fluctuationHz ?? 0.7;
    const n = this.stations;
    this.area = new Float32Array(n);
    this.velocity = new Float32Array(n);
    this.pressure = new Float32Array(n);
    this.s = new Float32Array(n);
    const ratio = Math.sqrt(this.inletAreaM2 / this.throatAreaM2);
    for (let i = 0; i < n; i += 1) {
      const t = i / (n - 1);
      this.s[i] = t * this.lengthM;
      // Smooth contraction to throat at 50% length and diffuser back to full area.
      const wide = this.inletAreaM2;
      const throat = this.throatAreaM2;
      let a = wide;
      if (t >= 0.25 && t < 0.5) {
        const u = (t - 0.25) / 0.25;
        const smooth = u * u * (3 - 2 * u);
        a = wide + (throat - wide) * smooth;
      } else if (t >= 0.5 && t < 0.65) {
        a = throat;
      } else if (t >= 0.65 && t < 0.9) {
        const u = (t - 0.65) / 0.25;
        const smooth = u * u * (3 - 2 * u);
        a = throat + (wide - throat) * smooth;
      }
      this.area[i] = a;
    }
    this.tap1Idx = Math.round((n - 1) * 0.15);
    this.tap2Idx = Math.round((n - 1) * 0.575);
    this.flowAt(0);
    void ratio;
  }

  get areaRatio(): number {
    return this.inletAreaM2 / this.throatAreaM2;
  }

  /** Analytic Bernoulli pressure drop between the two taps (wide → throat). */
  analyticPressureDrop(flowM3S = this.inletAreaM2 * this.inletVelocityMps): number {
    const v1 = flowM3S / this.inletAreaM2;
    const v2 = flowM3S / this.throatAreaM2;
    return 0.5 * this.densityKgM3 * (v2 * v2 - v1 * v1);
  }

  private flowAt(timeSec: number): number {
    const modulation =
      1 + this.fluctuationAmplitude * Math.sin(2 * Math.PI * this.fluctuationHz * timeSec);
    return this.inletAreaM2 * this.inletVelocityMps * modulation;
  }

  private solveStreamline(flow: number): { dp: number; pTap1: number; pTap2: number } {
    const n = this.stations;
    for (let i = 0; i < n; i += 1) this.velocity[i] = flow / this.area[i]!;
    // integrate dp/ds = -rho u du/ds - friction * rho * u^2 / (2 Dh) from inlet (gauge 0)
    this.pressure[0] = 0;
    for (let i = 1; i < n; i += 1) {
      const u0 = this.velocity[i - 1]!;
      const u1 = this.velocity[i]!;
      const ds = this.s[i]! - this.s[i - 1]!;
      const uMid = 0.5 * (u0 + u1);
      const dh = Math.sqrt((4 * this.area[i]!) / Math.PI);
      const friction =
        this.frictionFactor > 0
          ? (0.5 * this.frictionFactor * this.densityKgM3 * uMid * uMid) / Math.max(dh, 1e-6)
          : 0;
      const dp = -this.densityKgM3 * 0.5 * (u1 * u1 - u0 * u0) - friction * ds;
      this.pressure[i] = this.pressure[i - 1]! + dp;
    }
    const p1 = this.pressure[this.tap1Idx]!;
    const p2 = this.pressure[this.tap2Idx]!;
    return { dp: p1 - p2, pTap1: p1, pTap2: p2 };
  }

  step(dt: number): VenturiDiagnostics {
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 1 / 120;
    this.timeSec += safeDt;
    const flow = this.flowAt(this.timeSec);
    const { dp } = this.solveStreamline(flow);
    if (!Number.isFinite(dp)) {
      this.nonFinite = true;
      return this.diagnostics();
    }
    this.samples.push({ t: this.timeSec, dp });
    const window = 2.0;
    while (this.samples.length > 0 && this.timeSec - (this.samples[0]?.t ?? 0) > window)
      this.samples.shift();
    return this.diagnostics();
  }

  reset(): void {
    this.samples = [];
    this.timeSec = 0;
  }

  diagnostics(): VenturiDiagnostics {
    const nominalFlow = this.inletAreaM2 * this.inletVelocityMps;
    const { dp: nominalDp } = this.solveStreamline(nominalFlow);
    const count = this.samples.length;
    let mean = nominalDp;
    let spread = 0;
    if (count > 0) {
      let sum = 0;
      for (const s of this.samples) sum += s.dp;
      mean = sum / count;
      let varSum = 0;
      for (const s of this.samples) {
        const d = s.dp - mean;
        varSum += d * d;
      }
      spread = count > 1 ? Math.sqrt(varSum / (count - 1)) : 0;
    }
    const analytic = this.analyticPressureDrop();
    const stations: VenturiStation[] = [];
    const stride = Math.max(1, Math.floor(this.stations / 48));
    for (let i = 0; i < this.stations; i += stride) {
      stations.push({
        s: this.s[i]!,
        areaM2: this.area[i]!,
        velocityMps: this.velocity[i]!,
        pressurePa: this.pressure[i]!,
      });
    }
    return {
      timeSec: this.timeSec,
      inletVelocityMps: this.velocity[0] ?? 0,
      throatVelocityMps: this.velocity[this.tap2Idx] ?? 0,
      flowRateM3S: nominalFlow,
      pressureDropPa: mean,
      pressureDropSpreadPa: spread,
      analyticDropPa: analytic,
      errorFraction: analytic !== 0 ? (mean - analytic) / Math.abs(analytic) : 0,
      samples: count,
      stations,
      nonFinite: this.nonFinite,
    };
  }
}
