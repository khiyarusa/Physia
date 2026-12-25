import { probeSph } from '../app/fluids/helpers';
import { GRAVITY_CONFIG } from '../config/gravity';
import { orbitalElements } from '../sim/gravity/kepler';
import { fringeBandForDoc, lensReading, prismReading, tankFringe } from '../sim/waves/readings';
import type { MissionSnapshot } from './types';
import type { ElectricityDiagnostics } from '../sim/electricity/solver';
import type { FluidDiagnostics } from '../sim/fluids/solver';
import type { GravityDiagnostics } from '../sim/gravity/core';
import type { SceneDocument } from '../sim/ir';
import type { RqDiagnostics } from '../sim/quantum/solver';
import type { MechanicsDiagnostics } from '../sim/solvers';
import type { ThermoDiagnostics } from '../sim/thermo/solver';
import type { WaveDiagnostics } from '../sim/waves/solver';

export interface LabMapExtras {
  readonly simTime?: number;
  readonly probeX?: number;
  readonly probeY?: number;
  readonly phase?: number;
}

function snap(
  lab: MissionSnapshot['lab'],
  quantities: Record<string, number>,
  simTime: number,
  counts: Record<string, number> = {},
  events: Record<string, number> = {},
): MissionSnapshot {
  return { lab, quantities, counts, events, simTime };
}

export function mapMechanics(
  doc: SceneDocument,
  transforms: ReadonlyMap<string, { readonly position: readonly [number, number, number] }>,
  velocities: ReadonlyMap<string, readonly [number, number, number]>,
  masses: ReadonlyMap<string, number>,
  diag: MechanicsDiagnostics | null,
  simTime = 0,
): MissionSnapshot {
  const q: Record<string, number> = {};
  const counts: Record<string, number> = {};
  let dynamic = 0;
  let maxSpeed = 0;
  let totalKe = 0;
  let maxX = -Infinity;
  const massById = new Map<string, number>();
  if (diag) for (const b of diag.bodies) massById.set(b.entityId, b.mass);
  for (const entity of doc.entities) {
    if (entity.kind !== 'rigid-body') continue;
    counts.rigid = (counts.rigid ?? 0) + 1;
    counts[entity.appearance?.shape ?? 'box'] =
      (counts[entity.appearance?.shape ?? 'box'] ?? 0) + 1;
    if (entity.bodyType === 'fixed') continue;
    dynamic += 1;
    const v = velocities.get(entity.id) ?? [0, 0, 0];
    const pos = transforms.get(entity.id)?.position ?? entity.position;
    const speed = Math.hypot(v[0], v[1], v[2]);
    const mass = massById.get(entity.id) ?? masses.get(entity.id) ?? 1;
    const ke = 0.5 * mass * speed * speed;
    q[`mech.body.${entity.id}.speed_mps`] = speed;
    q[`mech.body.${entity.id}.x_m`] = pos[0];
    q[`mech.body.${entity.id}.y_m`] = pos[1];
    q[`mech.body.${entity.id}.kinetic_j`] = ke;
    maxSpeed = Math.max(maxSpeed, speed);
    totalKe += ke;
    maxX = Math.max(maxX, pos[0]);
  }
  q['mech.body_count'] = dynamic;
  q['mech.max_speed_mps'] = maxSpeed;
  q['mech.total_kinetic_j'] = totalKe;
  q['mech.max_x_m'] = Number.isFinite(maxX) ? maxX : -1e6;
  q['mech.time_s'] = simTime;
  q['sim.time_s'] = simTime;
  return snap('mechanics', q, simTime, counts);
}

export function mapGravity(
  doc: SceneDocument,
  diag: GravityDiagnostics,
  simTime = diag.timeSec,
): MissionSnapshot {
  const q: Record<string, number> = {};
  const G = doc.gravity?.G ?? GRAVITY_CONFIG.G;
  const alive = diag.bodies.filter((b) => b.alive);
  q['grav.body_count'] = alive.length;
  q['grav.time_s'] = simTime;
  q['grav.energy_drift_fraction'] = Math.abs(diag.energyDriftFraction);
  q['grav.total_energy_j'] = diag.totalEnergyJ;
  q['sim.time_s'] = simTime;
  for (const body of alive) {
    q[`grav.body.${body.id}.x_m`] = body.position[0];
    q[`grav.body.${body.id}.y_m`] = body.position[1];
    q[`grav.body.${body.id}.speed_mps`] = Math.hypot(
      body.velocity[0],
      body.velocity[1],
      body.velocity[2],
    );
    let primary: (typeof alive)[number] | null = null;
    for (const other of alive) {
      if (other.id === body.id) continue;
      if (!primary || other.massKg > primary.massKg) primary = other;
    }
    if (!primary) continue;
    const rPos = [
      body.position[0] - primary.position[0],
      body.position[1] - primary.position[1],
      body.position[2] - primary.position[2],
    ] as const;
    const rVel = [
      body.velocity[0] - primary.velocity[0],
      body.velocity[1] - primary.velocity[1],
      body.velocity[2] - primary.velocity[2],
    ] as const;
    const mu = G * (primary.massKg + body.massKg);
    const elements = orbitalElements(
      {
        position: [rPos[0], rPos[1], rPos[2]],
        velocity: [rVel[0], rVel[1], rVel[2]],
      },
      mu,
    );
    const rMag = Math.hypot(rPos[0], rPos[1], rPos[2]);
    q[`grav.body.${body.id}.r_primary_m`] = rMag;
    q[`grav.orbit.${body.id}.eccentricity`] = elements.e;
    q[`grav.orbit.${body.id}.specific_energy_j_kg`] = elements.specificEnergy;
    q[`grav.orbit.${body.id}.semi_major_m`] = elements.a;
    q[`grav.orbit.${body.id}.period_s`] = elements.period ?? -1;
  }
  return snap('gravity', q, simTime, { body: alive.length });
}

export function mapFluids(
  doc: SceneDocument,
  diag: FluidDiagnostics,
  extras: LabMapExtras = {},
): MissionSnapshot {
  const q: Record<string, number> = {};
  const counts: Record<string, number> = {};
  q['fluid.time_s'] = diag.timeSec;
  q['sim.time_s'] = diag.timeSec;
  q['fluid.level_m'] = diag.levelM;
  q['fluid.mode_sph'] = diag.mode === 'sph' ? 1 : 0;
  q['fluid.mode_venturi'] = diag.mode === 'venturi' ? 1 : 0;
  q['fluid.mode_pipe'] = diag.mode === 'pipe' ? 1 : 0;
  if (diag.sph) {
    for (const b of diag.sph.bodies) {
      q[`fluid.body.${b.id}.submerged_fraction`] = b.submergedFraction;
      q[`fluid.body.${b.id}.on_floor`] = b.onFloor ? 1 : 0;
      q[`fluid.body.${b.id}.y_m`] = b.y;
      q[`fluid.body.${b.id}.density_kg_m3`] = b.density;
    }
    counts.body = diag.sph.bodies.length;
    const probeX = extras.probeX ?? 0.45;
    const probeY = extras.probeY ?? 0.25;
    const spacing = doc.fluid?.tank?.spacingM ?? 0.06;
    const probe = probeSph(diag, probeX, probeY, spacing, diag.levelM);
    q['fluid.probe.depth_m'] = probe.depthM;
    q['fluid.probe.pressure_pa'] = probe.pressurePa;
  }
  if (diag.heightfield) {
    for (const b of diag.heightfield.floats) {
      q[`fluid.body.${b.id}.submerged_fraction`] = b.submergedFraction;
      q[`fluid.body.${b.id}.y_m`] = b.y;
      q[`fluid.body.${b.id}.density_kg_m3`] = b.density;
    }
    const probeY = extras.probeY ?? 0.25;
    // Heightfield uses water column pressure ρ g depth from the local surface.
    const depth = Math.max(0, diag.levelM - probeY);
    q['fluid.probe.depth_m'] = depth;
    q['fluid.probe.pressure_pa'] = 1000 * 9.81 * depth;
  }
  if (diag.venturi) {
    q['fluid.venturi.pressure_drop_pa'] = diag.venturi.pressureDropPa;
    q['fluid.venturi.analytic_drop_pa'] = diag.venturi.analyticDropPa;
    q['fluid.venturi.error_fraction'] = diag.venturi.errorFraction;
    q['fluid.venturi.inlet_velocity_mps'] = diag.venturi.inletVelocityMps;
  }
  if (diag.pipe) {
    counts.pipe = 1;
  }
  return snap('fluids', q, diag.timeSec, counts);
}

export function mapWaves(
  doc: SceneDocument,
  diag: WaveDiagnostics,
  extras: LabMapExtras = {},
): MissionSnapshot {
  const q: Record<string, number> = {};
  const counts: Record<string, number> = {};
  q['wave.time_s'] = diag.timeSec;
  q['sim.time_s'] = diag.timeSec;
  q['wave.mode_ripple'] = diag.mode === 'ripple' ? 1 : 0;
  q['wave.mode_optics'] = diag.mode === 'optics' ? 1 : 0;
  const sources = doc.wave?.tank?.sources ?? [];
  const enabled = sources.filter((s) => s.enabled !== false).length;
  q['wave.sources_enabled'] = enabled;
  counts.source = enabled;
  const probeX = extras.probeX ?? 2.6;
  if (diag.tank) {
    const band = fringeBandForDoc(doc, diag, probeX);
    const reading = tankFringe(diag, probeX, band[0], band[1]);
    const a = sources[0];
    const b = sources[1];
    if (a && b && a.frequencyHz > 0) {
      const lambda = diag.tank.waveSpeedMps / Math.max(1e-9, a.frequencyHz);
      const L = Math.max(0.05, probeX - a.xM);
      const d = Math.max(1e-6, Math.abs(a.yM - b.yM));
      const expected = (lambda * L) / d;
      q['wave.tank_fringe_expected_m'] = expected;
      if (reading) {
        q['wave.tank_fringe_m'] = reading.spacingM;
        q['wave.fringe_error_fraction'] = Math.abs(reading.spacingM - expected) / expected;
      }
    }
  }
  if (diag.optics) {
    const lens = lensReading(diag);
    if (lens) {
      q['wave.lens_focal_m'] = lens.focalM;
      q['wave.lens_object_distance_m'] = lens.dObjectM;
      q['wave.lens_formula_di_m'] = lens.formulaDImageM;
      q['wave.lens_formula_m'] = lens.formulaM;
      q['wave.lens_magnification_abs'] = Math.abs(lens.formulaM);
      if (lens.measuredDImageM !== null) q['wave.lens_measured_di_m'] = lens.measuredDImageM;
      if (lens.errorDi !== null) q['wave.lens_error_di'] = Math.abs(lens.errorDi);
      if (lens.errorM !== null) q['wave.lens_error_m'] = Math.abs(lens.errorM);
    }
    const prism = prismReading(diag);
    if (prism) {
      q['wave.prism_red_deg'] = prism.redDeg;
      q['wave.prism_blue_deg'] = prism.blueDeg;
      q['wave.prism_spread_deg'] = prism.spreadDeg;
      q['wave.prism_order_ok'] = prism.orderOk ? 1 : 0;
    }
    q['wave.wavelength_nm'] = doc.wave?.optics?.wavelengthNm ?? 0;
    const firstLaser = doc.wave?.optics?.components?.find((c) => c.kind === 'laser');
    if (firstLaser) q['wave.laser0_angle_deg'] = firstLaser.angleDeg ?? 0;
    counts.component = diag.optics.components.length;
  }
  return snap('waves', q, diag.timeSec, counts);
}

export function mapElectricity(
  doc: SceneDocument,
  diag: ElectricityDiagnostics,
  extras: LabMapExtras = {},
): MissionSnapshot {
  const q: Record<string, number> = {};
  const counts: Record<string, number> = {};
  const simTime = extras.simTime ?? diag.timeSec;
  q['elec.time_s'] = diag.timeSec;
  q['sim.time_s'] = simTime;
  q['elec.mode_circuit'] = diag.mode === 'circuit' ? 1 : 0;
  q['elec.mode_induction'] = diag.mode === 'induction' ? 1 : 0;
  q['elec.mode_machine'] = diag.mode === 'machine' ? 1 : 0;
  if (diag.circuit) {
    let anyFuse = 0;
    for (const [id, reading] of Object.entries(diag.circuit.readings)) {
      q[`elec.circuit.${id}.current_a`] = Math.abs(reading.currentA);
      q[`elec.circuit.${id}.voltage_v`] = Math.abs(reading.voltageV);
      q[`elec.circuit.${id}.power_w`] = Math.abs(reading.powerW);
      q[`elec.circuit.${id}.lit`] = reading.lit === true ? 1 : 0;
      q[`elec.circuit.${id}.fuse_blown`] = reading.fuseBlown === true ? 1 : 0;
      if (reading.fuseBlown === true) anyFuse = 1;
    }
    q['elec.circuit.fuse_blown_any'] = anyFuse;
    q['elec.circuit.kcl_residual_a'] = Math.abs(diag.circuit.kclResidualA);
    q['elec.circuit.kvl_residual_v'] = Math.abs(diag.circuit.kvlResidualV);
    const comps = doc.electricity?.circuit?.components ?? [];
    for (const c of comps) {
      const kind = c.kind === 'acSource' ? 'acSource' : c.kind === 'led' ? 'led' : c.kind;
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    counts.component = comps.length;
  }
  if (diag.induction) {
    const ind = diag.induction;
    if (ind.instantaneous) {
      q['elec.induction.primary_v'] = ind.instantaneous.primaryV;
      q['elec.induction.secondary_v'] = ind.instantaneous.secondaryV;
    }
    if (ind.coil) q['elec.induction.emf_v'] = Math.abs(ind.coil.emfV);
    const ratio =
      ind.transformer?.ratio ??
      (ind.transformerInput
        ? ind.transformerInput.secondaryTurns / Math.max(1, ind.transformerInput.primaryTurns)
        : 0);
    q['elec.transformer.ratio'] = ratio;
    q['elec.transformer.secondary_rms_v'] = ind.transformer?.secondaryRmsV ?? 0;
    q['elec.transformer.efficiency'] = ind.transformer?.efficiency ?? 0;
    q['elec.transformer.lossy'] = ind.transformerInput?.lossy === true ? 1 : 0;
    q['elec.transformer.source_dc'] = ind.transformerInput?.sourceType === 'dc' ? 1 : 0;
  }
  if (diag.machine) {
    q['elec.machine.omega_rad_s'] = diag.machine.state.omega;
    q['elec.machine.current_a'] = Math.abs(diag.machine.state.currentA);
    q['elec.machine.torque_nm'] = Math.abs(diag.machine.state.torqueNm);
    q['elec.machine.emf_v'] = Math.abs(diag.machine.state.emfV);
  }
  return snap('electricity', q, simTime, counts);
}

export function mapThermo(
  doc: SceneDocument,
  diag: ThermoDiagnostics,
  extras: LabMapExtras = {},
): MissionSnapshot {
  const q: Record<string, number> = {};
  q['thermo.time_s'] = diag.timeSec;
  q['sim.time_s'] = extras.simTime ?? diag.timeSec;
  q['thermo.mode_gas'] = diag.mode === 'gas' ? 1 : 0;
  q['thermo.mode_cycles'] = diag.mode === 'cycles' ? 1 : 0;
  q['thermo.mode_phase'] = diag.mode === 'phase' ? 1 : 0;
  if (diag.gas) {
    const g = diag.gas;
    q['gas.volume_m3'] = g.volumeM3;
    q['gas.temperature_k'] = g.temperatureK;
    q['gas.target_temperature_k'] = g.targetTemperatureK;
    q['gas.pressure_pa'] = g.pressureMeasuredPa;
    q['gas.pressure_ideal_pa'] = g.pressureIdealPa;
    q['gas.wall_mode_adiabatic'] = g.wallMode === 'adiabatic' ? 1 : 0;
    q['gas.piston_mode_driven'] = g.pistonMode === 'driven' ? 1 : 0;
  }
  if (diag.cycle) {
    const c = diag.cycle;
    q['cycle.efficiency'] = c.efficiency;
    q['cycle.carnot_efficiency'] = c.carnotEfficiency;
    q['cycle.second_law_ok'] = c.secondLawOk ? 1 : 0;
    q['cycle.kind_carnot'] = c.params.kind === 'carnot' ? 1 : 0;
    q['cycle.kind_otto'] = c.params.kind === 'otto' ? 1 : 0;
    q['cycle.delta_u_j'] = c.dUGasJ;
  }
  if (diag.conduction) {
    q['cond.rate_w'] = diag.conduction.heatRateW;
  }
  if (diag.radiation) {
    q['rad.power_w'] = diag.radiation.powerW;
    q['rad.wien_nm'] = diag.radiation.wienPeakNm;
  }
  if (diag.phase) {
    const p = diag.phase;
    q['phase.temp_c'] = p.tempC;
    q['phase.energy_j'] = p.energyJ;
    q['phase.plateau'] = p.plateau ? 1 : 0;
    q['phase.melt_fraction'] = p.meltFraction;
    q['phase.boil_fraction'] = p.boilFraction;
  }
  void doc;
  return snap('thermo', q, extras.simTime ?? diag.timeSec);
}

export function mapRq(
  doc: SceneDocument,
  diag: RqDiagnostics,
  extras: LabMapExtras = {},
): MissionSnapshot {
  const q: Record<string, number> = {};
  q['sim.time_s'] = extras.simTime ?? diag.timeSec;
  if (diag.rel) {
    const r = diag.rel;
    q['rel.beta'] = r.beta;
    q['rel.gamma'] = r.gamma;
    q['rel.clock_rate'] = r.clockRate;
    q['rel.proper_time_s'] = r.properTimeSec;
    q['rel.lab_time_s'] = r.labTimeSec;
    q['rel.lab_length_m'] = r.labLengthM;
    q['rel.probe_lab_beta'] = r.probeLabBeta;
    q['rel.doppler_factor'] = r.dopplerFactor;
    q['rel.kinetic_energy_ev'] = r.kineticEnergyJ / 1.602176634e-19;
    q['rel.twin_phase'] = r.phase;
    q['rel.twin_earth_years'] = r.twinEarthYears;
    q['rel.twin_traveler_years'] = r.twinTravelerYears;
    q['rel.twin_jump_years'] = r.twinSimJumpYears;
    q['rel.twin_smooth_years'] = r.twinSmoothTravelerYears;
    q['rel.smooth_turn'] = doc.relativity?.smoothTurnaround === true ? 1 : 0;
  }
  if (diag.slit) {
    const s = diag.slit;
    q['slit.total_hits'] = s.totalHits;
    q['slit.visibility'] = s.measuredVisibility;
    q['slit.fringe_m'] = s.fringeSpacingM;
    q['slit.detector'] = s.detector ? 1 : 0;
    q['slit.lambda_nm'] = s.lambdaNm;
    q['slit.d_mm'] = s.dMm;
  }
  if (diag.box) {
    q['box.energy_ev'] = diag.box.energiesEv[Math.max(0, diag.box.n - 1)] ?? 0;
    q['box.n'] = diag.box.n;
    q['box.nodes'] = diag.box.nodesM.length;
  }
  if (diag.tunneling) {
    q['tunnel.t_exact'] = diag.tunneling.transmissionExact;
    q['tunnel.kappa'] = diag.tunneling.kappaPerM * 1e-9;
  }
  if (diag.orbital) {
    const o = diag.orbital;
    q['orbital.mean_r_a0'] = o.meanRA0;
    q['orbital.inside_a0'] = o.fractionInsideA0;
    q['orbital.n'] = o.n;
    q['orbital.l'] = o.l;
    q['orbital.m'] = o.m;
  }
  if (diag.photo) {
    const p = diag.photo;
    q['photo.k_max_ev'] = p.kMaxEv;
    q['photo.emitting'] = p.emitting ? 1 : 0;
    q['photo.lambda_nm'] = p.lambdaNm;
    q['photo.intensity'] = p.intensity;
  }
  if (diag.uncertainty) {
    const u = diag.uncertainty;
    q['unc.product_j'] = u.productJ;
    q['unc.min_j'] = u.minProductJ;
    q['unc.ratio'] = u.productJ / u.minProductJ;
  }
  return snap('rq', q, extras.simTime ?? diag.timeSec);
}
