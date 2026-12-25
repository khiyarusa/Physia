/** Quantity registry per lab. Every name a mission may reference lives here. */
export interface QuantitySpec {
  readonly name: string;
  readonly unit: string;
  readonly description: string;
}

/** Unit dimensions and factors to SI base units. */
export const UNIT_TABLE: Readonly<
  Record<string, { readonly dim: string; readonly factor: number }>
> = {
  '1': { dim: 'dimensionless', factor: 1 },
  m: { dim: 'length', factor: 1 },
  nm: { dim: 'length', factor: 1e-9 },
  mm: { dim: 'length', factor: 1e-3 },
  cm: { dim: 'length', factor: 1e-2 },
  km: { dim: 'length', factor: 1e3 },
  ly: { dim: 'length', factor: 9.4607304725808e15 },
  a0: { dim: 'length', factor: 5.29177210903e-11 },
  s: { dim: 'time', factor: 1 },
  ms: { dim: 'time', factor: 1e-3 },
  min: { dim: 'time', factor: 60 },
  y: { dim: 'time', factor: 31557600 },
  kg: { dim: 'mass', factor: 1 },
  g: { dim: 'mass', factor: 1e-3 },
  K: { dim: 'temperature', factor: 1 },
  degC: { dim: 'temperature_celsius', factor: 1 },
  Pa: { dim: 'pressure', factor: 1 },
  kPa: { dim: 'pressure', factor: 1e3 },
  MPa: { dim: 'pressure', factor: 1e6 },
  m3: { dim: 'volume', factor: 1 },
  L: { dim: 'volume', factor: 1e-3 },
  J: { dim: 'energy', factor: 1 },
  kJ: { dim: 'energy', factor: 1e3 },
  eV: { dim: 'energy', factor: 1.602176634e-19 },
  MeV: { dim: 'energy', factor: 1.602176634e-13 },
  W: { dim: 'power', factor: 1 },
  mW: { dim: 'power', factor: 1e-3 },
  A: { dim: 'current', factor: 1 },
  mA: { dim: 'current', factor: 1e-3 },
  V: { dim: 'voltage', factor: 1 },
  mV: { dim: 'voltage', factor: 1e-3 },
  Hz: { dim: 'frequency', factor: 1 },
  rad: { dim: 'angle', factor: 1 },
  deg: { dim: 'angle', factor: Math.PI / 180 },
  'J*s': { dim: 'action', factor: 1 },
  'kg*m/s': { dim: 'momentum', factor: 1 },
  'm/s': { dim: 'speed', factor: 1 },
  'rad/s': { dim: 'angular_speed', factor: 1 },
  'J/kg': { dim: 'specific_energy', factor: 1 },
  'kg/m3': { dim: 'density', factor: 1 },
  'N*m': { dim: 'torque', factor: 1 },
};

export function unitInfo(unit: string): { readonly dim: string; readonly factor: number } | null {
  return UNIT_TABLE[unit] ?? null;
}

function q(name: string, unit: string, description: string): QuantitySpec {
  return { name, unit, description };
}

export const QUANTITY_REGISTRY: readonly QuantitySpec[] = [
  q('sim.time_s', 's', 'Simulation clock time'),
  q('sim.step_index', '1', 'Simulation step counter'),

  // Mechanics
  q('mech.body_count', '1', 'Rigid bodies in the scene'),
  q('mech.max_speed_mps', 'm/s', 'Fastest dynamic body speed'),
  q('mech.total_kinetic_j', 'J', 'Total kinetic energy of dynamic bodies'),
  q('mech.max_x_m', 'm', 'Largest x position among dynamic bodies'),
  q('mech.time_s', 's', 'Mechanics sim time'),
  q('mech.body.*.speed_mps', 'm/s', 'Speed of a named body'),
  q('mech.body.*.x_m', 'm', 'x position of a named body'),
  q('mech.body.*.y_m', 'm', 'y position of a named body'),
  q('mech.body.*.kinetic_j', 'J', 'Kinetic energy of a named body'),

  // Gravity
  q('grav.body_count', '1', 'Alive gravitating bodies'),
  q('grav.time_s', 's', 'Gravity sim time'),
  q('grav.energy_drift_fraction', '1', 'Relative total energy drift'),
  q('grav.total_energy_j', 'J', 'Total mechanical energy of the system'),
  q(
    'grav.orbit.*.eccentricity',
    '1',
    'Orbital eccentricity relative to the most massive other body',
  ),
  q('grav.orbit.*.specific_energy_j_kg', 'J/kg', 'Specific orbital energy (negative = bound)'),
  q('grav.orbit.*.semi_major_m', 'm', 'Semi-major axis from the vis-viva relation'),
  q('grav.orbit.*.period_s', 's', 'Orbital period from Kepler III with measured semi-major axis'),
  q('grav.body.*.x_m', 'm', 'Body x position'),
  q('grav.body.*.y_m', 'm', 'Body y position'),
  q('grav.body.*.r_primary_m', 'm', 'Distance to the most massive other body'),
  q('grav.body.*.speed_mps', 'm/s', 'Inertial speed of a body'),

  // Fluids
  q('fluid.time_s', 's', 'Fluid sim time'),
  q('fluid.level_m', 'm', 'Fluid free-surface level'),
  q('fluid.mode_sph', '1', '1 when SPH tank mode is active'),
  q('fluid.mode_venturi', '1', '1 when reduced Venturi mode is active'),
  q('fluid.mode_pipe', '1', '1 when reduced pipe mode is active'),
  q('fluid.body.*.submerged_fraction', '1', 'Submerged fraction of a named body'),
  q('fluid.body.*.on_floor', '1', '1 when the body rests on the tank floor'),
  q('fluid.body.*.y_m', 'm', 'Vertical centre of a named body'),
  q('fluid.body.*.density_kg_m3', 'kg/m3', 'Density of a named body'),
  q('fluid.probe.depth_m', 'm', 'Depth of the live pressure probe'),
  q('fluid.probe.pressure_pa', 'Pa', 'Gauge pressure at the probe'),
  q('fluid.venturi.pressure_drop_pa', 'Pa', 'Measured Venturi pressure drop'),
  q('fluid.venturi.analytic_drop_pa', 'Pa', 'Bernoulli Venturi pressure drop'),
  q('fluid.venturi.error_fraction', '1', 'Relative Venturi error'),
  q('fluid.venturi.inlet_velocity_mps', 'm/s', 'Venturi inlet velocity'),

  // Waves & optics
  q('wave.time_s', 's', 'Waves sim time'),
  q('wave.mode_ripple', '1', '1 when wave tank mode is active'),
  q('wave.mode_optics', '1', '1 when optics bench mode is active'),
  q('wave.sources_enabled', '1', 'Enabled coherent wave tank sources'),
  q('wave.tank_fringe_m', 'm', 'Measured tank fringe spacing at the probe line'),
  q('wave.tank_fringe_expected_m', 'm', 'λL/d fringe spacing prediction'),
  q('wave.fringe_error_fraction', '1', 'Relative fringe spacing error'),
  q('wave.lens_focal_m', 'm', 'Thin lens focal length'),
  q('wave.lens_object_distance_m', 'm', 'Object distance from the lens'),
  q('wave.lens_formula_di_m', 'm', 'Thin-lens image distance'),
  q('wave.lens_formula_m', '1', 'Thin-lens magnification'),
  q('wave.lens_measured_di_m', 'm', 'Ray-traced image distance'),
  q('wave.lens_error_di', '1', 'Relative image-distance error'),
  q('wave.lens_error_m', '1', 'Relative magnification error'),
  q('wave.lens_magnification_abs', '1', 'Magnitude of thin-lens magnification'),
  q('wave.laser0_angle_deg', 'deg', 'Incidence angle of the first laser'),
  q('wave.prism_red_deg', 'deg', 'Red ray deviation through the prism'),
  q('wave.prism_blue_deg', 'deg', 'Blue ray deviation through the prism'),
  q('wave.prism_spread_deg', 'deg', 'Angular spread between red and blue'),
  q('wave.prism_order_ok', '1', '1 when blue deviates more than red'),
  q('wave.wavelength_nm', 'nm', 'Selected optics wavelength'),

  // Electricity & magnetism
  q('elec.time_s', 's', 'Electricity sim time'),
  q('elec.mode_circuit', '1', '1 when circuit mode is active'),
  q('elec.mode_induction', '1', '1 when induction mode is active'),
  q('elec.mode_machine', '1', '1 when DC machine mode is active'),
  q('elec.circuit.*.current_a', 'A', 'Signed current through a named circuit component'),
  q('elec.circuit.*.voltage_v', 'V', 'Voltage across a named circuit component'),
  q('elec.circuit.*.power_w', 'W', 'Power of a named circuit component'),
  q('elec.circuit.*.lit', '1', '1 when a lamp/LED component is lit'),
  q('elec.circuit.*.fuse_blown', '1', '1 when a fuse component is blown'),
  q('elec.circuit.fuse_blown_any', '1', '1 when any fuse is blown'),
  q('elec.circuit.kcl_residual_a', 'A', 'Maximum KCL residual'),
  q('elec.circuit.kvl_residual_v', 'V', 'Maximum KVL residual'),
  q('elec.induction.primary_v', 'V', 'Transformer primary voltage (instantaneous)'),
  q('elec.induction.secondary_v', 'V', 'Transformer secondary voltage (instantaneous)'),
  q('elec.induction.emf_v', 'V', 'Coil induced EMF magnitude'),
  q('elec.transformer.ratio', '1', 'Secondary/primary turns ratio'),
  q('elec.transformer.secondary_rms_v', 'V', 'Transformer secondary RMS voltage'),
  q('elec.transformer.efficiency', '1', 'Transformer efficiency'),
  q('elec.transformer.lossy', '1', '1 when the lossy-core transformer model is enabled'),
  q('elec.transformer.source_dc', '1', '1 when the transformer primary is driven with DC'),
  q('elec.machine.omega_rad_s', 'rad/s', 'DC machine angular speed'),
  q('elec.machine.current_a', 'A', 'DC machine armature current'),
  q('elec.machine.torque_nm', 'N*m', 'DC machine electromagnetic torque'),
  q('elec.machine.emf_v', 'V', 'DC machine back-EMF'),

  // Thermodynamics
  q('thermo.time_s', 's', 'Thermodynamics sim time'),
  q('thermo.mode_gas', '1', '1 for gas mode'),
  q('thermo.mode_cycles', '1', '1 for cycles mode'),
  q('thermo.mode_phase', '1', '1 for phase mode'),
  q('gas.volume_m3', 'm3', 'Gas box volume'),
  q('gas.temperature_k', 'K', 'Measured gas temperature'),
  q('gas.target_temperature_k', 'K', 'Thermostat target temperature'),
  q('gas.pressure_pa', 'Pa', 'Measured wall-impulse pressure'),
  q('gas.pressure_ideal_pa', 'Pa', 'Ideal gas pressure nRT/V'),
  q('gas.wall_mode_adiabatic', '1', '1 when piston wall mode is adiabatic'),
  q('gas.piston_mode_driven', '1', '1 when piston is driven'),
  q('cycle.efficiency', '1', 'Cycle thermal efficiency'),
  q('cycle.carnot_efficiency', '1', 'Carnot bound for the same reservoirs'),
  q('cycle.second_law_ok', '1', '1 when the second-law audit passes'),
  q('cycle.kind_carnot', '1', '1 for Carnot cycle'),
  q('cycle.kind_otto', '1', '1 for Otto cycle'),
  q('cycle.delta_u_j', 'J', 'Cycle net internal energy change'),
  q('cond.rate_w', 'W', 'Conduction heat rate'),
  q('rad.power_w', 'W', 'Radiated net power'),
  q('rad.wien_nm', 'nm', 'Wien peak wavelength'),
  q('phase.temp_c', 'degC', 'Phase sample temperature in degrees Celsius'),
  q('phase.energy_j', 'J', 'Heat input into the phase sample'),
  q('phase.plateau', '1', '1 when on a latent-heat plateau'),
  q('phase.melt_fraction', '1', 'Melt fraction of the sample'),
  q('phase.boil_fraction', '1', 'Boil fraction of the sample'),

  // Relativity & quantum
  q('rel.beta', '1', 'Speed as a fraction of c'),
  q('rel.gamma', '1', 'Lorentz factor'),
  q('rel.clock_rate', '1', 'Moving clock rate 1/γ'),
  q('rel.proper_time_s', 's', 'Ship proper clock reading'),
  q('rel.lab_time_s', 's', 'Lab clock reading'),
  q('rel.lab_length_m', 'm', 'Lab-measured ship length'),
  q('rel.probe_lab_beta', '1', 'Probe speed in lab divided by c'),
  q('rel.doppler_factor', '1', 'Relativistic Doppler f′/f'),
  q('rel.kinetic_energy_ev', 'eV', 'Relativistic kinetic energy'),
  q('rel.twin_phase', '1', 'Twin journey phase 0..1'),
  q('rel.twin_earth_years', 'y', 'Earth twin elapsed time'),
  q('rel.twin_traveler_years', 'y', 'Traveler proper time'),
  q('rel.twin_jump_years', 'y', 'Simultaneity jump at turnaround'),
  q('rel.twin_smooth_years', 'y', 'Smooth-turnaround proper time'),
  q('rel.smooth_turn', '1', '1 when smooth turnaround is selected'),
  q('slit.total_hits', '1', 'Accumulated single-particle detections'),
  q('slit.visibility', '1', 'Measured fringe visibility'),
  q('slit.fringe_m', 'm', 'Predicted fringe spacing λL/d'),
  q('slit.detector', '1', '1 when the which-path detector is on'),
  q('slit.lambda_nm', 'nm', 'Particle wavelength'),
  q('slit.d_mm', 'mm', 'Slit spacing'),
  q('box.energy_ev', 'eV', 'Selected box level energy'),
  q('box.n', '1', 'Selected quantum number n'),
  q('box.nodes', '1', 'Interior node count'),
  q('tunnel.t_exact', '1', 'Exact rectangular-barrier transmission'),
  q('tunnel.kappa', '1', 'Barrier decay constant in 1/nm'),
  q('orbital.mean_r_a0', 'a0', 'Sampled mean radius in Bohr radii'),
  q('orbital.inside_a0', '1', 'Sampled fraction inside a0'),
  q('orbital.n', '1', 'Principal quantum number'),
  q('orbital.l', '1', 'Angular quantum number'),
  q('orbital.m', '1', 'Magnetic quantum number'),
  q('photo.k_max_ev', 'eV', 'Photoelectron maximum kinetic energy'),
  q('photo.emitting', '1', '1 when electrons are emitted'),
  q('photo.lambda_nm', 'nm', 'Light wavelength'),
  q('photo.intensity', '1', 'Relative light intensity'),
  q('unc.product_j', 'J*s', 'Δx·Δp for the Gaussian packet'),
  q('unc.min_j', 'J*s', 'ħ/2 lower bound'),
  q('unc.ratio', '1', 'Δx·Δp divided by ħ/2'),
];

const EXACT = new Map<string, QuantitySpec>();
const WILDCARDS: { readonly pattern: RegExp; readonly spec: QuantitySpec }[] = [];

for (const spec of QUANTITY_REGISTRY) {
  if (spec.name.includes('*')) {
    const pattern = new RegExp(
      `^${spec.name
        .split('*')
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('[A-Za-z0-9_]+')}$`,
    );
    WILDCARDS.push({ pattern, spec });
  } else {
    EXACT.set(spec.name, spec);
  }
}

export function lookupQuantity(name: string): QuantitySpec | null {
  const exact = EXACT.get(name);
  if (exact) return exact;
  for (const entry of WILDCARDS) {
    if (entry.pattern.test(name)) return { ...entry.spec, name };
  }
  return null;
}

export function isRegisteredQuantity(name: string): boolean {
  return lookupQuantity(name) !== null;
}
