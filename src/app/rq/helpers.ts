import { RQ_CONFIG } from '../../config/relativity-quantum';
import type { SceneDocument } from '../../sim/ir';
import type { RqDiagnostics } from '../../sim/quantum/solver';

export interface RqExperimentMeta {
  readonly file: string;
  readonly id: string;
}

export const RQ_EXPERIMENTS: readonly RqExperimentMeta[] = RQ_CONFIG.quantum.experiments.files.map(
  (file) => ({
    file,
    id: file.replace(/^\d+-/, '').replace(/\.physia\.json$/, ''),
  }),
);

export function rqExperimentIdOf(doc: SceneDocument): string {
  return doc.meta?.preset?.id ?? doc.id.replace(/^rq-/, '');
}

export function cloneDoc(doc: SceneDocument): SceneDocument {
  return JSON.parse(JSON.stringify(doc)) as SceneDocument;
}

export function rqModeOf(
  doc: SceneDocument | null | undefined,
): 'relativity' | 'quantum' | 'relativity' {
  if (!doc) return 'relativity';
  if (doc.quantum) return 'quantum';
  return 'relativity';
}

export function rqTopicOf(doc: SceneDocument | null | undefined): string {
  if (!doc) return 'light-clock';
  return doc.quantum?.topic ?? doc.relativity?.topic ?? 'light-clock';
}

export function buildRqCsv(
  rows: readonly { readonly key: string; readonly value: number | string; readonly unit: string }[],
  meta: {
    readonly sceneId: string;
    readonly sceneName: string;
    readonly mode: string;
    readonly topic: string;
    readonly seed: number;
  },
): string {
  const lines = [
    `# Physia rq measurement scene="${meta.sceneName}" sceneId=${meta.sceneId} mode=${meta.mode} topic=${meta.topic} seed=${meta.seed}`,
    'quantity,value,unit',
  ];
  for (const r of rows) {
    const value =
      typeof r.value === 'number'
        ? Number.isFinite(r.value)
          ? r.value.toPrecision(9)
          : 'NaN'
        : r.value.replace(/,/g, ';');
    lines.push([r.key, value, r.unit].join(','));
  }
  return `${lines.join('\n')}\n`;
}

export function summarizeRq(
  diag: RqDiagnostics | null,
): readonly { readonly key: string; readonly value: number | string; readonly unit: string }[] {
  if (!diag) return [];
  const rows: { key: string; value: number | string; unit: string }[] = [];
  if (diag.rel) {
    const r = diag.rel;
    rows.push(
      { key: 'beta', value: r.beta, unit: '1' },
      { key: 'gamma', value: r.gamma, unit: '1' },
      { key: 'clock_rate', value: r.clockRate, unit: '1' },
      { key: 'rest_period_s', value: r.restPeriodSec, unit: 's' },
      { key: 'lab_period_s', value: r.labPeriodSec, unit: 's' },
      { key: 'proper_time_s', value: r.properTimeSec, unit: 's' },
      { key: 'lab_length_m', value: r.labLengthM, unit: 'm' },
      { key: 'transverse_length_m', value: r.transverseLengthM, unit: 'm' },
      { key: 'probe_lab_beta', value: r.probeLabBeta, unit: '1' },
      { key: 'doppler_factor', value: r.dopplerFactor, unit: '1' },
      { key: 'shifted_line_nm', value: r.shiftedLineNm, unit: 'nm' },
      { key: 'momentum_kg_m_s', value: r.momentumKgMps, unit: 'kg·m/s' },
      { key: 'kinetic_energy_j', value: r.kineticEnergyJ, unit: 'J' },
      { key: 'total_energy_j', value: r.totalEnergyJ, unit: 'J' },
      { key: 'mass_energy_j', value: r.massEnergyJ, unit: 'J' },
      { key: 'tnt_equivalent_kg', value: r.tntKg, unit: 'kg' },
      { key: 'interval_lab', value: r.intervalLab, unit: 'm²' },
      { key: 'interval_ship', value: r.intervalShip, unit: 'm²' },
      { key: 'aberration_cos', value: r.aberrationCos, unit: '1' },
      { key: 'phase', value: r.phase, unit: '1' },
      { key: 'twin_earth_years', value: r.twinEarthYears, unit: 'y' },
      { key: 'twin_traveler_years', value: r.twinTravelerYears, unit: 'y' },
      { key: 'twin_traveler_position_ly', value: r.twinTravelerPositionLy, unit: 'ly' },
      { key: 'twin_earth_simultaneous_y', value: r.twinEarthSimultaneousY, unit: 'y' },
      { key: 'twin_smooth_traveler_years', value: r.twinSmoothTravelerYears, unit: 'y' },
    );
  }
  if (diag.slit) {
    const s = diag.slit;
    rows.push(
      { key: 'fringe_spacing_m', value: s.fringeSpacingM, unit: 'm' },
      { key: 'total_hits', value: s.totalHits, unit: 'count' },
      { key: 'dot_count', value: s.dotCount, unit: 'count' },
      { key: 'visibility', value: s.measuredVisibility, unit: '1' },
      { key: 'measured_fringe_spacing_m', value: s.measuredFringeSpacingM, unit: 'm' },
      { key: 'debroglie_nm', value: s.deBroglieNm ?? '', unit: 'nm' },
    );
  }
  if (diag.box) {
    const b = diag.box;
    rows.push(
      { key: 'box_length_nm', value: b.lengthNm, unit: 'nm' },
      { key: 'box_n', value: b.n, unit: '1' },
      { key: 'energy_n_eV', value: b.energiesEv[Math.max(0, b.n - 1)] ?? 0, unit: 'eV' },
      { key: 'photon_21_eV', value: b.photon21Ev, unit: 'eV' },
      { key: 'photon_21_nm', value: b.photon21Nm, unit: 'nm' },
      { key: 'beat_period_fs', value: b.beatPeriodSec * 1e15, unit: 'fs' },
    );
  }
  if (diag.tunneling) {
    const t = diag.tunneling;
    rows.push(
      { key: 'kappa_per_m', value: t.kappaPerM, unit: '1/m' },
      { key: 'transmission_approx', value: t.transmissionApprox, unit: '1' },
      { key: 'transmission_exact', value: t.transmissionExact, unit: '1' },
    );
  }
  if (diag.orbital) {
    const o = diag.orbital;
    rows.push(
      { key: 'orbital_label', value: o.label, unit: '' },
      { key: 'mean_r_a0', value: o.meanRA0, unit: 'a0' },
      { key: 'fraction_inside_a0', value: o.fractionInsideA0, unit: '1' },
      { key: 'peak_r_a0', value: o.peakRA0, unit: 'a0' },
      { key: 'energy_eV', value: o.energyEv, unit: 'eV' },
    );
  }
  if (diag.balmer) {
    const b = diag.balmer;
    rows.push(
      { key: 'selected_n_upper', value: b.nUpper, unit: '1' },
      { key: 'selected_n_lower', value: b.nLower, unit: '1' },
      { key: 'selected_wavelength_nm', value: b.selectedNm, unit: 'nm' },
      { key: 'selected_energy_eV', value: b.selectedEnergyEv, unit: 'eV' },
    );
    for (const line of b.lines) {
      rows.push({
        key: `balmer_${line.nUpper}_${line.nLower}_nm`,
        value: line.wavelengthNm,
        unit: 'nm',
      });
    }
  }
  if (diag.photo) {
    const p = diag.photo;
    rows.push(
      { key: 'photon_energy_eV', value: p.photonEnergyEv, unit: 'eV' },
      { key: 'work_function_eV', value: p.workFunctionEv, unit: 'eV' },
      { key: 'k_max_eV', value: p.kMaxEv, unit: 'eV' },
      { key: 'stopping_potential_V', value: p.stoppingV, unit: 'V' },
      { key: 'threshold_wavelength_nm', value: p.thresholdWavelengthNm, unit: 'nm' },
      { key: 'emitting', value: p.emitting ? 1 : 0, unit: 'bool' },
      { key: 'count_rate_hz', value: p.countRate, unit: '1/s' },
    );
  }
  if (diag.uncertainty) {
    const u = diag.uncertainty;
    rows.push(
      { key: 'delta_x_m', value: u.deltaXM, unit: 'm' },
      { key: 'delta_p_kg_m_s', value: u.deltaPM, unit: 'kg·m/s' },
      { key: 'product_j_s', value: u.productJ, unit: 'J·s' },
      { key: 'hbar_over_2_j_s', value: u.minProductJ, unit: 'J·s' },
      { key: 'sigma_measured_p', value: u.sigmaMeasuredPM, unit: 'kg·m/s' },
    );
  }
  return rows;
}

export function wavelengthToRgb(nm: number): string {
  if (!Number.isFinite(nm) || nm < 380 || nm > 750) return '#334155';
  let r = 0;
  let g = 0;
  let b = 0;
  if (nm < 440) {
    r = -(nm - 440) / 60;
    b = 1;
  } else if (nm < 490) {
    g = (nm - 440) / 50;
    b = 1;
  } else if (nm < 510) {
    g = 1;
    b = -(nm - 510) / 20;
  } else if (nm < 580) {
    r = (nm - 510) / 70;
    g = 1;
  } else if (nm < 645) {
    r = 1;
    g = -(nm - 645) / 65;
  } else {
    r = 1;
  }
  let factor = 1;
  if (nm < 420) factor = 0.3 + (0.7 * (nm - 380)) / 40;
  else if (nm > 700) factor = 0.3 + (0.7 * (750 - nm)) / 50;
  const toHex = (v: number) =>
    Math.round(255 * Math.max(0, Math.min(1, v * factor)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function phaseLabelKey(topic: string): string {
  return `rq.topic.${topic}`;
}
