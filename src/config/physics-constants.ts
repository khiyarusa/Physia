/**
 * Physical constants — single source of truth.
 * Values copied verbatim from docs/deep/12-formulas-units-reference.md §2
 * (CODATA 2018 / SI exact). A unit test asserts every literal so a typo fails CI.
 */
export const PHYSICAL_CONSTANTS = {
  /** speed of light in vacuum, m/s (exact) */
  c: 299_792_458,
  /** Planck constant, J·s (exact) */
  h: 6.626_070_15e-34,
  /** reduced Planck constant h/2π, J·s */
  hbar: 1.054_571_817e-34,
  /** elementary charge, C (exact) */
  e: 1.602_176_634e-19,
  /** Boltzmann constant, J/K (exact) */
  k_B: 1.380_649e-23,
  /** Avogadro constant, mol⁻¹ (exact) */
  N_A: 6.022_140_76e23,
  /** molar gas constant N_A·k_B, J/(mol·K) */
  R: 8.314_462_618,
  /** gravitational constant, m³/(kg·s²) */
  G: 6.674_3e-11,
  /** standard gravity, m/s² (exact by definition) */
  g0: 9.806_65,
  /** vacuum permittivity, F/m */
  epsilon_0: 8.854_187_812_8e-12,
  /** vacuum permeability, H/m */
  mu_0: 1.256_637_062_12e-6,
  /** Coulomb constant 1/4πε₀, N·m²/C² */
  k_e: 8.987_551_792_3e9,
  /** electron mass, kg */
  m_e: 9.109_383_701_5e-31,
  /** proton mass, kg */
  m_p: 1.672_621_923_69e-27,
  /** neutron mass, kg */
  m_n: 1.674_927_498_04e-27,
  /** atomic mass unit, kg */
  u: 1.660_539_066_6e-27,
  /** Stefan–Boltzmann constant, W/(m²·K⁴) */
  sigma: 5.670_374_419e-8,
  /** Wien displacement constant, m·K */
  b: 2.897_771_955e-3,
  /** Rydberg constant, m⁻¹ */
  R_infinity: 10_973_731.568_16,
  /** Bohr radius, m */
  a_0: 5.291_772_109_03e-11,
  /** Hartree energy, J */
  E_h: 4.359_744_722_207_1e-18,
  /** Bohr magneton, J/T */
  mu_B: 9.274_010_078_3e-24,
  /** magnetic flux quantum h/2e, Wb */
  Phi_0: 2.067_833_848e-15,
  /** impedance of free space, Ω */
  Z_0: 376.730_313_668,
} as const;

/** Default Earth-scene gravity per deep/12 §2 (g₀ is the reference standard). */
export const DEFAULT_SCENE_GRAVITY = 9.81;

/** Conversions from deep/12 §1 (exact where defined). */
export const UNIT_CONVERSIONS = {
  auMetres: 149_597_870_700,
  electronVoltJoules: 1.602_176_634e-19,
  atmospherePascals: 101_325,
  calorieJoules: 4.184,
  horsePowerWatts: 745.699_872,
  celsiusOffset: 273.15,
  solarMassKg: 1.988_47e30,
  earthMassKg: 5.972_2e24,
  earthMeanRadiusM: 6.371e6,
} as const;

export type PhysicalConstants = typeof PHYSICAL_CONSTANTS;
export type PhysicalConstantKey = keyof PhysicalConstants;
