import { PHYSICAL_CONSTANTS } from './physics-constants';

/** Stage 10 Relativity & Quantum typed config; SI units internally. */
export const RQ_CONFIG = {
  constants: {
    c: PHYSICAL_CONSTANTS.c,
    h: PHYSICAL_CONSTANTS.h,
    hbar: PHYSICAL_CONSTANTS.hbar,
    e: PHYSICAL_CONSTANTS.e,
    mElectron: PHYSICAL_CONSTANTS.m_e,
    a0: PHYSICAL_CONSTANTS.a_0,
    rydbergEv: 13.605693122994,
    tommyTntJ: 4.184e9,
  },
  relativity: {
    maxBeta: 0.999999,
    maxGamma: 50,
    defaultBeta: 0.8,
    twinStarLy: 4,
    twinBeta: 0.8,
    lightClockDm: 1.5,
    shipLengthM: 100,
    electronKeV: 511,
    dopplerDefaultBeta: 0.6,
    approachGammaSteps: 200,
    smoothTurnaroundSteps: 200,
  },
  quantum: {
    doubleSlit: {
      defaultLambdaNm: 500,
      defaultDmm: 0.25,
      defaultLm: 1,
      defaultSlitUm: 60,
      gridBins: 4096,
      hitsPerBatch: 240,
      speedDefaultHz: 120,
      maxDots: 20000,
      visibilityDefault: 1,
    },
    box: {
      defaultLnm: 1,
      defaultN: 1,
      defaultE1Ev: 0.376,
      minN: 1,
      maxN: 8,
      superpositionDefault: [1, 2] as const,
    },
    tunneling: {
      defaultEev: 1,
      defaultV0ev: 2,
      defaultAnm: 0.5,
      defaultWorkEv: 4.5,
      stmDefaultGapNm: 0.6,
    },
    hydrogen: {
      defaultN: 2,
      defaultL: 1,
      defaultM: 0,
      radialSamples: 400,
      cloudPointsByTier: {
        potato: 8000,
        low: 16000,
        medium: 30000,
        high: 80000,
        ultra: 80000,
      } as const,
      radialMaxA0: 30,
      sliceGrid: 96,
    },
    photoelectric: {
      metals: { Cs: 2.1, Na: 2.3, Zn: 4.3 } as const,
      defaultMetal: 'Zn' as const,
      defaultLambdaNm: 250,
      minLambdaNm: 150,
      maxLambdaNm: 700,
      defaultIntensity: 0.5,
    },
    uncertainty: {
      defaultSigmaXM: 1e-10,
      minSigmaXM: 2e-11,
      maxSigmaXM: 2e-9,
      gridSamples: 512,
      momentumBins: 40,
    },
    gaussian: { packetDefaultSigmaM: 5e-10 },
    experiments: {
      directory: 'src/content/rq',
      files: [
        '01-light-clock.physia.json',
        '02-length-both-frames.physia.json',
        '03-velocity-addition.physia.json',
        '04-twin-journey.physia.json',
        '05-doppler-spectrum.physia.json',
        '06-energy-cost.physia.json',
        '07-double-slit-buildup.physia.json',
        '08-which-path-detector.physia.json',
        '09-box-levels.physia.json',
        '10-tunneling-stm.physia.json',
        '11-orbital-shapes.physia.json',
        '12-balmer-lines.physia.json',
        '13-photoelectric.physia.json',
        '14-uncertainty-squeeze.physia.json',
      ] as readonly string[],
    },
    render: { dotRadiusPx: 1.4, spectrumMinNm: 380, spectrumMaxNm: 750, minkowskiMaxFraction: 0.4 },
  },
} as const;
export type RQMode = 'relativity' | 'quantum';
export type RQTopic =
  | 'light-clock'
  | 'length'
  | 'velocity'
  | 'twin'
  | 'doppler'
  | 'energy'
  | 'slit'
  | 'box'
  | 'tunneling'
  | 'orbital'
  | 'balmer'
  | 'photoelectric'
  | 'uncertainty';
