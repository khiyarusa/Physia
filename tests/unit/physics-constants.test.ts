import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCENE_GRAVITY,
  PHYSICAL_CONSTANTS,
  UNIT_CONVERSIONS,
  type PhysicalConstantKey,
} from '../../src/config/physics-constants';

/**
 * Literal assertions copied from docs/deep/12-formulas-units-reference.md §2.
 * Any typo in the constants module fails this test.
 */
const EXPECTED_LITERALS: Record<PhysicalConstantKey, number> = {
  c: 299_792_458,
  h: 6.626_070_15e-34,
  hbar: 1.054_571_817e-34,
  e: 1.602_176_634e-19,
  k_B: 1.380_649e-23,
  N_A: 6.022_140_76e23,
  R: 8.314_462_618,
  G: 6.674_3e-11,
  g0: 9.806_65,
  epsilon_0: 8.854_187_812_8e-12,
  mu_0: 1.256_637_062_12e-6,
  k_e: 8.987_551_792_3e9,
  m_e: 9.109_383_701_5e-31,
  m_p: 1.672_621_923_69e-27,
  m_n: 1.674_927_498_04e-27,
  u: 1.660_539_066_6e-27,
  sigma: 5.670_374_419e-8,
  b: 2.897_771_955e-3,
  R_infinity: 10_973_731.568_16,
  a_0: 5.291_772_109_03e-11,
  E_h: 4.359_744_722_207_1e-18,
  mu_B: 9.274_010_078_3e-24,
  Phi_0: 2.067_833_848e-15,
  Z_0: 376.730_313_668,
};

describe('physical constants (deep/12 §2)', () => {
  it.each(Object.entries(EXPECTED_LITERALS))(
    'constant %s equals its deep/12 literal',
    (key, expected) => {
      expect(PHYSICAL_CONSTANTS[key as PhysicalConstantKey]).toBe(expected);
    },
  );

  it('uses 9.81 m/s² as the default Earth-scene gravity', () => {
    expect(DEFAULT_SCENE_GRAVITY).toBe(9.81);
  });

  it('keeps the exact SI conversion values', () => {
    expect(UNIT_CONVERSIONS.auMetres).toBe(149_597_870_700);
    expect(UNIT_CONVERSIONS.electronVoltJoules).toBe(1.602_176_634e-19);
    expect(UNIT_CONVERSIONS.atmospherePascals).toBe(101_325);
    expect(UNIT_CONVERSIONS.celsiusOffset).toBe(273.15);
  });
});
