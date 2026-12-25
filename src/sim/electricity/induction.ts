import { ELECTRICITY_CONFIG } from '../../config/electricity';
import { MU0 } from './fields';

export interface CoilMagnetState {
  readonly positionM: number;
  readonly fluxWb: number;
  readonly emfV: number;
  readonly currentA: number;
  readonly forceN: number;
  readonly powerW: number;
}

export interface CoilMagnetParams {
  readonly turns: number;
  readonly areaM2: number;
  readonly magnetMomentAm2: number;
  readonly speedMps: number;
  readonly loadOhm: number;
  readonly circuitOpen: boolean;
  readonly magnetLengthM?: number;
}

export function magnetDipoleFlux(
  magnetX: number,
  momentAm2: number,
  areaM2: number,
  halfLengthM: number,
): number {
  const r0 = Math.max(1e-4, halfLengthM);
  const denom = Math.pow(magnetX * magnetX + r0 * r0, 1.5);
  // On-axis dipole field (softened near the magnet body; outside-body model).
  const b = (MU0 * momentAm2) / (2 * Math.PI * denom);
  return b * areaM2;
}

export function magnetDipoleEmf(
  magnetX: number,
  velocityMps: number,
  turns: number,
  areaM2: number,
  momentAm2: number,
  halfLengthM: number,
): number {
  const r0 = Math.max(1e-4, halfLengthM);
  // d/dx of (x^2+r0^2)^(-3/2) = -3 x (x^2+r0^2)^(-5/2)
  const dBdx =
    (-(MU0 * momentAm2) / (2 * Math.PI)) *
    3 *
    magnetX *
    Math.pow(magnetX * magnetX + r0 * r0, -2.5);
  const fluxDerivative = dBdx * areaM2 * velocityMps;
  return -turns * fluxDerivative;
}

export function coilMagnetAt(timeSec: number, params: CoilMagnetParams): CoilMagnetState {
  const cfg = ELECTRICITY_CONFIG.induction;
  const halfLength = (params.magnetLengthM ?? 0.04) / 2;
  const x = -cfg.defaultMagnetOffsetM + params.speedMps * timeSec;
  const flux = magnetDipoleFlux(x, params.magnetMomentAm2, params.areaM2, halfLength);
  const emf = magnetDipoleEmf(
    x,
    params.speedMps,
    params.turns,
    params.areaM2,
    params.magnetMomentAm2,
    halfLength,
  );
  const current = params.circuitOpen ? 0 : emf / Math.max(1e-6, params.loadOhm);
  const power = Math.abs(current * emf);
  const force =
    params.circuitOpen || Math.abs(params.speedMps) < 1e-9 ? 0 : -(current * emf) / params.speedMps;
  return {
    positionM: x,
    fluxWb: flux,
    emfV: emf,
    currentA: current,
    forceN: force,
    powerW: power,
  };
}

export function rampEmfV(turns: number, areaM2: number, deltaB: number, deltaT: number): number {
  return Math.abs((turns * areaM2 * deltaB) / deltaT);
}

export interface TransformerInput {
  readonly primaryTurns: number;
  readonly secondaryTurns: number;
  readonly primaryVoltageV: number;
  readonly loadOhm: number;
  readonly primaryResistanceOhm: number;
  readonly secondaryResistanceOhm: number;
  readonly coreLossW: number;
  readonly sourceType: 'ac' | 'dc';
  readonly frequencyHz: number;
  readonly lossy: boolean;
}

export interface TransformerResult {
  readonly ratio: number;
  readonly primaryRmsV: number;
  readonly secondaryRmsV: number;
  readonly secondaryCurrentA: number;
  readonly primaryCurrentA: number;
  readonly loadPowerW: number;
  readonly efficiency: number;
  readonly primaryCurrentDcA: number;
  readonly secondaryEmfDc: number;
}

export function transformerSolve(input: TransformerInput): TransformerResult {
  const ratio = input.secondaryTurns / Math.max(1, input.primaryTurns);
  if (input.sourceType === 'dc') {
    const rp = Math.max(1e-3, input.primaryResistanceOhm);
    return {
      ratio,
      primaryRmsV: input.primaryVoltageV,
      secondaryRmsV: 0,
      secondaryCurrentA: 0,
      primaryCurrentA: input.primaryVoltageV / rp,
      loadPowerW: 0,
      efficiency: 0,
      primaryCurrentDcA: input.primaryVoltageV / rp,
      secondaryEmfDc: 0,
    };
  }
  if (!input.lossy) {
    const secondaryV = input.primaryVoltageV * ratio;
    const secondaryI = secondaryV / Math.max(1e-6, input.loadOhm);
    const primaryI = secondaryI * ratio;
    const loadPower = secondaryI * secondaryI * input.loadOhm;
    return {
      ratio,
      primaryRmsV: input.primaryVoltageV,
      secondaryRmsV: secondaryV,
      secondaryCurrentA: secondaryI,
      primaryCurrentA: primaryI,
      loadPowerW: loadPower,
      efficiency: 1,
      primaryCurrentDcA: 0,
      secondaryEmfDc: 0,
    };
  }
  const vp = Math.max(1e-6, input.loadOhm + input.secondaryResistanceOhm);
  let primaryTerminal = input.primaryVoltageV;
  let secondaryV = primaryTerminal * ratio;
  let secondaryI = secondaryV / vp;
  let primaryI = secondaryI * ratio;
  for (let iter = 0; iter < 4; iter += 1) {
    secondaryV = primaryTerminal * ratio;
    secondaryI = secondaryV / vp;
    const loadComponent = secondaryI * ratio;
    const coreCurrent = input.primaryVoltageV > 0 ? input.coreLossW / input.primaryVoltageV : 0;
    primaryI = Math.hypot(loadComponent, coreCurrent);
    primaryTerminal = input.primaryVoltageV - primaryI * input.primaryResistanceOhm;
  }
  const loadPower = secondaryI * secondaryI * input.loadOhm;
  const secondaryHeat = secondaryI * secondaryI * input.secondaryResistanceOhm;
  const primaryHeat = primaryI * primaryI * input.primaryResistanceOhm;
  const coreLoss = input.coreLossW;
  const inputPower = loadPower + secondaryHeat + primaryHeat + coreLoss;
  const efficiency = inputPower > 0 ? loadPower / inputPower : 0;
  return {
    ratio,
    primaryRmsV: input.primaryVoltageV,
    secondaryRmsV: secondaryV,
    secondaryCurrentA: secondaryI,
    primaryCurrentA: primaryI,
    loadPowerW: loadPower,
    efficiency: Math.min(1, efficiency),
    primaryCurrentDcA: 0,
    secondaryEmfDc: 0,
  };
}

export interface DCMachineParams {
  readonly ke: number;
  readonly kt: number;
  readonly armatureResistance: number;
  readonly inertiaKgM2: number;
  readonly loadTorque: number;
  readonly damping: number;
}

export interface DCMachineState {
  omega: number;
  angle: number;
  currentA: number;
  emfV: number;
  voltageV: number;
  torqueNm: number;
  electricalInJ: number;
  mechanicalOutJ: number;
  heatJ: number;
  dampingLossJ: number;
  angularMomentumJ: number;
  residualRel: number;
  efficiency: number;
}

export function defaultMachineParams(partial?: {
  readonly ke?: number | undefined;
  readonly kt?: number | undefined;
  readonly armatureResistance?: number | undefined;
  readonly inertiaKgM2?: number | undefined;
  readonly loadTorque?: number | undefined;
  readonly damping?: number | undefined;
}): DCMachineParams {
  const cfg = ELECTRICITY_CONFIG.machine;
  return {
    ke: partial?.ke ?? cfg.defaultKe,
    kt: partial?.kt ?? cfg.defaultKt,
    armatureResistance: partial?.armatureResistance ?? cfg.defaultArmatureResistance,
    inertiaKgM2: partial?.inertiaKgM2 ?? cfg.defaultInertia,
    loadTorque: partial?.loadTorque ?? cfg.defaultLoadTorque,
    damping: partial?.damping ?? cfg.defaultDamping,
  };
}

export class DCMachine {
  private params: DCMachineParams;
  private omega: number;
  private angle = 0;
  private electricalInJ = 0;
  private mechanicalOutJ = 0;
  private heatJ = 0;
  private dampingLossJ = 0;
  private initialOmega: number;

  constructor(params: DCMachineParams, omega0 = 0) {
    this.params = params;
    this.omega = omega0;
    this.initialOmega = omega0;
  }

  setParams(params: DCMachineParams): void {
    this.params = params;
  }

  reset(omega0 = 0): void {
    this.omega = omega0;
    this.initialOmega = omega0;
    this.angle = 0;
    this.electricalInJ = 0;
    this.mechanicalOutJ = 0;
    this.heatJ = 0;
    this.dampingLossJ = 0;
  }

  private state(voltage: number, torque: number, current: number, emf: number): DCMachineState {
    const keNow = 0.5 * this.params.inertiaKgM2 * this.omega * this.omega;
    const ke0 = 0.5 * this.params.inertiaKgM2 * this.initialOmega * this.initialOmega;
    const deltaKe = keNow - ke0;
    const electrical = this.electricalInJ;
    const residual =
      electrical === 0
        ? 0
        : Math.abs(electrical - this.heatJ - this.mechanicalOutJ - this.dampingLossJ - deltaKe) /
          Math.max(1e-12, Math.abs(electrical));
    return {
      omega: this.omega,
      angle: this.angle,
      currentA: current,
      emfV: emf,
      voltageV: voltage,
      torqueNm: torque,
      electricalInJ: this.electricalInJ,
      mechanicalOutJ: this.mechanicalOutJ,
      heatJ: this.heatJ,
      dampingLossJ: this.dampingLossJ,
      angularMomentumJ: keNow,
      residualRel: residual,
      efficiency: this.electricalInJ > 0 ? this.mechanicalOutJ / this.electricalInJ : 0,
    };
  }

  /** Advance motor driven by terminal voltage. */
  stepMotor(voltage: number, dt: number): DCMachineState {
    const p = this.params;
    const h = Math.min(dt, 0.002);
    const n = Math.max(1, Math.min(400, Math.ceil(dt / h)));
    const dtSub = dt / n;
    let current = 0;
    let emf = 0;
    let torque = 0;
    for (let i = 0; i < n; i += 1) {
      emf = p.ke * this.omega;
      current = (voltage - emf) / Math.max(1e-6, p.armatureResistance);
      torque = p.kt * current;
      const netTorque = torque - p.loadTorque - p.damping * this.omega;
      const omegaNew = this.omega + (netTorque / Math.max(1e-9, p.inertiaKgM2)) * dtSub;
      const omegaAvg = 0.5 * (this.omega + omegaNew);
      this.electricalInJ += voltage * current * dtSub;
      this.heatJ += current * current * p.armatureResistance * dtSub;
      this.mechanicalOutJ += p.loadTorque * omegaAvg * dtSub;
      this.dampingLossJ += p.damping * omegaAvg * omegaAvg * dtSub;
      this.angle += omegaNew * dtSub;
      this.omega = omegaNew;
    }
    return this.state(voltage, torque, current, emf);
  }

  /** Advance generator with fixed drive speed and external load resistance. */
  stepGenerator(driveSpeed: number, loadOhm: number, dt: number): DCMachineState {
    const p = this.params;
    this.omega = driveSpeed;
    const emf = p.ke * driveSpeed;
    const load = Math.max(0, loadOhm);
    const external = Number.isFinite(load) && load > 0 ? load : 0;
    const totalR = p.armatureResistance + external;
    const current = external > 0 ? emf / Math.max(1e-6, totalR) : 0;
    const terminalV = emf - current * p.armatureResistance;
    const torque = p.kt * current; // electromagnetic braking torque magnitude
    const mechIn = torque * Math.abs(driveSpeed);
    const elecOut = terminalV * current;
    const heat = current * current * p.armatureResistance;
    this.angle += driveSpeed * dt;
    // Energy audit for generator: mechanical in = electrical out + copper heat.
    this.electricalInJ = mechIn;
    this.mechanicalOutJ = elecOut;
    this.heatJ = heat;
    this.dampingLossJ = 0;
    this.initialOmega = driveSpeed;
    const residual = mechIn > 0 ? Math.abs(mechIn - elecOut - heat) / mechIn : 0;
    return {
      omega: driveSpeed,
      angle: this.angle,
      currentA: current,
      emfV: emf,
      voltageV: terminalV,
      torqueNm: torque,
      electricalInJ: mechIn,
      mechanicalOutJ: elecOut,
      heatJ: heat,
      dampingLossJ: 0,
      angularMomentumJ: 0.5 * p.inertiaKgM2 * driveSpeed * driveSpeed,
      residualRel: residual,
      efficiency: mechIn > 0 ? elecOut / mechIn : 0,
    };
  }

  previewMotor(voltage: number): DCMachineState {
    const p = this.params;
    const emf = p.ke * this.omega;
    const current = (voltage - emf) / Math.max(1e-6, p.armatureResistance);
    const torque = p.kt * current;
    return this.state(voltage, torque, current, emf);
  }

  previewGenerator(driveSpeed: number, loadOhm: number): DCMachineState {
    const p = this.params;
    const emf = p.ke * driveSpeed;
    const external = Number.isFinite(loadOhm) && loadOhm > 0 ? loadOhm : 0;
    const current = external > 0 ? emf / Math.max(1e-6, p.armatureResistance + external) : 0;
    const terminalV = emf - current * p.armatureResistance;
    const torque = p.kt * current;
    const mechIn = torque * Math.abs(driveSpeed);
    const elecOut = terminalV * current;
    const heat = current * current * p.armatureResistance;
    const residual = mechIn > 0 ? Math.abs(mechIn - elecOut - heat) / mechIn : 0;
    return {
      omega: driveSpeed,
      angle: this.angle,
      currentA: current,
      emfV: emf,
      voltageV: terminalV,
      torqueNm: torque,
      electricalInJ: mechIn,
      mechanicalOutJ: elecOut,
      heatJ: heat,
      dampingLossJ: 0,
      angularMomentumJ: 0.5 * p.inertiaKgM2 * driveSpeed * driveSpeed,
      residualRel: residual,
      efficiency: mechIn > 0 ? elecOut / mechIn : 0,
    };
  }

  get omegaNow(): number {
    return this.omega;
  }
}
